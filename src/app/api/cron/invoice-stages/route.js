export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { MORNING_SLOT } from '@/lib/waPersonalDefs'

/**
 * To-do tahapan invoicing untuk Finance Staff + notifikasi H+1 project selesai saja
 * (lib/invoiceStages.js). Sehari-hari lewat /api/cron/morning.
 */
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const result = await runPersonal(['projectDone'], MORNING_SLOT)
  return NextResponse.json(result, { status: hasError(result) ? 500 : 200 })
}
