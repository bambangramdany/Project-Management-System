export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { sendCreativeMorningDigest } from '@/lib/creativeNotify'
import { sendEventTeamDigests, sendDivisionDigest } from '@/lib/teamDigest'
import { missingBySuperior, createRecapMerger, hhmmWIB } from '@/lib/checkinRecap'

// Cron: setiap hari 08:00 WIB (01:00 UTC) — Senin s/d Jumat (batas check-in 08:05 WIB)
// Ringkasan pagi tim + rekap "belum check-in" untuk atasan. Atasan yang menerima ringkasan
// tim mendapat rekap di bagian atas ringkasannya (satu pesan); atasan lain (Owner) terpisah.
export async function GET(req) {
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

  const { map, total, missing } = await missingBySuperior('morning', todayDate)
  const recap = createRecapMerger('morning', map, hhmmWIB())
  const opts = { decorate: recap.decorate }

  const run = async (label, fn) => { try { return await fn() } catch (e) { console.error(`[${label}]`, e); return null } }
  const creativeDigest = await run('creative-digest', () => sendCreativeMorningDigest(todayDate, opts))
  const eventDigest = await run('event-digest', () => sendEventTeamDigests(todayDate, opts))
  const financeDigest = await run('finance-digest', () => sendDivisionDigest('finance', todayDate, opts))
  const phDigest = await run('ph-digest', () => sendDivisionDigest('ph', todayDate, opts))

  // Atasan yang tidak menerima ringkasan tim (atau ringkasannya gagal) → rekap terpisah
  const checkinRecap = await recap.sendLeftovers()

  return NextResponse.json({
    date: todayDate,
    totalUsers: total,
    missing,
    checkinRecap,
    creativeDigest,
    eventDigest,
    financeDigest,
    phDigest,
  })
}
