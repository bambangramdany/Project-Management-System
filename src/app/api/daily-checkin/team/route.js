import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { summarizeCheckins } from '@/lib/checkinTime'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { NextResponse } from 'next/server'
import { isWorkDay } from '@/lib/holidays'
import { isBriefingExempt } from '@/lib/briefing'
import { HIDDEN_EMAILS } from '@/lib/teamDigest'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// GET: ringkasan check-in seluruh tim untuk periode tertentu
// Digunakan di halaman penilaian (scores) untuk menampilkan skor disiplin
export async function GET(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const allowed = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF']
  if (!allowed.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const period = searchParams.get('period') || new Date().toISOString().slice(0, 7)

  const [y, m] = period.split('-').map(Number)
  const startDate = `${period}-01`
  const nextM = m + 1 > 12 ? 1 : m + 1
  const nextY = m + 1 > 12 ? y + 1 : y
  const endDate = `${nextY}-${String(nextM).padStart(2, '0')}-01`

  // Hitung hari kerja dalam periode
  const workDays = []
  const d = new Date(startDate + 'T00:00:00Z')
  const end = new Date(endDate + 'T00:00:00Z')
  const today = new Date().toISOString().slice(0, 10)
  while (d < end) {
    const dateStr = d.toISOString().slice(0, 10)
    if (isWorkDay(dateStr) && dateStr <= today) workDays.push(dateStr) // Senin–Jumat, bukan libur nasional/cuti bersama
    d.setUTCDate(d.getUTCDate() + 1)
  }

  const records = await prisma.dailyCheckIn.findMany({
    where: { date: { gte: startDate, lt: endDate }, user: { role: { notIn: ['OWNER', 'DIRECTOR'] } } }, // Direksi tidak dihitung
    include: { user: { select: { id: true, name: true, divisi: true, role: true } } },
  })

  // Yang wajib check-in tapi belum sekali pun tetap harus terlihat. Yang tidak wajib (mis. Office Boy)
  // hanya muncul kalau memang mengisi.
  const staff = await prisma.user.findMany({
    where: {
      employeeStatus: 'ACTIVE',
      role: { notIn: ['OWNER', 'DIRECTOR'] },
      email: { notIn: HIDDEN_EMAILS },
      createdAt: { lt: end },
    },
    select: { id: true, name: true, email: true, divisi: true, role: true },
  })

  const [eventDays, absences] = await Promise.all([loadEventDays({ from: startDate, to: today }), loadAbsences({ from: startDate, to: today })])

  // Group by user
  const byUser = {}
  for (const u of staff) {
    if (!isBriefingExempt(u)) byUser[u.id] = { user: u, records: [] }
  }
  for (const r of records) {
    if (!byUser[r.userId]) byUser[r.userId] = { user: r.user, records: [] }
    byUser[r.userId].records.push(r)
  }

  const totalDays = workDays.length || 1

  const summary = Object.values(byUser).map(({ user, records }) => {
    const { morning: m, evening: e, totalDays: userDays } = summarizeCheckins(workDays, records, eventDays.get(user.id), absences.get(user.id))

    return {
      userId: user.id,
      userName: user.name,
      divisi: user.divisi,
      role: user.role,
      period,
      workDays: userDays,
      morning: { onTime: m.onTime, late: m.late, excused: m.excused, early: m.early, missed: m.missed, score: m.score },
      evening: { onTime: e.onTime, late: e.late, excused: e.excused, early: e.early, missed: e.missed, score: e.score },
    }
  })

  return NextResponse.json({ period, workDays: totalDays, summary })
}
