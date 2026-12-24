export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runCustomReminders } from '@/lib/waConfig'
import { sendEveningReports } from '@/lib/eveningReport'
import { startWaPacing } from '@/lib/notify'
import { missingBySuperior, createRecapMerger, hhmmWIB } from '@/lib/checkinRecap'
import { holidayName } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Cron: setiap hari 21:00 WIB (14:00 UTC) — Senin s/d Jumat, setelah batas laporan sore.
// Laporan malam tim + rekap final "belum laporan sore" untuk atasan. Atasan yang menerima
// laporan malam mendapat rekap di bagian atasnya (satu pesan); atasan lain (mis. Owner) terpisah.
export async function GET(req) {
  await loadHrdCalendar()
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('21.00', req) // pengingat sendiri dari halaman Notifikasi WA
  const nowWIB = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const dayOfWeek = nowWIB.getUTCDay()
  const todayDate = nowWIB.toISOString().slice(0, 10)
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return NextResponse.json({ skipped: true, reason: 'weekend' })
  }
  if (holidayName(todayDate)) {
    return NextResponse.json({ skipped: true, reason: 'holiday', holiday: holidayName(todayDate) })
  }

  const { map, total, missing, people, away } = await missingBySuperior('evening', todayDate)
  const recap = createRecapMerger('evening', map, hhmmWIB())
  let reports = null, checkinRecap = null
  const stopPacing = startWaPacing() // WA satu per satu, tidak serentak
  try {
    try { reports = await sendEveningReports(todayDate, { decorate: recap.decorate, missing: people, away }) } catch (e) { console.error('[evening-report]', e) }
    checkinRecap = await recap.sendLeftovers()
  } finally { stopPacing() }

  return NextResponse.json({ date: todayDate, totalUsers: total, missing, checkinRecap, reports })
}
