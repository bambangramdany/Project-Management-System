import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { loadAbsences } from '@/lib/absence'
import { loadCheckinSummary } from '@/lib/checkinScore'
import { checkinStreak } from '@/lib/checkinTime'
import { NextResponse } from 'next/server'
import { isWorkDay, todayWIBStr } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Finance meeting relevance: same logic as finance-meeting API
const FINANCE_PM_ROLES = ['PROJECT_MANAGER', 'PRODUCER', 'DIRECTOR', 'OWNER']
function getFinanceMeetingTypes(user) {
  const isFinance = (['FINANCE', 'FINANCE_STAFF', 'OWNER', 'DIRECTOR'].includes(user.role)) && user.divisi === 'FINANCE_HRGA'
  const isEvent   = FINANCE_PM_ROLES.includes(user.role) && user.divisi === 'EVENT'
  const isPH      = FINANCE_PM_ROLES.includes(user.role) && user.divisi === 'PH'
  const types = []
  if (isFinance) { types.push('FINANCE_EVENT'); types.push('FINANCE_PH') }
  if (isEvent)   types.push('FINANCE_EVENT')
  if (isPH)      types.push('FINANCE_PH')
  return [...new Set(types)]
}

export async function GET() {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = session.user.id
  const today = todayWIBStr()
  const period = today.slice(0, 7)

  // Angka check-in pagi & laporan sore sama persis dengan kartu "Disiplin Harian" (KPI)
  const { startDate, endDate, workDays, summary } = await loadCheckinSummary(userId, period)

  const financeTypes = getFinanceMeetingTypes(session.user)
  const needsFinance = financeTypes.length > 0

  // Streak boleh melewati pergantian bulan: lihat 90 hari ke belakang
  const streakFrom = new Date(Date.parse(today + 'T00:00:00Z') - 90 * 86400000).toISOString().slice(0, 10)

  const [updates, recentCheckIns, recentAbsences, activeTasks, personalTasks, financeAttendances] = await Promise.all([
    prisma.progressUpdate.findMany({
      where: { userId, date: { gte: new Date(startDate), lt: new Date(endDate) } },
      select: { date: true, late: true },
    }),
    prisma.dailyCheckIn.findMany({
      where: { userId, date: { gte: streakFrom, lte: today } },
      select: { date: true, morningAckAt: true, morningReasonStatus: true },
    }),
    loadAbsences({ from: streakFrom, to: today, userIds: [userId] }),
    prisma.task.count({ where: { assigneeId: userId, status: { not: 'DONE' } } }),
    prisma.personalTask.count({ where: { userId, status: { not: 'DONE' } } }),
    needsFinance ? prisma.financeMeetingAttendee.findMany({
      where: { userId, meetingLog: { weekDate: { gte: startDate, lt: endDate }, meetingType: { in: financeTypes } } },
      include: { meetingLog: { select: { weekDate: true, meetingType: true } } },
    }) : Promise.resolve([]),
  ])

  const away = recentAbsences.get(userId)
  const streakDays = []
  for (let t = Date.parse(streakFrom + 'T00:00:00Z'); t <= Date.parse(today + 'T00:00:00Z'); t += 86400000) {
    const ymd = new Date(t).toISOString().slice(0, 10)
    if (isWorkDay(ymd) && !away?.has(ymd)) streakDays.push(ymd)
  }

  // Hari kerja yang ada minimal satu update status tugas
  const updateDays = new Set(updates.map(u => new Date(u.date).toISOString().slice(0, 10)))
  const updateDayCount = workDays.filter(d => updateDays.has(d)).length

  // Finance meeting: tiap Jumat = 1 kesempatan per jenis meeting
  let financeMeetingRate = null
  let financeMeetingAttended = 0
  let financeMeetingTotal = 0
  if (needsFinance) {
    const attendedSet = new Set(financeAttendances.map(a => `${a.meetingLog.weekDate}__${a.meetingLog.meetingType}`))
    for (let t = Date.parse(startDate + 'T00:00:00Z'); t <= Date.parse(today + 'T00:00:00Z'); t += 86400000) {
      const day = new Date(t)
      if (day.getUTCDay() !== 5) continue
      const key = day.toISOString().slice(0, 10)
      financeTypes.forEach(type => {
        financeMeetingTotal++
        if (attendedSet.has(`${key}__${type}`)) financeMeetingAttended++
      })
    }
    if (financeMeetingTotal > 0) {
      financeMeetingRate = Math.round((financeMeetingAttended / financeMeetingTotal) * 100)
    }
  }

  return NextResponse.json({
    streak: checkinStreak(streakDays, recentCheckIns, today),
    morning: summary.morning,
    evening: summary.evening,
    workDaysThisMonth: workDays.length,
    updateRate: workDays.length ? Math.round((updateDayCount / workDays.length) * 100) : 0,
    updateDayCount,
    // `late` dicatat saat update disimpan; kolom `date` hanya tanggal, tidak menyimpan jam
    onTimeCount: updates.filter(u => !u.late).length,
    updateCount: updates.length,
    activeTasks: activeTasks + personalTasks,
    // Finance meeting stats
    financeMeetingRate,
    financeMeetingAttended,
    financeMeetingTotal,
    needsFinance,
  })
}
