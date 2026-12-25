export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runCustomReminders } from '@/lib/waConfig'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { EVENING_SLOT } from '@/lib/waPersonalDefs'

// Cron 21.00 WIB (14:00 UTC), Senin s/d Jumat, setelah batas laporan sore: laporan malam ke grup WA
// (selalu 21.00), laporan malam tim, dan rekap "belum laporan sore" untuk atasan. Atasan yang menerima
// laporan malam mendapat rekap di bagian atasnya (satu pesan); atasan lain (mis. Owner) terpisah.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('21.00', req) // pengingat sendiri dari halaman Notifikasi WA
  const result = await runPersonal(['eveningReport', 'recapEvening'], EVENING_SLOT, { groupSummary: true })
  return NextResponse.json(result, { status: hasError(result) ? 500 : 200 })
}
