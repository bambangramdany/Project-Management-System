export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { sendInOrder } from '@/lib/teamDigest'
import { buildDigest } from '@/lib/waPersonal'
import { getPersonalConfigs } from '@/lib/waConfig'

/**
 * Kirim ringkasan tim sekarang (untuk uji coba / kirim ulang), TANPA menjalankan
 * rekap check-in pagi. Penerima dan isi mengikuti halaman Notifikasi WA. Dilindungi CRON_SECRET.
 *   POST ?which=event     → David, Wulan & Irham (dipecah per tim) + Putra & Doddi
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
  if (!['event', 'creative', 'finance', 'ph'].includes(which)) {
    return NextResponse.json({ error: 'which harus event, creative, finance, atau ph' }, { status: 400 })
  }
  const messages = await buildDigest(todayWIB, (await getPersonalConfigs()).digest, null, [which])
  await sendInOrder(messages)
  return NextResponse.json({ which, todayWIB, messages: messages.length })
}
