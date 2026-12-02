export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { getSuperiorIds } from '@/lib/checkinNotify'
import { NextResponse } from 'next/server'
import { EVENING_DEADLINE_HOUR_WIB } from '@/lib/checkinTime'

// Cron: setiap hari 20:00 WIB (13:00 UTC) — Senin s/d Jumat
// Pengingat 1 jam sebelum batas laporan sore (21:00 WIB, lihat lib/checkinTime.js)
// Notifikasi superior jika anggota tim belum kirim evening progress report
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const nowUTC = new Date()
  const nowWIB = new Date(nowUTC.getTime() + 7 * 60 * 60 * 1000)
  const dayOfWeek = nowWIB.getUTCDay()
  const todayDate = nowWIB.toISOString().slice(0, 10)

  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return NextResponse.json({ skipped: true, reason: 'weekend' })
  }

  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE', NOT: { role: 'OWNER' } },
    select: { id: true, name: true, role: true, divisi: true },
  })

  // Cari siapa yang sudah kirim evening report hari ini
  const submitted = await prisma.dailyCheckIn.findMany({
    // Sudah lapor, ATAU punya keterangan izin/cuti yang sudah disetujui
    where: { date: todayDate, OR: [{ eveningAt: { not: null } }, { eveningReasonStatus: 'APPROVED' }] },
    select: { userId: true },
  })
  const submittedSet = new Set(submitted.map(c => c.userId))

  const allUsers = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE' },
    select: { id: true, name: true, role: true, divisi: true },
  })

  const notifMap = {} // superiorId → [userName]

  for (const user of users) {
    if (submittedSet.has(user.id)) continue

    // Kirim reminder langsung ke user yang belum laporan
    await notifyUser({
      userId: user.id,
      type: 'CHECKIN_EVENING_REMINDER',
      title: 'Pengingat: laporan progress sore belum dikirim',
      message: `Kamu belum mengirim laporan progress sore hari ini. Segera buka Tugas Saya dan kirim laporanmu — laporan setelah pukul ${EVENING_DEADLINE_HOUR_WIB}:00 WIB dinyatakan terlambat.`,
      link: '/my-tasks',
    })

    const superiorIds = getSuperiorIds(user, allUsers)
    for (const supId of superiorIds) {
      if (!notifMap[supId]) notifMap[supId] = []
      notifMap[supId].push(user.name)
    }
  }

  let notified = 0
  for (const [supId, names] of Object.entries(notifMap)) {
    const uniqueNames = [...new Set(names)]
    await notifyUser({
      userId: supId,
      type: 'CHECKIN_EVENING_MISSING',
      title: `${uniqueNames.length} orang belum laporan progress`,
      message: `Belum submit laporan progress sore per pukul ${nowWIB.toISOString().slice(11, 16)} WIB (batas ${EVENING_DEADLINE_HOUR_WIB}:00 WIB):\n${uniqueNames.map(n => `• ${n}`).join('\n')}`,
      link: '/my-tasks',
    })
    notified++
  }

  return NextResponse.json({
    date: todayDate,
    totalUsers: users.length,
    submitted: submittedSet.size,
    missing: users.length - submittedSet.size,
    notified,
  })
}
