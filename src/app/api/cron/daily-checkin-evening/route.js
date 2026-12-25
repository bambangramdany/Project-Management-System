export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runCustomReminders } from '@/lib/waConfig'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { PERSONAL_MESSAGES } from '@/lib/waPersonalDefs'

// Cron 20.00 WIB (13:00 UTC), Senin s/d Jumat: pengingat 1 jam sebelum batas laporan sore, hanya ke
// staf yang belum lapor. Jamnya bisa diubah di halaman Notifikasi WA (lalu dikirim /api/cron/wa-slot).
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('20.00', req) // pengingat sendiri dari halaman Notifikasi WA
  const result = await runPersonal(['eveningReminder'], PERSONAL_MESSAGES.eveningReminder.slot)
  return NextResponse.json(result, { status: hasError(result) ? 500 : 200 })
}
