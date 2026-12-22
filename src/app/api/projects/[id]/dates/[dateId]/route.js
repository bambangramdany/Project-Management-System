import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { syncProjectDates } from '@/lib/projectDates'

const ALLOWED_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session || !ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json()
  const date = await prisma.projectDate.update({
    where: { id: params.dateId },
    data: {
      label: body.label ?? undefined,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      endDate: body.endDate !== undefined ? (body.endDate ? new Date(body.endDate) : null) : undefined,
      location: body.location ?? undefined,
      notes: body.notes ?? undefined,
    },
  })
  await syncProjectDates(prisma, date.projectId)
  return NextResponse.json(date)
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session || !ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const removed = await prisma.projectDate.delete({ where: { id: params.dateId } })
  await syncProjectDates(prisma, removed.projectId)
  return NextResponse.json({ ok: true })
}
