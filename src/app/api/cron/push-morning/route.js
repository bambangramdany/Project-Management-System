// 08.00 WIB = 01:00 UTC
export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { runCustomReminders } from '@/lib/waConfig'
import { runDailyPush } from '@/lib/push'

// Cron: push notifikasi pengingat harian (lihat DAILY_PUSH di lib/push.js), Senin–Jumat.
// Tanggal merah dilewati; cuti bersama tetap dikirim. ?dry=1 hanya menghitung penerima.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('08.00', req) // pengingat sendiri dari halaman Notifikasi WA
  try {
    const dryRun = new URL(req.url).searchParams.get('dry') === '1'
    return NextResponse.json(await runDailyPush('morning', { dryRun }))
  } catch (e) {
    console.error('[cron/push-morning]', e)
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 })
  }
}
