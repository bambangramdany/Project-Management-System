export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { sendEventTeamDigests, sendDivisionDigest } from '@/lib/teamDigest'
import { sendCreativeMorningDigest } from '@/lib/creativeNotify'

/**
 * Kirim ringkasan tim sekarang (untuk uji coba / kirim ulang), TANPA menjalankan
 * rekap check-in pagi. Dilindungi CRON_SECRET.
 *   POST ?which=event     → David (tim Event) + Wulan & Irham (kapasitas PO/Production)
 *   POST ?which=creative  → Fakhril (tim Creative)
 *   POST ?which=finance   → Anung (tim Finance & HRGA)
 *   POST ?which=ph        → Gunadarma (tim PH)
 */
export async function POST(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const which = new URL(req.url).searchParams.get('which') || 'event'
  const todayWIB = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  if (which === 'event') return NextResponse.json({ which, todayWIB, result: await sendEventTeamDigests(todayWIB) })
  if (which === 'creative') return NextResponse.json({ which, todayWIB, result: await sendCreativeMorningDigest(todayWIB) })
  if (which === 'finance' || which === 'ph') return NextResponse.json({ which, todayWIB, result: await sendDivisionDigest(which, todayWIB) })
  return NextResponse.json({ error: 'which harus event, creative, finance, atau ph' }, { status: 400 })
}
