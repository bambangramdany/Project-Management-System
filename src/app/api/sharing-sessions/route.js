import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canManageHr } from '@/lib/hrAccess'
import { notifySharingSchedule } from '@/lib/sharingNotify'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const sessions = await prisma.sharingSession.findMany({
    orderBy: { scheduledDate: 'asc' },
    include: {
      user: { select: { id: true, name: true, role: true, jobTitle: true, divisi: true } },
      createdBy: { select: { id: true, name: true } },
    },
  })
  return Response.json(sessions)
}

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageHr(session.user)) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  // Satu jadwal, atau banyak sekaligus (giliran otomatis) lewat `items`
  const items = Array.isArray(body.items) ? body.items : [body]
  if (!items.length || items.length > 100 || items.some(i => !i?.userId || !i?.scheduledDate || isNaN(new Date(i.scheduledDate)))) {
    return Response.json({ error: 'userId dan scheduledDate wajib diisi' }, { status: 400 })
  }

  const records = await prisma.$transaction(items.map(i => prisma.sharingSession.create({
    data: {
      userId: i.userId,
      scheduledDate: new Date(i.scheduledDate),
      notes: i.notes || null,
      status: 'UPCOMING',
      createdById: session.user.id,
    },
    include: {
      user: { select: { id: true, name: true, role: true, jobTitle: true } },
      createdBy: { select: { id: true, name: true } },
    },
  })))
  for (const r of records) await notifySharingSchedule(r, session.user.id)

  return Response.json(Array.isArray(body.items) ? records : records[0], { status: 201 })
}
