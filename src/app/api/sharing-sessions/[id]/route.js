import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canManageHr } from '@/lib/hrAccess'
import { isFinanceDirector } from '@/lib/rbac'
import { notifySharingSchedule } from '@/lib/sharingNotify'

export const dynamic = 'force-dynamic'

function canScore(user) {
  return user?.canHrdEvaluate || user?.role === 'OWNER' || isFinanceDirector(user)
}

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const record = await prisma.sharingSession.findUnique({ where: { id: params.id } })
  if (!record) return Response.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const isOwner = record.userId === session.user.id
  const isManager = canManageHr(session.user)

  if (!isOwner && !isManager) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const data = {}
  // Presenter sendiri hanya bisa update topic
  if (isOwner) {
    if (body.topic !== undefined) data.topic = body.topic
  }
  // HRD/Owner bisa update semua field
  if (isManager) {
    if (body.userId) data.userId = body.userId
    if (body.scheduledDate !== undefined) data.scheduledDate = new Date(body.scheduledDate)
    if (body.notes !== undefined) data.notes = body.notes
    if (body.status !== undefined) data.status = body.status
    if (body.topic !== undefined) data.topic = body.topic
    if (body.agenda !== undefined) data.agenda = body.agenda
  }
  // HRD khusus (canHrdEvaluate / OWNER) bisa input skor penilaian
  if (canScore(session.user)) {
    if (body.scoreMateri !== undefined) data.scoreMateri = body.scoreMateri
    if (body.scorePenyampaian !== undefined) data.scorePenyampaian = body.scorePenyampaian
    if (body.scoreInteraksi !== undefined) data.scoreInteraksi = body.scoreInteraksi
    if (body.scoreWaktu !== undefined) data.scoreWaktu = body.scoreWaktu
    if (body.scoreNotes !== undefined) data.scoreNotes = body.scoreNotes
    if (body.scoreMateri !== undefined || body.scorePenyampaian !== undefined ||
        body.scoreInteraksi !== undefined || body.scoreWaktu !== undefined) {
      data.scoredById = session.user.id
      data.scoredAt = new Date()
    }
  }

  const updated = await prisma.sharingSession.update({
    where: { id: params.id },
    data,
    include: {
      user: { select: { id: true, name: true, role: true, jobTitle: true } },
      createdBy: { select: { id: true, name: true } },
    },
  })
  const moved = updated.userId !== record.userId || updated.scheduledDate.getTime() !== record.scheduledDate.getTime()
  if (moved && updated.status === 'UPCOMING') await notifySharingSchedule(updated, session.user.id)
  return Response.json(updated)
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageHr(session.user)) return Response.json({ error: 'Forbidden' }, { status: 403 })

  await prisma.sharingSession.delete({ where: { id: params.id } })
  return Response.json({ ok: true })
}
