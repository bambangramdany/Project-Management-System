import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { seesAllProjects, involvementWhere } from '@/lib/projectAccess'
import { classifyForPeriod, isPeriod, periodBounds } from '@/lib/kpiProjects'

export const dynamic = 'force-dynamic'

// Project per fase pada satu periode KPI (YYYY-MM), beserta waktu data ditarik.
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const period = new URL(req.url).searchParams.get('period')
  if (!isPeriod(period)) return NextResponse.json({ error: 'Periode tidak valid' }, { status: 400 })

  const now = new Date()
  const bounds = periodBounds(period, now)

  const [projects, logs] = await Promise.all([
    prisma.project.findMany({
      where: seesAllProjects(session.user) ? {} : involvementWhere(session.user.id),
      select: {
        id: true, name: true, status: true, picId: true, createdAt: true,
        briefDate: true, submitDate: true, submitDate2: true, startDate: true, endDate: true,
        client: { select: { name: true } },
        pic: { select: { name: true } },
        members: { select: { userId: true } },
        projectDates: { select: { startDate: true, endDate: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { entity: 'Project', action: 'PROJECT_STATUS_CHANGE' },
      select: { entityId: true, meta: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  const changes = {}
  for (const l of logs) {
    if (l.meta?.from && l.meta?.to) (changes[l.entityId] ||= []).push({ from: l.meta.from, to: l.meta.to, at: l.createdAt })
  }

  const items = projects.flatMap(p => {
    const c = classifyForPeriod(p, changes[p.id] || [], bounds)
    if (!c) return []
    return [{ id: p.id, name: p.name, client: p.client, picId: p.picId, picName: p.pic?.name || null, memberIds: p.members.map(m => m.userId), ...c }]
  })

  return NextResponse.json({ period, ...bounds, asOf: now.toISOString(), projects: items })
}
