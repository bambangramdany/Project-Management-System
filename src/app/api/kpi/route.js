import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canScoreKpi, canViewKpiSummary } from '@/lib/rbac'
import { kpiDeadline } from '@/lib/constants'
import { hideSupervisorScores } from '@/lib/kpiLock'
import { NextResponse } from 'next/server'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

export async function GET(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId')
  const period = searchParams.get('period')

  const where = {}
  if (period) where.period = period

  if (canViewKpiSummary(session.user)) {
    if (userId) where.userId = userId
  } else {
    // Non-HR/management: can only see assessments they gave or received
    where.OR = [{ userId: session.user.id }, { evaluatorId: session.user.id }]
    if (userId) where.AND = [{ userId }]
  }

  const assessments = await prisma.kpiAssessment.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, jobTitle: true, role: true, divisi: true } },
      evaluator: { select: { id: true, name: true, jobTitle: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })

  return NextResponse.json(await hideSupervisorScores(session.user, assessments))
}

export async function POST(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json() // { userId, period, items: [{ kpiKey, score, comment }] }
  if (!body.userId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(body.period || '') || !Array.isArray(body.items)) {
    return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, name: true, email: true, divisi: true, role: true } })
  if (!target) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 })

  if (!canScoreKpi(session.user, target)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Terlambat = pertama kali diisi setelah batas. Mengedit nilai yang sudah masuk tepat waktu
  // tidak mengubahnya jadi terlambat, jadi `late` hanya diisi saat create.
  const isLate = new Date() > kpiDeadline(body.period)

  const results = await Promise.all(body.items.map(item =>
    prisma.kpiAssessment.upsert({
      where: {
        userId_evaluatorId_period_kpiKey: {
          userId: body.userId,
          evaluatorId: session.user.id,
          period: body.period,
          kpiKey: item.kpiKey,
        },
      },
      update: { score: item.score, comment: item.comment || null },
      create: {
        userId: body.userId,
        evaluatorId: session.user.id,
        period: body.period,
        kpiKey: item.kpiKey,
        score: item.score,
        comment: item.comment || null,
        late: isLate,
      },
    })
  ))

  return NextResponse.json(results, { status: 201 })
}
