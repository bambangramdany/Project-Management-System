export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { MORNING_SLOT } from '@/lib/waPersonalDefs'

// Ringkasan pagi tim + rekap "belum check-in" untuk atasan saja. Sehari-hari lewat /api/cron/morning.
// Atasan yang menerima ringkasan tim mendapat rekap di bagian atasnya; atasan lain (Owner) terpisah.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const result = await runPersonal(['digest', 'recapMorning'], MORNING_SLOT)
  return NextResponse.json(result, { status: hasError(result) ? 500 : 200 })
}
