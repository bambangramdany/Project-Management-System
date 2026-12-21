import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { EVENING_DEADLINE_HOUR_UTC } from '@/lib/checkinTime'
import { NextResponse } from 'next/server'
import { parseCategoryInput, requiresCategory, isInvoiceTask, timingTakesCategory, INVOICE_DELAY_REASONS } from '@/lib/taskCategories'
import { notifyCreativeBlocked } from '@/lib/creativeNotify'

function startOfTodayUTC() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

function isPastDeadlineWIB() {
  const now = new Date()
  return now.getUTCHours() >= EVENING_DEADLINE_HOUR_UTC
}

const VALID_STATUSES = ['ON_TRACK', 'DELAYED', 'HOLD', 'PROBLEM', 'DONE']

// Upsert today's progress check-in for a project task or personal to-do item.
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { taskId, personalTaskId, status, note } = body
  const reason = (body.reason || '').trim() || null

  if (!taskId && !personalTaskId) {
    return NextResponse.json({ error: 'taskId atau personalTaskId wajib diisi' }, { status: 400 })
  }
  if (!VALID_STATUSES.includes(status)) {
    return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 })
  }
  if (['DELAYED', 'HOLD', 'PROBLEM'].includes(status) && (!note || !note.trim())) {
    return NextResponse.json({ error: 'Catatan wajib diisi jika progress Delayed, Hold, atau Bermasalah' }, { status: 400 })
  }

  // Ownership check
  let item = null
  if (taskId) {
    item = await prisma.task.findUnique({ where: { id: taskId } })
    if (!item || item.assigneeId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }
  if (personalTaskId) {
    item = await prisma.personalTask.findUnique({ where: { id: personalTaskId } })
    if (!item || item.userId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  // Kategori: wajib sekali per tugas (Creative/Event/PH/manajemen). Tugas rutin
  // mingguan/bulanan/dst. dan tugas invoice otomatis tidak perlu; harian perlu.
  const cat = parseCategoryInput(body)
  if (cat.error) return NextResponse.json({ error: cat.error }, { status: 400 })
  const invoice = !!personalTaskId && isInvoiceTask(item)
  const categoryApplies = !invoice && !(personalTaskId && !timingTakesCategory(item.timing)) && requiresCategory(session.user)
  if (categoryApplies && !item.categoryGroup && !cat.data) {
    return NextResponse.json({ error: 'Pilih kategori tugas ini dulu (cukup sekali)', needCategory: true }, { status: 400 })
  }

  // Tugas invoice: alasan tertunda wajib dipilih saat Terlambat/Hold/Bermasalah
  const isBlocker = ['DELAYED', 'HOLD', 'PROBLEM'].includes(status)
  if (invoice && isBlocker && !INVOICE_DELAY_REASONS.includes(reason)) {
    return NextResponse.json({ error: 'Pilih alasan tertunda', needReason: true }, { status: 400 })
  }

  const today = startOfTodayUTC()
  const late = isPastDeadlineWIB()
  // Status terakhir sebelum update ini (untuk notifikasi sekali per perubahan status)
  const prev = await prisma.progressUpdate.findFirst({
    where: { userId: session.user.id, ...(taskId ? { taskId } : { personalTaskId }) },
    orderBy: { date: 'desc' },
    select: { status: true },
  })

  const savedReason = invoice && isBlocker ? reason : null
  const data = { status, note: note || null, reason: savedReason, late, userId: session.user.id, date: today }

  const where = taskId
    ? { taskId_userId_date: { taskId, userId: session.user.id, date: today } }
    : { personalTaskId_userId_date: { personalTaskId, userId: session.user.id, date: today } }

  const update = await prisma.progressUpdate.upsert({
    where,
    create: { ...data, taskId: taskId || null, personalTaskId: personalTaskId || null },
    update: { status, note: note || null, reason: savedReason, late },
  })

  // Sinkronkan status selesai + simpan kategori yang baru dipilih
  const itemData = {
    ...(cat.data || {}),
    ...(status === 'DONE' && item.status !== 'DONE' ? { status: 'DONE', completedAt: new Date() } : {}),
  }
  if (Object.keys(itemData).length) {
    if (taskId) await prisma.task.update({ where: { id: taskId }, data: itemData })
    if (personalTaskId) await prisma.personalTask.update({ where: { id: personalTaskId }, data: itemData })
  }

  // Anggota Creative tersendat → Koordinator Creative (WA)
  if (isBlocker && prev?.status !== status && session.user.divisi === 'CREATIVE') {
    const project = taskId
      ? await prisma.project.findUnique({ where: { id: item.projectId }, select: { id: true, name: true, client: { select: { name: true } } } })
      : (item.projectId ? await prisma.project.findUnique({ where: { id: item.projectId }, select: { id: true, name: true, client: { select: { name: true } } } }) : null)
    await notifyCreativeBlocked({ user: session.user, status, note, itemTitle: item.title, project }).catch(() => {})
  }

  return NextResponse.json(update)
}
