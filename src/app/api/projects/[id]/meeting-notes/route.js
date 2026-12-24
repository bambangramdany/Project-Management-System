import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { checkProjectRead } from '@/lib/projectAccessServer'
import { MOM_WRITE_ROLES, actionText, talkingPointData } from '@/lib/momFields'
import { ensureMomColumns, MOM_INCLUDE } from '@/lib/momColumns'

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  await ensureMomColumns()
  const notes = await prisma.meetingNote.findMany({
    where: { projectId: params.id },
    include: MOM_INCLUDE,
    orderBy: { date: 'desc' },
  })

  return NextResponse.json(notes)
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!MOM_WRITE_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { date, type, title, attendees, notes, location, clientAttendees, actionItems } = body

  if (!date || !type || !title) return NextResponse.json({ error: 'Tanggal, tipe, dan judul wajib diisi' }, { status: 400 })

  // "Tag orang" disimpan di kolom attendees (JSON array user ID) — hanya user aktif yang valid
  const requestedTags = Array.isArray(attendees) ? [...new Set(attendees.filter(id => typeof id === 'string'))] : []
  const taggedIds = requestedTags.length
    ? (await prisma.user.findMany({ where: { id: { in: requestedTags }, employeeStatus: 'ACTIVE' }, select: { id: true } })).map(u => u.id)
    : []

  const items = (Array.isArray(actionItems) ? actionItems : []).filter(i => i?.description?.trim())

  await ensureMomColumns()
  const note = await prisma.meetingNote.create({
    data: {
      projectId: params.id,
      date: new Date(date),
      type,
      title,
      attendees: taggedIds.length ? JSON.stringify(taggedIds) : null,
      notes: notes || null,
      location: String(location || '').trim() || null,
      clientAttendees: String(clientAttendees || '').trim() || null,
      createdById: session.user.id,
      actionItems: items.length
        ? { create: items.map((item, order) => ({ ...talkingPointData(item), order })) }
        : undefined,
    },
    include: MOM_INCLUDE,
  })

  // Notify action item assignees (skip self-assign)
  const assignedItems = note.actionItems.filter(
    item => item.assigneeId && item.assigneeId !== session.user.id
  )
  const project = await prisma.project.findUnique({
    where: { id: params.id },
    select: { name: true },
  })
  await Promise.all(assignedItems.map(item => notifyUser({
    userId: item.assigneeId,
    type: 'MOM_ACTION_ITEM',
    title: `Kamu dapat action item dari MoM "${note.title}"`,
    message: `${session.user.name} menugaskan: "${actionText(item)}"${item.dueDate ? ` · Deadline: ${new Date(item.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''} · Project: ${project?.name ?? ''}`,
    link: `/projects/${params.id}`,
  })))

  // Peserta Watermark tanpa tugas → notifikasi app + WA, berisi ringkasan MoM
  const alreadyNotified = new Set(assignedItems.map(i => i.assigneeId))
  const summary = [...note.actionItems.map(i => `• ${i.description}`), (note.notes || '').trim()].filter(Boolean).join('\n')
  await Promise.all(taggedIds
    .filter(uid => uid !== session.user.id && !alreadyNotified.has(uid))
    .map(userId => notifyUser({
      userId,
      type: 'MOM_TAGGED',
      title: `${session.user.name} mencatat kamu sebagai peserta MoM "${note.title}"`,
      message: `Project: ${project?.name ?? ''}${summary ? `\n\n${summary.slice(0, 300)}${summary.length > 300 ? '…' : ''}` : ''}`,
      link: `/projects/${params.id}`,
    })))

  return NextResponse.json(note)
}
