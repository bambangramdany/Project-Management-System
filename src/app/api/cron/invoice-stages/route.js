export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { syncInvoiceStages } from '@/lib/invoiceStages'

/**
 * Cron (lewat /api/cron/morning, 08:11 WIB Senin–Jumat): to-do tahapan invoicing untuk Finance
 * Staff (Bima) + notifikasi H+1 project selesai ke PIC, Direktur divisi & Direktur Finance.
 * Menggantikan /api/cron/invoice-queue-tasks (to-do invoice lama dari quotation WON).
 */
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const nowWIB = new Date(Date.now() + 7 * 3600000)
  if ([0, 6].includes(nowWIB.getUTCDay())) return NextResponse.json({ skipped: true, reason: 'weekend' })
  return NextResponse.json(await syncInvoiceStages({ notify: true }))
}
