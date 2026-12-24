import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { MOM_WRITE_ROLES, actionText, talkingPointData } from '@/lib/momFields'
import { ensureMomColumns, MOM_INCLUDE } from '@/lib/momColumns'
import { removeMomFiles } from '@/lib/momFileStorage'

const parseTags = s => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : [] } catch { return [] } }

/**
 * Edit MoM: header, peserta, catatan, dan talking point.
 * `actionItems`: baris dengan id diperbarui, tanpa id dibuat baru.
 * `removedItemIds`: dihapus eksplisit (baris yang sudah jadi task tidak bisa dihapus),
 * supaya baris yang ditambah orang lain saat form terbuka tidak ikut hilang.
 * Notifikasi hanya untuk peserta BARU dan PIC yang baru ditugaskan.
 */
export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!MOM_WRITE_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  await ensureMomColumns()
  const existing = await prisma.meetingNote.findFirst({
    where: { id: params.noteId, projectId: params.id },
    include: { actionItems: true },
  })
  if (!existing) return NextResponse.json({ error: 'MoM tidak ditemukan' }, { status: 404 })

  const body = await req.json().catch(() => ({}))
  const { date, type, title, notes, location, clientAttendees, attendees, actionItems, removedItemIds } = body
  if ('title' in body && !String(title || '').trim()) return NextResponse.json({ error: 'Agenda wajib diisi' }, { status: 400 })
  if ('date' in body && !date) return NextResponse.json({ error: 'Tanggal wajib diisi' }, { status: 400 })

  const data = {}
  if ('date' in body) data.date = new Date(date)
  if ('type' in body) data.type = type
  if ('title' in body) data.title = String(title).trim()
  if ('notes' in body) data.notes = notes || null
  if ('location' in body) data.location = String(location || '').trim() || null
  if ('clientAttendees' in body) data.clientAttendees = String(clientAttendees || '').trim() || null

  let taggedIds = parseTags(existing.attendees)
  if (Array.isArray(attendees)) {
    const requested = [...new Set(attendees.filter(id => typeof id === 'string'))]
    taggedIds = requested.length
      ? (await prisma.user.findMany({ where: { id: { in: requested }, employeeStatus: 'ACTIVE' }, select: { id: true } })).map(u => u.id)
      : []
    data.attendees = taggedIds.length ? JSON.stringify(taggedIds) : null
  }

  const before = new Map(existing.actionItems.map(i => [i.id, i]))
  const rows = (Array.isArray(actionItems) ? actionItems : [])
    .filter(i => i?.description?.trim())
    .map((i, order) => ({ id: i.id, data: { ...talkingPointData(i), order } }))
  const create = rows.filter(r => !r.id).map(r => r.data)
  const update = rows.filter(r => before.has(r.id)).map(r => ({ where: { id: r.id }, data: r.data }))
  const remove = (Array.isArray(removedItemIds) ? removedItemIds : []).filter(id => before.has(id) && !before.get(id).taskId)

  const itemOps = {
    ...(create.length ? { create } : {}),
    ...(update.length ? { update } : {}),
    ...(remove.length ? { deleteMany: { id: { in: remove } } } : {}),
  }
  const note = await prisma.meetingNote.update({
    where: { id: existing.id },
    data: { ...data, ...(Object.keys(itemOps).length ? { actionItems: itemOps } : {}) },
    include: MOM_INCLUDE,
  })

  const project = await prisma.project.findUnique({ where: { id: params.id }, select: { name: true } })
  const newlyAssigned = rows
    .filter(r => r.data.assigneeId && r.data.assigneeId !== session.user.id && before.get(r.id)?.assigneeId !== r.data.assigneeId)
    .map(r => r.data)
  await Promise.all(newlyAssigned.map(i => notifyUser({
    userId: i.assigneeId,
    type: 'MOM_ACTION_ITEM',
    title: `Kamu dapat action item dari MoM "${note.title}"`,
    message: `${session.user.name} menugaskan: "${actionText(i)}"${i.dueDate ? ` · Deadline: ${i.dueDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''} · Project: ${project?.name ?? ''}`,
    link: `/projects/${params.id}`,
  })))

  const oldTags = new Set(parseTags(existing.attendees))
  const assignedIds = new Set(newlyAssigned.map(i => i.assigneeId))
  const summary = [...note.actionItems.map(i => `• ${i.description}`), (note.notes || '').trim()].filter(Boolean).join('\n')
  await Promise.all(taggedIds
    .filter(uid => !oldTags.has(uid) && uid !== session.user.id && !assignedIds.has(uid))
    .map(userId => notifyUser({
      userId,
      type: 'MOM_TAGGED',
      title: `${session.user.name} mencatat kamu sebagai peserta MoM "${note.title}"`,
      message: `Project: ${project?.name ?? ''}${summary ? `\n\n${summary.slice(0, 300)}${summary.length > 300 ? '…' : ''}` : ''}`,
      link: `/projects/${params.id}`,
    })))

  return NextResponse.json(note)
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!MOM_WRITE_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  // pastikan MoM memang milik project ini
  await ensureMomColumns()
  const note = await prisma.meetingNote.findFirst({ where: { id: params.noteId, projectId: params.id } })
  if (!note) return NextResponse.json({ error: 'MoM tidak ditemukan' }, { status: 404 })
  await prisma.meetingNote.delete({ where: { id: note.id } })
  await removeMomFiles(note.files)
  return NextResponse.json({ ok: true })
}
