export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { isFinanceDirector } from '@/lib/rbac'
import { analyzeItem, summarize, sortForReview, wibDate } from '@/lib/workHistory'

const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

// Owner & Direktur HRD (Finance & HRGA) → semua orang; Direktur divisi → divisinya sendiri.
function canViewAll(user) {
  return user.role === 'OWNER' || isFinanceDirector(user)
}
function canView(viewer, target) {
  if (!viewer || !target || viewer.id === target.id) return false
  if (canViewAll(viewer)) return true
  return viewer.role === 'DIRECTOR' && !!viewer.divisi && viewer.divisi === target.divisi
}

/**
 * GET /api/work-history                         → daftar orang yang boleh dilihat
 * GET /api/work-history?userId=...&days=90      → analisis riwayat kerja orang tsb
 */
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const viewer = session.user
  if (viewer.role !== 'OWNER' && viewer.role !== 'DIRECTOR') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId')

  if (!userId) {
    const users = await prisma.user.findMany({
      where: {
        employeeStatus: 'ACTIVE',
        email: { notIn: HIDDEN_EMAILS },
        role: { not: 'OWNER' },
        id: { not: viewer.id },
        ...(canViewAll(viewer) ? {} : { divisi: viewer.divisi || '__none__' }),
      },
      select: { id: true, name: true, role: true, divisi: true, jobTitle: true },
      orderBy: [{ divisi: 'asc' }, { name: 'asc' }],
    })
    return NextResponse.json({ users })
  }

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, divisi: true, jobTitle: true },
  })
  if (!target) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 })
  if (!canView(viewer, target)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const days = Math.min(Math.max(parseInt(searchParams.get('days') || '90', 10) || 90, 7), 365)
  const today = wibDate(new Date())
  const fromDate = wibDate(new Date(Date.now() - days * 86400000))
  const from = new Date(fromDate + 'T00:00:00+07:00')

  // Tugas yang masih berjalan, atau yang tersentuh/selesai dalam periode
  const activeOrRecent = { OR: [{ status: { not: 'DONE' } }, { updatedAt: { gte: from } }] }
  const updatesOfTarget = {
    where: { userId: target.id },
    select: { date: true, status: true, note: true, late: true },
    orderBy: { date: 'asc' },
  }

  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: target.id, ...activeOrRecent },
      select: {
        id: true, title: true, status: true, createdAt: true, updatedAt: true,
        startDate: true, dueDate: true,
        project: { select: { name: true, code: true } },
        progressUpdates: updatesOfTarget,
      },
    }),
    prisma.personalTask.findMany({
      // Tugas rutin (harian/mingguan/...) tidak punya "selesai" yang bermakna → dikecualikan
      where: { userId: target.id, timing: null, ...activeOrRecent },
      select: {
        id: true, title: true, status: true, createdAt: true, updatedAt: true, dueDate: true,
        projectName: true, project: { select: { name: true } },
        progressUpdates: updatesOfTarget,
      },
    }),
  ])

  const items = [
    ...tasks.map(t => ({ ...t, kind: 'task', projectName: t.project ? (t.project.code ? `${t.project.code} · ${t.project.name}` : t.project.name) : null })),
    ...personal.map(t => ({ ...t, kind: 'personal', projectName: t.project?.name || t.projectName || null })),
  ]

  const analyzed = items
    .map(it => analyzeItem(it, today, fromDate))
    // buang yang selesai sebelum periode (tersentuh lagi hanya karena diedit)
    .filter(a => !a.isDone || a.doneDate >= fromDate)

  return NextResponse.json({
    user: target,
    period: { from: fromDate, to: today, days },
    summary: summarize(analyzed),
    items: sortForReview(analyzed),
  })
}
