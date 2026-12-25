export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { MORNING_SLOT } from '@/lib/waPersonalDefs'

// Pengingat data Finance saja. Sehari-hari lewat /api/cron/morning (lib/financeReminder.js).
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const result = await runPersonal(['finance'], MORNING_SLOT)
  return NextResponse.json(result, { status: hasError(result) ? 500 : 200 })
}
