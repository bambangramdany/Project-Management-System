export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { sendCreativeMorningDigest } from '@/lib/creativeNotify'
import { sendEventTeamDigests, sendDivisionDigest } from '@/lib/teamDigest'
import { missingBySuperior, createRecapMerger, hhmmWIB } from '@/lib/checkinRecap'
import { startWaPacing } from '@/lib/notify'
import { MORNING_DEADLINE_HOUR_WIB, MORNING_DEADLINE_LABEL } from '@/lib/checkinTime'
import { holidayName } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Cron: setiap hari 08:11 WIB (01:11 UTC, lewat /api/cron/morning) — Senin s/d Jumat.
// Batas check-in 08:10 WIB (08:10:59 masih tepat waktu): rekap "belum check-in" hanya
// dibuat SETELAH batas itu, agar yang check-in tepat waktu tidak terdaftar belum check-in.
// Isi: ringkasan pagi tim + rekap "belum check-in" untuk atasan. Atasan yang menerima ringkasan
// tim mendapat rekap di bagian atas ringkasannya (satu pesan); atasan lain (Owner) terpisah.
export async function GET(req) {
  await loadHrdCalendar()
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Tanggal hari ini dalam WIB (UTC+7)
  const nowWIB = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const dayOfWeek = nowWIB.getUTCDay() // 0=Sun, 6=Sat
  const todayDate = nowWIB.toISOString().slice(0, 10)

  // Hanya hari kerja (Senin–Jumat)
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return NextResponse.json({ skipped: true, reason: 'weekend' })
  }
  if (holidayName(todayDate)) {
    return NextResponse.json({ skipped: true, reason: 'holiday', holiday: holidayName(todayDate) })
  }

  // Bila cron terpicu sebelum batas (jadwal Vercel bisa meleset), lewati rekap check-in:
  // ringkasan tetap terkirim, tetapi tanpa daftar "belum check-in" yang belum tentu benar.
  const hourWIB = nowWIB.getUTCHours() + nowWIB.getUTCMinutes() / 60
  // Check-in 08:10:xx masih tepat waktu (lihat morningStatus), jadi rekap mulai 08:11
  const afterDeadline = hourWIB > MORNING_DEADLINE_HOUR_WIB
  const { map, total, missing } = afterDeadline
    ? await missingBySuperior('morning', todayDate)
    : { map: new Map(), total: null, missing: null }
  const recap = createRecapMerger('morning', map, hhmmWIB())
  const opts = { decorate: recap.decorate }

  const run = async (label, fn) => { try { return await fn() } catch (e) { console.error(`[${label}]`, e); return null } }
  const stopPacing = startWaPacing() // WA satu per satu, tidak serentak
  let creativeDigest, eventDigest, financeDigest, phDigest, checkinRecap
  try {
    creativeDigest = await run('creative-digest', () => sendCreativeMorningDigest(todayDate, opts))
    eventDigest = await run('event-digest', () => sendEventTeamDigests(todayDate, opts))
    financeDigest = await run('finance-digest', () => sendDivisionDigest('finance', todayDate, opts))
    phDigest = await run('ph-digest', () => sendDivisionDigest('ph', todayDate, opts))
    // Atasan yang tidak menerima ringkasan tim (atau ringkasannya gagal) → rekap terpisah
    checkinRecap = await recap.sendLeftovers()
  } finally { stopPacing() }

  return NextResponse.json({
    date: todayDate,
    totalUsers: total,
    missing,
    checkinRecap: afterDeadline ? checkinRecap : `dilewati: sebelum batas ${MORNING_DEADLINE_LABEL} WIB`,
    creativeDigest,
    eventDigest,
    financeDigest,
    phDigest,
  })
}
