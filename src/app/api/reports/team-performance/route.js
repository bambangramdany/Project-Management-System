import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isSupervisorKpi } from '@/lib/constants'
import { loadAbsences } from '@/lib/absence'
import { EVENING_DEADLINE_HOUR_UTC } from '@/lib/checkinTime'
import { NextResponse } from 'next/server'
import { isWorkDay, todayWIBStr } from '@/lib/holidays'
import { isFinanceDirector } from '@/lib/rbac'
import { selfAssessmentStatus } from '@/lib/kpiLock'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

const VIEWER_ROLES = ['OWNER', 'DIRECTOR', 'FINANCE', 'PROJECT_MANAGER', 'PRODUCER']
const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

// Hari kerja (Senin–Jumat, bukan tanggal merah) dari awal bulan sampai hari ini (WIB) atau akhir bulan.
function workDayList(startStr, endStr) {
  const days = []
  const d = new Date(startStr + 'T00:00:00Z')
  const end = new Date(endStr + 'T00:00:00Z')
  while (d <= end) {
    const ymd = d.toISOString().slice(0, 10)
    if (isWorkDay(ymd)) days.push(ymd)
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return days
}

const toWIBDate = (date) => new Date(new Date(date).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)

export async function GET(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!VIEWER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
  const { searchParams } = new URL(req.url)
  const month  = searchParams.get('month') || new Date().toISOString().slice(0, 7) // YYYY-MM
  const divisi = searchParams.get('divisi') || null

  const [year, mon] = month.split('-').map(Number)
  const monthStart = new Date(year, mon - 1, 1)
  const monthEnd   = new Date(year, mon, 0, 23, 59, 59)

  // DailyCheckIn.date is a String (YYYY-MM-DD), so filter with string comparison
  const monthStartStr = `${year}-${String(mon).padStart(2, '0')}-01`
  const monthEndStr   = `${year}-${String(mon).padStart(2, '0')}-${String(new Date(year, mon, 0).getDate()).padStart(2, '0')}`

  const todayStr = todayWIBStr()
  const workDayDates = workDayList(monthStartStr, todayStr < monthEndStr ? todayStr : monthEndStr)
  const workDaySet = new Set(workDayDates)
  const workDays = workDayDates.length

  // DIRECTOR: only their own divisi (unless OWNER/FINANCE/PM). Direktur Finance & HRGA lihat semua.
  const divisiFilter = session.user.role === 'DIRECTOR' && !isFinanceDirector(session.user) && !divisi
    ? session.user.divisi
    : divisi || undefined

  const users = await prisma.user.findMany({
    where: {
      employeeStatus: 'ACTIVE',
      email: { notIn: HIDDEN_EMAILS },
      role: { notIn: ['OWNER', 'DIRECTOR'] }, // Direksi tidak dihitung, meski mengisi check-in
      ...(divisiFilter ? { divisi: divisiFilter } : {}),
    },
    select: { id: true, name: true, role: true, divisi: true, jobTitle: true },
    orderBy: [{ divisi: 'asc' }, { name: 'asc' }],
  })

  const userIds = users.map(u => u.id)

  const [checkIns, updates, kpiScores, hrdEvals, weights, sharingSessions] = await Promise.all([
    prisma.dailyCheckIn.findMany({
      where: { userId: { in: userIds }, date: { gte: monthStartStr, lte: monthEndStr } },
      select: { userId: true, morningAckAt: true, eveningAt: true, date: true },
    }),
    prisma.progressUpdate.findMany({
      where: { userId: { in: userIds }, date: { gte: monthStart, lte: monthEnd } },
      select: { userId: true, date: true, status: true },
    }),
    prisma.kpiAssessment.findMany({
      where: { userId: { in: userIds }, period: month },
      select: { userId: true, evaluatorId: true, kpiKey: true, score: true },
    }),
    prisma.hrdMonthlyEvaluation.findMany({
      where: { userId: { in: userIds }, period: month },
      select: { userId: true, attitudeScore: true, skillScore: true },
    }),
    prisma.evaluationWeight.findFirst({ orderBy: { createdAt: 'desc' } }),
    prisma.sharingSession.findMany({
      where: {
        status: 'DONE',
        scheduledDate: { gte: monthStart, lte: monthEnd },
        userId: { in: userIds },
      },
      select: { userId: true },
    }),
  ])

  const w = weights || { kpiWeight: 40, attendanceWeight: 20, sharingWeight: 15, attitudeWeight: 15, skillWeight: 10 }

  // Group by userId
  const checkInMap = {}
  checkIns.forEach(c => {
    if (!checkInMap[c.userId]) checkInMap[c.userId] = []
    checkInMap[c.userId].push(c)
  })

  const updateMap = {}
  updates.forEach(u => {
    if (!updateMap[u.userId]) updateMap[u.userId] = []
    updateMap[u.userId].push(u)
  })

  // PM/Producer juga dinilai atasan: baris miliknya sendiri ikut aturan lib/kpiLock
  const myId = session.user.id
  const ratedByOthers = kpiScores.some(k => k.userId === myId && k.evaluatorId !== myId)
  const myKpiLocked = ratedByOthers && !!(await selfAssessmentStatus(session.user, [month]))[month]

  const kpiMap = {}
  kpiScores.filter(k => isSupervisorKpi(k) && !(myKpiLocked && k.userId === myId)).forEach(k => {
    if (!kpiMap[k.userId]) kpiMap[k.userId] = []
    kpiMap[k.userId].push(k)
  })

  const hrdMap = {}
  hrdEvals.forEach(h => { hrdMap[h.userId] = h })

  const sharingMap = {}
  sharingSessions.forEach(s => { sharingMap[s.userId] = (sharingMap[s.userId] || 0) + 1 })

  const absences = await loadAbsences({ from: monthStartStr, to: monthEndStr, userIds })

  const result = users.map(user => {
    const uid = user.id
    // Hari cuti/ganti hari (data HRD) tidak dihitung
    const myDays = new Set([...workDaySet].filter(d => !absences.get(uid)?.has(d)))

    // Check-in
    const userCheckIns = checkInMap[uid] || []
    const morningCount = userCheckIns.filter(c => c.morningAckAt && myDays.has(c.date)).length
    const eveningCount = userCheckIns.filter(c => c.eveningAt && myDays.has(c.date)).length
    const checkInRate  = myDays.size > 0 ? Math.round((morningCount / myDays.size) * 100) : workDays > 0 ? 100 : 0 // cuti sepanjang periode: jangan jadi 0

    // Task updates
    const userUpdates = updateMap[uid] || []
    const uniqueUpdateDays = new Set(userUpdates.map(u => toWIBDate(u.date)).filter(d => myDays.has(d))).size
    const updateRate = myDays.size > 0 ? Math.round((uniqueUpdateDays / myDays.size) * 100) : workDays > 0 ? 100 : 0

    // On-time updates (before 21:00 WIB = 14:00 UTC)
    const onTimeCount = userUpdates.filter(u => new Date(u.date).getUTCHours() < EVENING_DEADLINE_HOUR_UTC).length
    const onTimeRate  = userUpdates.length > 0 ? Math.round((onTimeCount / userUpdates.length) * 100) : null

    // KPI scores
    const userKpi = kpiMap[uid] || []
    const kpiAvg  = userKpi.length > 0
      ? Math.round((userKpi.reduce((s, k) => s + k.score, 0) / userKpi.length) * 10) / 10
      : null

    // HRD eval
    const hrd = hrdMap[uid] || null
    const attitudeScore = hrd?.attitudeScore ?? null
    const skillScore    = hrd?.skillScore    ?? null

    // Sharing sessions this month
    const sharingCount = sharingMap[uid] || 0

    // Weighted total score (0–100)
    // attendance: checkInRate
    // kpi: kpiAvg (1–5 scale) → /5*100
    // sharing: capped at 100% if ≥1 session, 50% if 0
    // attitude: attitudeScore/5*100
    // skill: skillScore/5*100
    const hasEnoughData = !(myKpiLocked && uid === myId) && (kpiAvg !== null || attitudeScore !== null)
    let totalScore = null
    if (hasEnoughData) {
      const kpiPct       = kpiAvg !== null ? (kpiAvg / 5) * 100 : 0
      const attendancePct = checkInRate
      const sharingPct   = sharingCount >= 1 ? 100 : 50
      const attitudePct  = attitudeScore !== null ? (attitudeScore / 5) * 100 : 0
      const skillPct     = skillScore !== null ? (skillScore / 5) * 100 : 0

      totalScore = Math.round(
        (kpiPct * w.kpiWeight + attendancePct * w.attendanceWeight +
         sharingPct * w.sharingWeight + attitudePct * w.attitudeWeight +
         skillPct * w.skillWeight) / 100
      )
    }

    return {
      id: uid,
      name: user.name,
      role: user.role,
      divisi: user.divisi,
      jobTitle: user.jobTitle,
      activeDays: myDays.size, // hari kerja dikurangi cuti, penyebut check-in & update
      morningCount,
      eveningCount,
      checkInRate,
      uniqueUpdateDays,
      updateRate,
      onTimeRate,
      kpiAvg,
      kpiCount: userKpi.length,
      attitudeScore,
      skillScore,
      sharingCount,
      totalScore,
      workDays,
    }
  })

  return NextResponse.json({ month, workDays, weights: w, users: result })
  } catch (e) {
    console.error('GET /api/reports/team-performance error:', e)
    return NextResponse.json({ error: 'Gagal memuat laporan kinerja tim' }, { status: 500 })
  }
}
