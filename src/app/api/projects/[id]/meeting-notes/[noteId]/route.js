import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'

const CAN_MANAGE = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'PROJECT_OFFICER']

const parseTags = s => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : [] } catch { return [] } }

/**
 * Edit MoM lama: tanggal, tipe, judul, catatan, tag orang (attendees), dan menambah
 * action item baru. Action item lama tidak diubah (bisa sudah jadi task).
 * Notifikasi hanya untuk orang yang BARU di-tag dan PIC action item baru.
 */
export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!CAN_MANAGE.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const existing = await prisma.meetingNote.findFirst({ where: { id: params.noteId, projectId: params.id } })
  if (!existing) return NextResponse.json({ error: 'MoM tidak ditemukan' }, { status: 404 })

  const body = await req.json().catch(() => ({}))
  const { date, type, title, notes, attendees, newActionItems } = body
  if ('title' in body && !String(title || '').trim()) return NextResponse.json({ error: 'Judul wajib diisi' }, { status: 400 })
  if ('date' in body && !date) return NextResponse.json({ error: 'Tanggal wajib diisi' }, { status: 400 })

  const data = {}
  if ('date' in body) data.date = new Date(date)
  if ('type' in body) data.type = type
  if ('title' in body) data.title = String(title).trim()
  if ('notes' in body) data.notes = notes || null

  let taggedIds = parseTags(existing.attendees)
  if (Array.isArray(attendees)) {
    const requested = [...new Set(attendees.filter(id => typeof id === 'string'))]
    taggedIds = requested.length
      ? (await prisma.user.findMany({ where: { id: { in: requested }, employeeStatus: 'ACTIVE' }, select: { id: true } })).map(u => u.id)
      : []
    data.attendees = taggedIds.length ? JSON.stringify(taggedIds) : null
  }

  const items = (Array.isArray(newActionItems) ? newActionItems : []).filter(i => i?.description?.trim())
  const note = await prisma.meetingNote.update({
    where: { id: existing.id },
    data: {
      ...data,
      ...(items.length ? { actionItems: { create: items.map(i => ({
        description: i.description.trim(),
        assigneeId: i.assigneeId || null,
        dueDate: i.dueDate ? new Date(i.dueDate) : null,
      })) } } : {}),
    },
    include: {
      createdBy: { select: { id: true, name: true } },
      actionItems: { include: { assignee: { select: { id: true, name: true } }, task: { select: { id: true, status: true } } } },
    },
  })

  const project = await prisma.project.findUnique({ where: { id: params.id }, select: { name: true } })
  const newAssignees = items.map(i => i.assigneeId).filter(uid => uid && uid !== session.user.id)
  await Promise.all(items.filter(i => i.assigneeId && i.assigneeId !== session.user.id).map(i => notifyUser({
    userId: i.assigneeId,
    type: 'MOM_ACTION_ITEM',
    title: `Kamu dapat action item dari MoM "${note.title}"`,
    message: `${session.user.name} menugaskan: "${i.description.trim()}"${i.dueDate ? ` · Deadline: ${new Date(i.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''} · Project: ${project?.name ?? ''}`,
    link: `/projects/${params.id}`,
  })))

  const oldTags = new Set(parseTags(existing.attendees))
  const excerpt = (note.notes || '').trim()
  await Promise.all(taggedIds
    .filter(uid => !oldTags.has(uid) && uid !== session.user.id && !newAssignees.includes(uid))
    .map(userId => notifyUser({
      userId,
      type: 'MOM_TAGGED',
      title: `${session.user.name} men-tag kamu di MoM "${note.title}"`,
      message: `Project: ${project?.name ?? ''}${excerpt ? `\n\n${excerpt.slice(0, 300)}${excerpt.length > 300 ? '…' : ''}` : ''}`,
      link: `/projects/${params.id}`,
    })))

  return NextResponse.json(note)
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!CAN_MANAGE.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  // pastikan MoM memang milik project ini
  const n = await prisma.meetingNote.deleteMany({ where: { id: params.noteId, projectId: params.id } })
  if (!n.count) return NextResponse.json({ error: 'MoM tidak ditemukan' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
