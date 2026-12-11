export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { getSuperiorIds } from '@/lib/checkinNotify'
import { NextResponse } from 'next/server'
import { sendCreativeMorningDigest } from '@/lib/creativeNotify'
import { sendEventTeamDigests, sendDivisionDigest } from '@/lib/teamDigest'

// Cron: setiap hari 08:00 WIB (01:00 UTC) — Senin s/d Jumat (batas check-in 08:05 WIB)
// Notifikasi superior jika anggota tim belum morning check-in
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Tanggal hari ini dalam WIB (UTC+7)
  const nowUTC = new Date()
  const nowWIB = new Date(nowUTC.getTime() + 7 * 60 * 60 * 1000)
  const dayOfWeek = nowWIB.getUTCDay() // 0=Sun, 6=Sat
  const todayDate = nowWIB.toISOString().slice(0, 10)

  // Hanya hari kerja (Senin–Jumat)
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return NextResponse.json({ skipped: true, reason: 'weekend' })
  }

  // Semua user aktif (kecuali OWNER — OWNER tidak harus check-in)
  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE', NOT: { role: 'OWNER' } },
    select: { id: true, name: true, role: true, divisi: true },
  })

  // Cari siapa yang sudah check-in pagi ini
  const checkedIn = await prisma.dailyCheckIn.findMany({
    // Sudah check-in, ATAU punya keterangan izin/cuti yang sudah disetujui
    where: { date: todayDate, OR: [{ morningAckAt: { not: null } }, { morningReasonStatus: 'APPROVED' }] },
    select: { userId: true },
  })
  const checkedInSet = new Set(checkedIn.map(c => c.userId))

  // Semua user aktif (termasuk OWNER) untuk mapping superior
  const allUsers = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE' },
    select: { id: true, name: true, role: true, divisi: true },
  })

  // Untuk setiap user yang BELUM check-in, kirim notif ke superior-nya
  // Kumpulkan notif per superior untuk hindari spam (satu notif berisi banyak nama)
  const notifMap = {} // superiorId → [userName]

  for (const user of users) {
    if (checkedInSet.has(user.id)) continue // sudah check-in, skip

    const superiorIds = getSuperiorIds(user, allUsers)
    for (const supId of superiorIds) {
      if (!notifMap[supId]) notifMap[supId] = []
      notifMap[supId].push(user.name)
    }
  }

  // Kirim satu notifikasi per superior (berisi daftar nama yang belum check-in)
  let notified = 0
  for (const [supId, names] of Object.entries(notifMap)) {
    const uniqueNames = [...new Set(names)]
    await notifyUser({
      userId: supId,
      type: 'CHECKIN_MORNING_MISSING',
      title: `${uniqueNames.length} orang belum check-in pagi`,
      message: `Belum check-in pagi (batas 08:05 WIB) per pukul ${nowWIB.toISOString().slice(11, 16)} WIB hari ini:\n${uniqueNames.map(n => `• ${n}`).join('\n')}`,
      link: '/my-tasks',
    })
    notified++
  }

  // Ringkasan pagi tim Creative untuk Koordinator Creative (satu pesan WA)
  let creativeDigest = null
  try { creativeDigest = await sendCreativeMorningDigest(todayDate) } catch (e) { console.error('[creative-digest]', e) }
  // Ringkasan tim Event untuk Direktur Event + kapasitas PO/Production untuk PM Event
  let eventDigest = null
  try { eventDigest = await sendEventTeamDigests(todayDate) } catch (e) { console.error('[event-digest]', e) }

  // Ringkasan tim Finance & HRGA (Anung) dan tim PH (Gunadarma)
  let financeDigest = null, phDigest = null
  try { financeDigest = await sendDivisionDigest('finance', todayDate) } catch (e) { console.error('[finance-digest]', e) }
  try { phDigest = await sendDivisionDigest('ph', todayDate) } catch (e) { console.error('[ph-digest]', e) }

  return NextResponse.json({
    creativeDigest,
    eventDigest,
    financeDigest,
    phDigest,
    date: todayDate,
    totalUsers: users.length,
    checkedIn: checkedInSet.size,
    missing: users.length - checkedInSet.size,
    notified,
  })
}
