// 09.00 WIB = 02:00 UTC
export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { runCustomReminders, getPersonalConfigs } from '@/lib/waConfig'
import { runKpiGroupReminder, kpiReminderDryRun } from '@/lib/kpiReminder'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { PERSONAL_MESSAGES } from '@/lib/waPersonalDefs'

// Cron Senin–Jumat: pengingat penilaian hanya dikirim di tanggalnya (lihat kpiReminderDate, selalu hari kerja).
// ?dry=1 menampilkan penerima dan teksnya untuk bulan ini tanpa mengirim.
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await runCustomReminders('09.00', req) // pengingat sendiri dari halaman Notifikasi WA
  try {
    if (new URL(req.url).searchParams.get('dry') === '1') {
      return NextResponse.json(await kpiReminderDryRun({ personal: (await getPersonalConfigs()).kpi }))
    }
    // Pesan ke grup selalu 09.00; WA pribadi mengikuti jam di halaman Notifikasi WA
    const group = await runKpiGroupReminder()
    const personal = await runPersonal(['kpi'], PERSONAL_MESSAGES.kpi.slot, { budgetMs: 35000 })
    return NextResponse.json({ group, personal }, { status: hasError(personal) ? 500 : 200 })
  } catch (e) {
    console.error('[cron/kpi-reminders]', e)
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 })
  }
}
