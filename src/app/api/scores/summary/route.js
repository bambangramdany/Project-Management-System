import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { CROSS_TEAM_PM_EMAIL, canViewAllScores, canScoreKpi, seesAllDivisi } from '@/lib/rbac'
import { PROJECT_SCORE_CRITERIA, isSupervisorKpi, isScorableProject } from '@/lib/constants'
import { endsInMonth } from '@/lib/projectDates'
import { loadRapor } from '@/lib/rapor'
import { todayWIBStr } from '@/lib/holidays'
import { NextResponse } from 'next/server'

function aggregate(scores, criteria) {
  const byCriteria = {}
  criteria.forEach(c => { byCriteria[c.key] = { sum: 0, count: 0 } })
  scores.forEach(s => {
    if (!byCriteria[s.criteria]) byCriteria[s.criteria] = { sum: 0, count: 0 }
    byCriteria[s.criteria].sum += s.score
    byCriteria[s.criteria].count += 1
  })
  const result = {}
  let totalSum = 0, totalCount = 0
  Object.entries(byCriteria).forEach(([key, { sum, count }]) => {
    result[key] = count ? sum / count : null
    totalSum += sum
    totalCount += count
  })
  return { byCriteria: result, overall: totalCount ? totalSum / totalCount : null, count: totalCount }
}

const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

// 0,1 poin per hari telat, maksimal 1 poin per bulan
const lateDeduction = days => Math.min(days, 10) / 10

function getUsersPromise(me) {
  if (canViewAllScores(me) || me.role === 'OWNER') {
    return prisma.user.findMany({
      where: { role: { notIn: ['OWNER', 'DIRECTOR'] }, email: { notIn: HIDDEN_EMAILS } },
      select: { id: true, name: true, jobTitle: true, role: true, divisi: true },
    })
  }
  // Wulan (PM Event): PIC dan anggota project Event (serta project yang menugaskan dia),
  // dari divisi mana pun, karena satu event bisa melibatkan tim PH atau Creative.
  if (me.email === CROSS_TEAM_PM_EMAIL) {
    const person = { select: { id: true, name: true, jobTitle: true, role: true, divisi: true, email: true } }
    return prisma.project.findMany({
      where: { OR: [{ division: 'EVENT' }, { picId: me.id }, { members: { some: { userId: me.id } } }] },
      select: { status: true, pitchStatus: true, pitchResult: true, pic: person, members: { select: { user: person } } },
    }).then(projects => {
      const map = {}
      projects.filter(isScorableProject)
        .flatMap(p => [p.pic, ...p.members.map(m => m.user)])
        .forEach(u => {
          if (!u || u.id === me.id) return
          if (['OWNER', 'DIRECTOR'].includes(u.role) || HIDDEN_EMAILS.includes(u.email)) return
          map[u.id] = u
        })
      return Object.values(map)
    })
  }
  if (me.role === 'DIRECTOR') {
    return prisma.user.findMany({
      where: { divisi: me.divisi, role: { notIn: ['OWNER', 'DIRECTOR'] }, email: { notIn: HIDDEN_EMAILS } },
      select: { id: true, name: true, jobTitle: true, role: true, divisi: true },
    })
  }
  if (me.role === 'PROJECT_MANAGER' || me.role === 'PRODUCER') {
    return prisma.project.findMany({
      where: { OR: [{ picId: me.id }, { members: { some: { userId: me.id } } }] },
      select: { members: { include: { user: { select: { id: true, name: true, jobTitle: true, role: true, divisi: true, email: true } } } } },
    }).then(myProjects => {
      const map = {}
      myProjects.forEach(p => p.members.forEach(m => {
        const u = m.user
        if (u.id === me.id) return
        if (['OWNER', 'DIRECTOR'].includes(u.role)) return
        if (u.divisi !== me.divisi) return
        // Filter: hanya tampilkan jika canScoreKpi mengizinkan (untuk menghormati pairing rules)
        if (!canScoreKpi(me, u)) return
        map[u.id] = u
      }))
      return Object.values(map)
    })
  }
  return Promise.resolve(null)
}

// ?period=YYYY-MM membatasi ringkasan tim ke satu bulan (default: bulan berjalan WIB).
// `mine` tetap akumulasi sepanjang waktu.
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const me = session.user
  const today = todayWIBStr()
  const requested = new URL(req.url).searchParams.get('period')
  const period = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested || '') ? requested : today.slice(0, 7)

  // Round 1: all independent queries in parallel
  const [customCriteria, myScores, myNotesRaw, allUsers] = await Promise.all([
    prisma.scoreCriterion.findMany({ where: { active: true }, orderBy: { order: 'asc' } }),
    prisma.projectScore.findMany({
      where: { userId: me.id },
      include: { project: { select: { id: true, name: true, client: { select: { name: true } } } } },
    }),
    (me.role === 'DIRECTOR' || me.role === 'OWNER')
      ? prisma.directorNote.findMany({
          where: { directorId: me.id },
          orderBy: { createdAt: 'desc' },
          select: { id: true, message: true, createdAt: true },
        })
      : Promise.resolve([]),
    getUsersPromise(me),
  ])

  const criteriaMap = new Map(PROJECT_SCORE_CRITERIA.map(c => [c.key, c]))
  customCriteria.forEach(c => criteriaMap.set(c.key, { key: c.key, label: c.label }))
  const criteria = Array.from(criteriaMap.values())
  const mine = aggregate(myScores, criteria)

  let team = []
  if (allUsers) {
    const users = seesAllDivisi(me) ? allUsers : allUsers.filter(u => u.divisi === me.divisi)
    const userIds = users.map(u => u.id)
    const [year, month] = period.split('-').map(Number)
    const monthStart = new Date(Date.UTC(year, month - 1, 1))
    const nextMonthStart = new Date(Date.UTC(year, month, 1))
    const from = `${period}-01`
    const lastDay = new Date(nextMonthStart.getTime() - 86400000).toISOString().slice(0, 10)
    const to = today < from || today > lastDay ? lastDay : today

    // Round 2: team-level queries all in parallel
    const [allScores, allKpi, monthUpdates, eventDays, absences, rapor] = await Promise.all([
      prisma.projectScore.findMany({
        where: { userId: { in: userIds } },
        include: { project: { select: {
          id: true, name: true, client: { select: { name: true } },
          startDate: true, endDate: true, projectDates: { select: { startDate: true, endDate: true } },
        } } },
      }),
      prisma.kpiAssessment.findMany({
        where: { userId: { in: userIds }, period },
      }),
      prisma.progressUpdate.findMany({
        where: { userId: { in: userIds }, date: { gte: monthStart, lt: nextMonthStart } },
        select: { userId: true, status: true, note: true, date: true, late: true },
      }),
      loadEventDays({ from, to, userIds }),
      loadAbsences({ from, to, userIds }),
      loadRapor(period),
    ])

    // Nilai project masuk ke bulan selesainya project, sama dengan tab Penilaian Project
    const monthScores = allScores.filter(s => s.project && endsInMonth(s.project, period))

    team = users.map(u => {
      const userScores = monthScores.filter(s => s.userId === u.id)
      const project = aggregate(userScores, criteria)

      const byProjectMap = {}
      userScores.forEach(s => {
        const pid = s.project?.id || s.projectId
        if (!byProjectMap[pid]) byProjectMap[pid] = { project: s.project, scores: [] }
        byProjectMap[pid].scores.push(s)
      })
      const byProject = Object.values(byProjectMap)
        .map(({ project: p, scores }) => ({ project: p, ...aggregate(scores, criteria) }))
        .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))

      const kpiForUser = allKpi.filter(a => a.userId === u.id && isSupervisorKpi(a))
      const kpiSum = kpiForUser.reduce((sum, a) => sum + a.score, 0)
      const kpiCount = kpiForUser.length
      const kpiOverall = kpiCount ? kpiSum / kpiCount : null
      const combinedSum = (project.overall ?? 0) * project.count + kpiSum
      const combinedCount = project.count + kpiCount
      const combinedOverallRaw = combinedCount ? combinedSum / combinedCount : null

      const userUpdates = monthUpdates.filter(m => m.userId === u.id)
      const delayedNotes = userUpdates.filter(m => ['DELAYED', 'HOLD', 'PROBLEM'].includes(m.status))
      // Telat dihitung per hari, bukan per tugas. Hari event/syuting atau cuti tidak dihitung.
      const lateDays = new Set(userUpdates
        .filter(m => m.late)
        .map(m => m.date.toISOString().slice(0, 10))
        .filter(day => !eventDays.get(u.id)?.has(day) && !absences.get(u.id)?.has(day))
      ).size
      const deduction = lateDeduction(lateDays) // kendala hanya dicatat, tidak memotong
      const combinedOverall = combinedOverallRaw != null ? Math.max(0, combinedOverallRaw - deduction) : combinedOverallRaw

      return {
        user: u,
        summary: {
          ...project,
          byProject,
          kpiOverall,
          kpiCount,
          combinedRaw: combinedOverallRaw,
          combinedOverall,
          deduction,
          rapor: rapor.get(u.id) || null,
          delayedCount: delayedNotes.length,
          lateDays,
          delayedNotes: delayedNotes.map(n => ({ status: n.status, note: n.note, date: n.date })),
        },
      }
    })
  }

  team.sort((a, b) => (a.user.divisi || '').localeCompare(b.user.divisi || '') || a.user.name.localeCompare(b.user.name))

  return NextResponse.json({ mine, myNotes: myNotesRaw, team, criteria, period })
}
