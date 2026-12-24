// 13.00 WIB = 06:00 UTC
export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { runCustomReminders } from '@/lib/waConfig'
import { runMangkirReminder } from '@/lib/briefingMangkir'

// Cron: pengingat grup WA untuk yang statusnya masih Mangkir, hari kerja. ?dry=1 hanya menampilkan pesannya.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('13.00', req) // pengingat sendiri dari halaman Notifikasi WA
  try {
    const dryRun = new URL(req.url).searchParams.get('dry') === '1'
    return NextResponse.json(await runMangkirReminder({ dryRun }))
  } catch (e) {
    console.error('[cron/briefing-mangkir]', e)
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 })
  }
}
