// 09.00 WIB = 02:00 UTC
export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { startWaPacing } from '@/lib/notify'
import { runKpiReminder } from '@/lib/kpiReminder'

// Cron tanggal 10–18: hanya mengirim di tanggal pengingat (18, atau hari kerja sebelumnya).
// ?dry=1 menampilkan penerima dan teksnya untuk bulan ini tanpa mengirim.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const dryRun = new URL(req.url).searchParams.get('dry') === '1'
  const stopPacing = startWaPacing({ budgetMs: 35000 }) // WA satu per satu, tidak serentak
  try {
    return NextResponse.json(await runKpiReminder({ dryRun }))
  } catch (e) {
    console.error('[cron/kpi-reminders]', e)
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 })
  } finally { stopPacing() }
}
