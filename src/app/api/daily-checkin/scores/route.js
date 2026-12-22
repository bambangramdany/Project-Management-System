import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { summarizeCheckins, morningStatus, eveningStatus } from '@/lib/checkinTime'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { NextResponse } from 'next/server'
import { isWorkDay } from '@/lib/holidays'

// Konversi skor 0-100 ke skala 1-5 (konsisten dengan KPI)
function toKpiScale(pct) {
  if (pct >= 90) return 5   // Istimewa
  if (pct >= 75) return 4   // Sangat Baik
  if (pct >= 55) return 3   // Baik
  if (pct >= 35) return 2   // Cukup
  return 1                  // Kurang
}

// GET: skor check-in satu user untuk satu periode
// ?userId=xxx&period=2026-06
// Juga mendukung ?period=2026-06 saja (userId = session user)
export const dynamic = 'force-dynamic'

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const userId  = searchParams.get('userId') || session.user.id
  const period  = searchParams.get('period') || new Date().toISOString().slice(0, 7)

  // Hanya diri sendiri atau superior yang boleh lihat
  const isSelf  = userId === session.user.id
  const isAdmin = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF'].includes(session.user.role)
  if (!isSelf && !isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const [y, m] = period.split('-').map(Number)
  const startDate = `${period}-01`
  const nextM = m + 1 > 12 ? 1 : m + 1
  const nextY = m + 1 > 12 ? y + 1 : y
  const endDate   = `${nextY}-${String(nextM).padStart(2, '0')}-01`

  const today = new Date().toISOString().slice(0, 10)

  // Hitung hari kerja yang sudah lewat (Mon–Fri) dalam periode
  const workDays = []
  const d = new Date(startDate + 'T00:00:00Z')
  const end = new Date(endDate + 'T00:00:00Z')
  while (d < end) {
    const dateStr = d.toISOString().slice(0, 10)
    if (isWorkDay(dateStr) && dateStr <= today) workDays.push(dateStr) // Senin–Jumat, bukan libur nasional/cuti bersama
    d.setUTCDate(d.getUTCDate() + 1)
  }

  const records = await prisma.dailyCheckIn.findMany({
    where: { userId, date: { gte: startDate, lt: endDate } },
  })

  const eventDays = (await loadEventDays({ from: startDate, to: today, userIds: [userId] })).get(userId)
  const absences = (await loadAbsences({ from: startDate, to: today, userIds: [userId] })).get(userId)
  const sum = summarizeCheckins(workDays, records, eventDays, absences)
  const byDate = Object.fromEntries(records.map(r => [r.date, r]))
  const mo = sum.morning, ev = sum.evening
  const morningPct = mo.score
  const eveningPct = ev.score

  return NextResponse.json({
    userId, period, workDays: sum.totalDays,
    morning: {
      onTime: mo.onTime, late: mo.late, excused: mo.excused, missed: mo.missed,
      pct: morningPct,
      kpiScore: toKpiScale(morningPct),   // 1–5
    },
    evening: {
      onTime: ev.onTime, late: ev.late, excused: ev.excused, missed: ev.missed,
      pct: eveningPct,
      kpiScore: toKpiScale(eveningPct),   // 1–5
    },
    // Data harian untuk grafik mini
    daily: workDays.filter(wd => !absences?.has(wd)).map(wd => {
      const rec = byDate[wd]
      const ms = morningStatus(rec), es = eveningStatus(rec, !!eventDays?.has(wd))
      return {
        date: wd,
        morningDone: !!rec?.morningAckAt,
        morningOnTime: ms === 'onTime' || ms === 'excused',
        eveningDone: !!rec?.eveningAt,
        eveningOnTime: es === 'onTime' || es === 'excused',
        eveningNote: rec?.eveningNote || null,
      }
    }),
  })
}
