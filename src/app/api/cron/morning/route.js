export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { fillEmptyProjectDates } from '@/lib/projectDates'
import { runPersonal, hasError } from '@/lib/waPersonal'
import { MORNING_SLOT } from '@/lib/waPersonalDefs'

/**
 * Cron gabungan pagi: 08:11 WIB (01:11 UTC), Senin–Jumat — setelah batas check-in 08:10.
 * Ringkasan pagi, rekap belum check-in, tahapan invoicing, dan pengingat data Finance, kecuali yang
 * jamnya dipindah di halaman Notifikasi WA (dikirim /api/cron/wa-slot).
 */
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const [result, projectDates] = await Promise.all([
    runPersonal(['digest', 'recapMorning', 'projectDone', 'finance'], MORNING_SLOT),
    fillEmptyProjectDates(prisma).then(filled => ({ filled })).catch(e => {
      console.error('[cron/morning] projectDates', e)
      return { error: String(e?.message || e) }
    }),
  ])
  // 500 bila ada tugas yang gagal, agar terlihat di log Cron Vercel
  const out = { ...result, projectDates }
  return NextResponse.json(out, { status: hasError(out) ? 500 : 200 })
}
