import { prisma } from '@/lib/prisma'
import { findIncomplete } from '@/lib/kpiReminder'
import { canScoreProject, canScoreProjectMember } from '@/lib/rbac'
import { RAPOR_FROM, isScorableProject, isScoredKpi, kpiDeadline, projectScorePeriod } from '@/lib/constants'
import { projectLabel } from '@/lib/projectLabel'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']
const person = { select: { id: true, role: true, divisi: true, email: true } }

/**
 * Rapor Merah periode YYYY-MM: yang terlambat atau belum mengisi KPI/Penilaian Project.
 * Hasil: Map userId -> daftar alasan. Kosong selama batas pengisian periode itu belum lewat.
 */
export async function loadRapor(period, now = new Date()) {
  await loadHrdCalendar()
  const rapor = new Map()
  const deadline = kpiDeadline(period)
  if (period < RAPOR_FROM || now <= deadline) return rapor
  const add = (userId, reason) => rapor.set(userId, [...(rapor.get(userId) || []), reason])

  const [users, criteriaRows, assessments, projects] = await Promise.all([
    prisma.user.findMany({
      where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS }, createdAt: { lte: deadline } },
      select: { id: true, name: true, email: true, role: true, divisi: true }, orderBy: { name: 'asc' },
    }),
    prisma.kpiCriterion.findMany({ where: { active: true }, select: { role: true, division: true, key: true } }),
    prisma.kpiAssessment.findMany({ where: { period }, select: { userId: true, evaluatorId: true, kpiKey: true, late: true } }),
    prisma.project.findMany({
      select: {
        id: true, name: true, client: { select: { name: true } }, division: true, picId: true,
        status: true, pitchStatus: true, pitchResult: true,
        startDate: true, endDate: true, projectDates: { select: { startDate: true, endDate: true } },
        pic: person, members: { select: { userId: true, user: person } },
        scores: { select: { userId: true, evaluatorId: true, createdAt: true } },
      },
    }),
  ])

  findIncomplete({ users, criteriaRows, assessments }).forEach(({ user, self, targets }) => {
    if (self) add(user.id, 'Penilaian Diri belum lengkap')
    if (targets.length) add(user.id, `KPI tim belum lengkap: ${targets.join(', ')}`)
  })

  const lateKpi = new Map()
  assessments.filter(a => a.late && isScoredKpi(a)).forEach(a => {
    if (!lateKpi.has(a.evaluatorId)) lateKpi.set(a.evaluatorId, new Set())
    lateKpi.get(a.evaluatorId).add(a.userId)
  })
  lateKpi.forEach((targets, userId) => add(userId, `KPI terlambat diisi untuk ${targets.size} orang`))

  const byId = new Map(users.map(u => [u.id, u]))
  projects.filter(p => isScorableProject(p) && projectScorePeriod(p) === period).forEach(p => {
    const onProject = [...new Set([p.picId, ...p.members.map(m => m.userId)])].map(id => byId.get(id)).filter(Boolean)
    // Waktu pertama kali tiap penilai menilai tiap anggota
    const first = new Map()
    p.scores.forEach(s => {
      const key = `${s.evaluatorId}:${s.userId}`
      if (!first.has(key) || s.createdAt < first.get(key)) first.set(key, s.createdAt)
    })
    const people = [p.pic, ...p.members.map(m => m.user)].filter(Boolean)
    const targets = [...new Map(people.map(u => [u.id, u])).values()].filter(u => byId.has(u.id))
    onProject.filter(e => !['OWNER', 'DIRECTOR'].includes(e.role) && canScoreProject(e, p)).forEach(evaluator => {
      const due = targets.filter(t => canScoreProjectMember(evaluator, t, p)).map(t => first.get(`${evaluator.id}:${t.id}`))
      const missing = due.filter(at => !at).length
      const late = due.filter(at => at && at > deadline).length
      if (missing) add(evaluator.id, `${projectLabel(p)}: ${missing} anggota belum dinilai`)
      if (late) add(evaluator.id, `${projectLabel(p)}: ${late} anggota dinilai terlambat`)
    })
  })

  return rapor
}
