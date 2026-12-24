import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canOpenAttitude, canEvaluateAttitude, evaluatesAllDivisions } from '@/lib/attitudeAccess'

export const dynamic = 'force-dynamic'

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/
const validScore = v => v === null || v === undefined || (typeof v === 'number' && v >= 1 && v <= 5)

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canOpenAttitude(session.user)) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(req.url)
  const period = searchParams.get('period')
  const userId = searchParams.get('userId')

  const where = {}
  if (period) where.period = period
  if (userId) where.userId = userId
  // Direktur divisi hanya menerima nilai dan catatan timnya sendiri
  if (!evaluatesAllDivisions(session.user)) {
    where.user = { divisi: session.user.divisi, role: { notIn: ['OWNER', 'DIRECTOR'] } }
  }

  const evals = await prisma.hrdMonthlyEvaluation.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, role: true, jobTitle: true, divisi: true } },
      evaluator: { select: { id: true, name: true } },
    },
    orderBy: [{ period: 'desc' }, { user: { name: 'asc' } }],
  })
  return Response.json(evals)
}

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canOpenAttitude(session.user)) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { userId, period, attitudeScore, attitudeNotes, skillScore, skillNotes, skillActivities } = body
  if (!userId || !period) return Response.json({ error: 'userId dan period wajib diisi' }, { status: 400 })
  if (!PERIOD.test(period)) return Response.json({ error: 'Format period harus YYYY-MM' }, { status: 400 })
  if (!validScore(attitudeScore) || !validScore(skillScore)) {
    return Response.json({ error: 'Nilai harus 1 sampai 5' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, divisi: true } })
  if (!target) return Response.json({ error: 'Anggota tidak ditemukan' }, { status: 404 })
  if (!canEvaluateAttitude(session.user, target)) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const values = {
    attitudeScore: attitudeScore ?? null,
    attitudeNotes: attitudeNotes || null,
    skillScore: skillScore ?? null,
    skillNotes: skillNotes || null,
    skillActivities: skillActivities || null,
    evaluatorId: session.user.id,
  }
  const record = await prisma.hrdMonthlyEvaluation.upsert({
    where: { userId_period: { userId, period } },
    create: { userId, period, ...values },
    update: values,
    include: {
      user: { select: { id: true, name: true, role: true, jobTitle: true } },
      evaluator: { select: { id: true, name: true } },
    },
  })
  return Response.json(record)
}
