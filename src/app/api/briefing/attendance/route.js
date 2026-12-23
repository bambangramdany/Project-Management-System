import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { ensureBriefingTable, touchAttendance, deviceLabel, todayWIB } from '@/lib/briefing'
import { recordJaasDevice } from '@/lib/jaasUsage'
import { MORNING_DEADLINE_HOUR_WIB, hourWIBOf } from '@/lib/checkinTime'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

export const dynamic = 'force-dynamic'

// POST { action: 'join' }            → buat baris kehadiran baru, balas { id }
// POST { action: 'ping', id }        → detak tiap menit selama di ruang
// POST { action: 'leave', id }       → catat jam keluar
// Body bisa dikirim lewat navigator.sendBeacon (text/plain), jadi dibaca sebagai teks.
export async function POST(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan' }, { status: 403 })

  let body = {}
  try { body = JSON.parse((await req.text()) || '{}') } catch { body = {} }
  const userId = session.user.id

  try {
    await ensureBriefingTable()
    if (body.action === 'join') {
      const date = todayWIB()
      const device = deviceLabel(req.headers.get('user-agent') || '')
      const row = await prisma.briefingAttendance.create({
        data: { userId, date, device },
        select: { id: true },
      })
      await recordJaasDevice(userId, body.deviceId, device)
      // Masuk ruang briefing = check-in pagi + hadir briefing. Gagal di sini tidak membatalkan masuk ruang.
      await recordMorningCheckIn(userId, date).catch(e => console.error('briefing check-in pagi', e))
      return NextResponse.json({ id: row.id })
    }
    if ((body.action === 'ping' || body.action === 'leave') && typeof body.id === 'string') {
      const row = await touchAttendance(body.id, userId, { leave: body.action === 'leave' })
      if (!row) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })
      return NextResponse.json({ ok: true })
    }
    return NextResponse.json({ error: 'Permintaan tidak dikenal' }, { status: 400 })
  } catch (e) {
    console.error('briefing attendance', e)
    return NextResponse.json({ error: 'Gagal mencatat kehadiran' }, { status: 500 })
  }
}

// Catat check-in pagi (DailyCheckIn.morningAckAt) dan kehadiran briefing (BriefingLog) saat masuk ruang.
// Check-in pagi yang sudah ada tidak ditimpa, jadi jam pertama masuk yang dipakai untuk skor Disiplin.
async function recordMorningCheckIn(userId, date) {
  const now = new Date()
  const existing = await prisma.dailyCheckIn.findUnique({ where: { userId_date: { userId, date } } })
  if (!existing?.morningAckAt) {
    await prisma.dailyCheckIn.upsert({
      where: { userId_date: { userId, date } },
      update: { morningAckAt: now },
      create: { userId, date, morningAckAt: now },
    })
  }
  const late = hourWIBOf(existing?.morningAckAt || now) > MORNING_DEADLINE_HOUR_WIB
  const log = await prisma.briefingLog.findUnique({ where: { userId_date: { userId, date } } })
  if (log?.status !== 'HADIR') {
    await prisma.briefingLog.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, status: 'HADIR', note: late ? 'Telat' : null },
      update: { status: 'HADIR', note: late ? 'Telat' : null },
    })
  }
}
