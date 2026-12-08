import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { checkProjectRead } from '@/lib/projectAccessServer'

const CAN_CREATE = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'PROJECT_OFFICER']

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const notes = await prisma.meetingNote.findMany({
    where: { projectId: params.id },
    include: {
      createdBy: { select: { id: true, name: true } },
      actionItems: {
        include: {
          assignee: { select: { id: true, name: true } },
          task: { select: { id: true, status: true } },
        },
      },
    },
    orderBy: { date: 'desc' },
  })

  return NextResponse.json(notes)
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!CAN_CREATE.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { date, type, title, attendees, notes, actionItems } = body

  if (!date || !type || !title) return NextResponse.json({ error: 'Tanggal, tipe, dan judul wajib diisi' }, { status: 400 })

  // "Tag orang" disimpan di kolom attendees (JSON array user ID) — hanya user aktif yang valid
  const requestedTags = Array.isArray(attendees) ? [...new Set(attendees.filter(id => typeof id === 'string'))] : []
  const taggedIds = requestedTags.length
    ? (await prisma.user.findMany({ where: { id: { in: requestedTags }, employeeStatus: 'ACTIVE' }, select: { id: true } })).map(u => u.id)
    : []

  const note = await prisma.meetingNote.create({
    data: {
      projectId: params.id,
      date: new Date(date),
      type,
      title,
      attendees: taggedIds.length ? JSON.stringify(taggedIds) : null,
      notes: notes || null,
      createdById: session.user.id,
      actionItems: actionItems?.length ? {
        create: actionItems.map(item => ({
          description: item.description,
          assigneeId: item.assigneeId || null,
          dueDate: item.dueDate ? new Date(item.dueDate) : null,
        })),
      } : undefined,
    },
    include: {
      createdBy: { select: { id: true, name: true } },
      actionItems: {
        include: {
          assignee: { select: { id: true, name: true } },
          task: { select: { id: true, status: true } },
        },
      },
    },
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
    message: `${session.user.name} menugaskan: "${item.description}"${item.dueDate ? ` · Deadline: ${new Date(item.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''} · Project: ${project?.name ?? ''}`,
    link: `/projects/${params.id}`,
  })))

  // Orang yang di-tag (tanpa action item) → notifikasi app + WA, berisi ringkasan MoM
  const alreadyNotified = new Set(assignedItems.map(i => i.assigneeId))
  const excerpt = (note.notes || '').trim().slice(0, 300)
  await Promise.all(taggedIds
    .filter(uid => uid !== session.user.id && !alreadyNotified.has(uid))
    .map(userId => notifyUser({
      userId,
      type: 'MOM_TAGGED',
      title: `${session.user.name} men-tag kamu di MoM "${note.title}"`,
      message: `Project: ${project?.name ?? ''}${excerpt ? `\n\n${excerpt}${(note.notes || '').trim().length > 300 ? '…' : ''}` : ''}`,
      link: `/projects/${params.id}`,
    })))

  return NextResponse.json(note)
}
