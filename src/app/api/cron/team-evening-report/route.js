export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { sendEveningReports } from '@/lib/eveningReport'
import { missingBySuperior, createRecapMerger, hhmmWIB } from '@/lib/checkinRecap'

// Cron: setiap hari 21:00 WIB (14:00 UTC) — Senin s/d Jumat, setelah batas laporan sore.
// Laporan malam tim + rekap final "belum laporan sore" untuk atasan. Atasan yang menerima
// laporan malam mendapat rekap di bagian atasnya (satu pesan); atasan lain (Owner, PM Event) terpisah.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const nowWIB = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const dayOfWeek = nowWIB.getUTCDay()
  const todayDate = nowWIB.toISOString().slice(0, 10)
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return NextResponse.json({ skipped: true, reason: 'weekend' })
  }

  const { map, total, missing } = await missingBySuperior('evening', todayDate)
  const recap = createRecapMerger('evening', map, hhmmWIB())
  let reports = null
  try { reports = await sendEveningReports(todayDate, { decorate: recap.decorate }) } catch (e) { console.error('[evening-report]', e) }
  const checkinRecap = await recap.sendLeftovers()

  return NextResponse.json({ date: todayDate, totalUsers: total, missing, checkinRecap, reports })
}
