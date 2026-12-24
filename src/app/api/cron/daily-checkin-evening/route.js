export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { prisma } from '@/lib/prisma'
import { notifyUser, startWaPacing } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { runCustomReminders } from '@/lib/waConfig'
import { EVENING_DEADLINE_HOUR_WIB } from '@/lib/checkinTime'
import { loadDayItems, formatPersonalReminder } from '@/lib/eveningReport'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { waBold } from '@/lib/teamDigest'
import { holidayName } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Cron: setiap hari 20:00 WIB (13:00 UTC) — Senin s/d Jumat
// Pengingat 1 jam sebelum batas laporan sore (21:00 WIB, lihat lib/checkinTime.js),
// hanya ke staf yang belum lapor, berisi rincian pekerjaannya hari ini. Rekap untuk atasan dikirim pukul 21:00 bersama
// laporan malam tim (lihat /api/cron/team-evening-report).
export async function GET(req) {
  await loadHrdCalendar()
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('20.00', req) // pengingat sendiri dari halaman Notifikasi WA

  const nowWIB = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const dayOfWeek = nowWIB.getUTCDay()
  const todayDate = nowWIB.toISOString().slice(0, 10)

  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return NextResponse.json({ skipped: true, reason: 'weekend' })
  }
  if (holidayName(todayDate)) {
    return NextResponse.json({ skipped: true, reason: 'holiday', holiday: holidayName(todayDate) })
  }

  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE', role: { notIn: ['OWNER', 'DIRECTOR'] } },
    select: { id: true },
  })

  // Sudah lapor, ATAU punya keterangan izin/cuti yang sudah disetujui
  const submitted = await prisma.dailyCheckIn.findMany({
    where: { date: todayDate, OR: [{ eveningAt: { not: null } }, { eveningReasonStatus: 'APPROVED' }] },
    select: { userId: true },
  })
  const submittedSet = new Set(submitted.map(c => c.userId))

  // Rincian pekerjaan hari ini untuk tiap staf yang belum lapor (satu query untuk semua)
  // Yang cuti/ganti hari (data HRD) tidak diingatkan
  const absences = await loadAbsences({ from: todayDate })
  const pending = users.filter(u => !submittedSet.has(u.id) && !absences.has(u.id))
  const eventDays = await loadEventDays({ from: todayDate })
  let items = []
  try { items = await loadDayItems(pending.map(u => u.id), todayDate) } catch (e) { console.error('[evening-reminder items]', e) }

  let reminded = 0
  const stopPacing = startWaPacing() // WA satu per satu, tidak serentak
  try {
    for (const user of pending) {
      await notifyUser({
        userId: user.id,
        type: 'CHECKIN_EVENING_REMINDER',
        title: 'Pengingat: laporan progress sore belum dikirim',
        waTitle: waBold('Pengingat laporan sore'),
        message: formatPersonalReminder({ items: items.filter(i => i.who === user.id), todayWIB: todayDate, deadlineHour: EVENING_DEADLINE_HOUR_WIB, eventDay: eventDays.get(user.id)?.get(todayDate) }),
        link: '/my-tasks',
      })
      reminded++
    }
  } finally { stopPacing() }

  return NextResponse.json({
    date: todayDate,
    totalUsers: users.length,
    submitted: submittedSet.size,
    missing: pending.length,
    reminded,
  })
}
