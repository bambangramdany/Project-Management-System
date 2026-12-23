import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { EVENING_START_HOUR_WIB, EVENING_DEADLINE_HOUR_WIB, MORNING_DEADLINE_HOUR_WIB, eveningStatus } from '@/lib/checkinTime'
import { loadEventDays, resolveEveningDay } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { NextResponse } from 'next/server'
import { logAudit } from '@/lib/audit'
import { isWorkDay, holidayName } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// WIB = UTC+7
function todayWIB() {
  const now = new Date()
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  return wib.toISOString().slice(0, 10)
}

function hourWIB() {
  const now = new Date()
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  return wib.getUTCHours() + wib.getUTCMinutes() / 60 // decimal hour
}

// GET: status check-in hari ini + ringkasan periode
export async function GET(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId') || session.user.id
  const period = searchParams.get('period') // YYYY-MM untuk ringkasan KPI
  // Dini hari setelah event/syuting: kartu masih menampilkan hari event
  const { date, eventDay, afterMidnight } = await resolveEveningDay(userId)

  // Check-in hari ini
  const today = await prisma.dailyCheckIn.findUnique({
    where: { userId_date: { userId, date } },
  })

  // Ringkasan periode (untuk kalkulasi KPI)
  let periodSummary = null
  if (period) {
    const [y, m] = period.split('-').map(Number)
    const startDate = `${period}-01`
    const nextM = m === 12 ? 1 : m + 1
    const nextY = m === 12 ? y + 1 : y
    const endDate = `${nextY}-${String(nextM).padStart(2, '0')}-01`
    // Hari cuti/ganti hari (data HRD) tidak dihitung
    const absences = (await loadAbsences({ from: startDate, to: endDate, userIds: [userId] })).get(userId)
    const records = (await prisma.dailyCheckIn.findMany({
      where: { userId, date: { gte: startDate, lt: endDate } },
    })).filter(r => !absences?.has(r.date))

    // Hitung hari kerja dalam periode (Senin-Jumat, bukan libur nasional/cuti bersama)
    const workDays = []
    const d = new Date(startDate + 'T00:00:00Z')
    const end = new Date(endDate + 'T00:00:00Z')
    while (d < end) {
      const ymd = d.toISOString().slice(0, 10)
      if (isWorkDay(ymd) && !absences?.has(ymd)) workDays.push(ymd)
      d.setUTCDate(d.getUTCDate() + 1)
    }

    const morningOnTime = records.filter(r => {
      // Excuse approved = dianggap on time
      if (r.morningReasonStatus === 'APPROVED') return true
      if (!r.morningAckAt) return false
      const wib = new Date(r.morningAckAt.getTime() + 7 * 60 * 60 * 1000)
      const h = wib.getUTCHours() + wib.getUTCMinutes() / 60
      return h <= MORNING_DEADLINE_HOUR_WIB // <= batas check-in pagi (08:10 WIB)
    }).length
    const morningLate = records.filter(r => {
      if (r.morningReasonStatus === 'APPROVED') return false // excuse approved = tidak dihitung terlambat
      if (!r.morningAckAt) return false
      const wib = new Date(r.morningAckAt.getTime() + 7 * 60 * 60 * 1000)
      const h = wib.getUTCHours() + wib.getUTCMinutes() / 60
      return h > MORNING_DEADLINE_HOUR_WIB
    }).length
    const morningMissed = workDays.filter(wd => {
      const past = wd < date
      if (!past) return false
      const r = records.find(r => r.date === wd)
      if (r?.morningAckAt) return false
      if (r?.morningReasonStatus === 'APPROVED') return false // excuse approved = tidak absen
      return true
    }).length

    const eventDays = (await loadEventDays({ from: startDate, to: date, userIds: [userId] })).get(userId)
    const eveningKinds = records.map(r => eveningStatus(r, !!eventDays?.has(r.date)))
    const eveningOnTime = eveningKinds.filter(k => k === 'onTime' || k === 'excused').length
    const eveningLate = eveningKinds.filter(k => k === 'late').length
    const eveningMissed = workDays.filter(wd => {
      const past = wd < date
      if (!past) return false
      const r = records.find(r => r.date === wd)
      if (r?.eveningAt) return false
      if (r?.eveningReasonStatus === 'APPROVED') return false
      return true
    }).length

    const totalWorkDays = workDays.filter(wd => wd <= date).length || 1
    periodSummary = {
      period, workDays: totalWorkDays,
      morning: { onTime: morningOnTime, late: morningLate, missed: morningMissed },
      evening: { onTime: eveningOnTime, late: eveningLate, missed: eveningMissed },
      // Skor 0-100: onTime=100%, late=50%, missed=0%
      morningScore: Math.round((morningOnTime * 100 + morningLate * 50) / totalWorkDays),
      eveningScore: Math.round((eveningOnTime * 100 + eveningLate * 50) / totalWorkDays),
    }
  }

  const currentHour = hourWIB()
  const workDay = isWorkDay(date)
  const onLeave = (await loadAbsences({ from: date, userIds: [userId] })).has(userId)
  const morningLate = today?.morningAckAt
    ? (() => { const wib = new Date(today.morningAckAt.getTime() + 7 * 60 * 60 * 1000); return (wib.getUTCHours() + wib.getUTCMinutes() / 60) > MORNING_DEADLINE_HOUR_WIB })()
    : false

  return NextResponse.json({
    ...(today || {}),
    date,
    currentHour,
    morningLate,
    eventDay,
    afterMidnight,
    // Hari libur (Sabtu/Minggu, libur nasional, cuti bersama): kartu check-in tidak ditampilkan
    isWorkDay: workDay,
    holidayName: holidayName(date),
    onLeave, // cuti/ganti hari dari aplikasi HRD
    showEveningForm: workDay && !onLeave && !today?.eveningAt,
    eveningOverdue: workDay && !onLeave && !eventDay && currentHour >= EVENING_DEADLINE_HOUR_WIB && !today?.eveningAt,
    periodSummary,
  })
}

// POST: morning acknowledgment
export async function POST(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Mode pengawasan (Owner melihat sebagai user lain): jangan catat check-in atas nama user tsb
  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan: check-in tidak bisa dilakukan atas nama user lain' }, { status: 403 })

  const date = todayWIB()
  const now = new Date()
  const userId = session.user.id

  // Jangan timpa jika sudah check-in pagi
  const existing = await prisma.dailyCheckIn.findUnique({
    where: { userId_date: { userId, date } },
  })
  if (existing?.morningAckAt) return NextResponse.json(existing)

  const record = await prisma.dailyCheckIn.upsert({
    where: { userId_date: { userId, date } },
    update: { morningAckAt: now },
    create: { userId, date, morningAckAt: now },
  })

  return NextResponse.json(record)
}

// PATCH: evening progress report
export async function PATCH(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan: konfirmasi selesai kerja tidak bisa dilakukan atas nama user lain' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const eveningNote = body.eveningNote || null

  const { date, eventDay, afterMidnight } = await resolveEveningDay(session.user.id)
  const now = new Date()

  // Batalkan konfirmasi hari ini (salah tekan) — hanya sebelum batas laporan sore (hari event/syuting: tanpa batas 21:00)
  if (body.undo) {
    if (!eventDay && hourWIB() >= EVENING_DEADLINE_HOUR_WIB) return NextResponse.json({ error: 'Sudah lewat batas laporan sore, konfirmasi tidak bisa dibatalkan' }, { status: 400 })
    const cur = await prisma.dailyCheckIn.findUnique({ where: { userId_date: { userId: session.user.id, date } } })
    if (!cur?.eveningAt) return NextResponse.json(cur || {})
    if (cur.eveningReasonStatus) return NextResponse.json({ error: 'Sudah ada alasan laporan sore yang diajukan, tidak bisa dibatalkan' }, { status: 400 })
    const record = await prisma.dailyCheckIn.update({ where: { id: cur.id }, data: { eveningAt: null, eveningNote: null } })
    await logAudit({
      userId: session.user.id, action: 'CHECKIN_EVENING_UNDO', entity: 'DailyCheckIn', entityId: cur.id,
      summary: `${session.user.name} membatalkan konfirmasi selesai kerja ${date} (tercatat ${new Date(cur.eveningAt.getTime() + 7 * 3600000).toISOString().slice(11, 16)} WIB)`,
    }).catch(() => {})
    return NextResponse.json(record)
  }

  // Konfirmasi selesai kerja baru dibuka 17:00 WIB (sebelum itu dinilai 'terlalu awal' = 0)
  if (!afterMidnight && hourWIB() < EVENING_START_HOUR_WIB) {
    return NextResponse.json({ error: `Konfirmasi selesai kerja dibuka pukul ${EVENING_START_HOUR_WIB}.00 WIB` }, { status: 400 })
  }
  // Sudah konfirmasi hari ini → jangan timpa jamnya (klik ganda / tab lain)
  const existingEvening = await prisma.dailyCheckIn.findUnique({ where: { userId_date: { userId: session.user.id, date } } })
  if (existingEvening?.eveningAt) return NextResponse.json(existingEvening)

  const record = await prisma.dailyCheckIn.upsert({
    where: { userId_date: { userId: session.user.id, date } },
    update: { eveningNote: eveningNote ? eveningNote.trim() : null, eveningAt: now },
    create: { userId: session.user.id, date, eveningNote: eveningNote ? eveningNote.trim() : null, eveningAt: now },
  })

  return NextResponse.json(record)
}
