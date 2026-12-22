export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { fillEmptyProjectDates } from '@/lib/projectDates'
import { GET as dailyCheckinMorning } from '../daily-checkin-morning/route'
import { GET as invoiceStages } from '../invoice-stages/route'
import { GET as financeReminder } from '../finance-reminder/route'

/**
 * Cron gabungan pagi: 08:11 WIB (01:11 UTC), Senin–Jumat — setelah batas check-in 08:10.
 * Paket Vercel Hobby membatasi jumlah cron, jadi tugas pagi yang jadwalnya sama
 * dijalankan dari satu cron ini secara paralel (dalam satu proses). Setiap route
 * tetap bisa dipanggil sendiri-sendiri dan memeriksa CRON_SECRET-nya masing-masing.
 */
const JOBS = {
  dailyCheckinMorning,
  invoiceStages, // tahapan invoicing Bima + notifikasi H+1 (menggantikan invoice-queue-tasks)
  financeReminder,
  projectDates: async () => NextResponse.json({ filled: await fillEmptyProjectDates(prisma) }),
}

export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const entries = await Promise.all(Object.entries(JOBS).map(async ([name, run]) => {
    try {
      const res = await run(req)
      let body = null
      try { body = await res.json() } catch { /* bukan JSON */ }
      return [name, { status: res.status, body }]
    } catch (e) {
      console.error(`[cron/morning] ${name}`, e)
      return [name, { status: 500, error: String(e?.message || e) }]
    }
  }))
  // 500 bila ada tugas yang gagal, agar terlihat di log Cron Vercel
  const failed = entries.some(([, r]) => r.status >= 500)
  return NextResponse.json(Object.fromEntries(entries), { status: failed ? 500 : 200 })
}
