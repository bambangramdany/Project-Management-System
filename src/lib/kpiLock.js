import { prisma } from '@/lib/prisma'
import { canViewKpiSummary } from '@/lib/rbac'
import { criteriaKeysResolver } from '@/lib/kpiReminder'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Nilai atasan tertutup bagi yang dinilai sampai Penilaian Diri periode itu lengkap.
// Direksi dan Finance dikecualikan: mereka memang melihat penilaian semua orang.
export async function selfAssessmentStatus(user, periods) {
  await loadHrdCalendar()
  const wanted = [...new Set(periods)]
  if (canViewKpiSummary(user) || !wanted.length) return {}

  const [criteriaRows, filled] = await Promise.all([
    prisma.kpiCriterion.findMany({
      where: { role: user.role, active: true },
      orderBy: { order: 'asc' },
      select: { role: true, division: true, key: true },
    }),
    prisma.kpiAssessment.findMany({
      where: { userId: user.id, evaluatorId: user.id, period: { in: wanted } },
      select: { period: true, kpiKey: true },
    }),
  ])
  const keys = criteriaKeysResolver(criteriaRows)(user)
  const done = new Set(filled.map(a => `${a.period}:${a.kpiKey}`))

  const status = {}
  wanted.forEach(period => {
    const missing = keys.filter(k => !done.has(`${period}:${k}`)).length
    if (missing) status[period] = { missing, total: keys.length }
  })
  return status
}

const isFromOthers = (a, userId) => a.userId === userId && a.evaluatorId !== userId

/** Nilai dan komentar atasan dibuang di server, jadi tidak bisa dibaca lewat devtools. */
export async function hideSupervisorScores(user, assessments) {
  const status = await selfAssessmentStatus(user, assessments.filter(a => isFromOthers(a, user.id)).map(a => a.period))
  return assessments.map(a => (isFromOthers(a, user.id) && status[a.period]
    ? { ...a, score: null, comment: null, late: false, locked: true, selfProgress: status[a.period] }
    : a))
}
