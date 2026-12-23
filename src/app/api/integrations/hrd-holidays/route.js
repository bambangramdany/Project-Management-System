export const dynamic = 'force-dynamic'
import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { replaceHrdCalendar } from '@/lib/hrdCalendar'

/**
 * Penerima kalender libur dari aplikasi HRD (lihat lib/hrdCalendar.js).
 * Header `x-hrd-secret` harus sama dengan env HRD_SYNC_SECRET.
 *
 * POST { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', holidays: [{ date, name, type }] }
 * `holidays` = SEMUA libur aktif di rentang tersebut, jadi aman dikirim berulang.
 */
const MAX_ROWS = 500

const isYmd = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
const digest = s => crypto.createHash('sha256').update(s).digest()

function invalid(body) {
  const { from, to, holidays } = body || {}
  if (!isYmd(from) || !isYmd(to) || from > to) return 'from dan to wajib YYYY-MM-DD, from <= to'
  // Kiriman kosong ditolak: hampir pasti salah kirim, dan akan menghapus seluruh kalender
  if (!Array.isArray(holidays) || !holidays.length || holidays.length > MAX_ROWS) return 'holidays wajib berisi data'
  for (const h of holidays) {
    if (!isYmd(h?.date) || h.date < from || h.date > to) return 'date wajib YYYY-MM-DD di dalam rentang'
    if (typeof h.name !== 'string' || !h.name.trim()) return 'Setiap libur wajib punya name'
    if (typeof h.type !== 'string' || !h.type) return 'Setiap libur wajib punya type'
  }
  return null
}

export async function POST(req) {
  const secret = process.env.HRD_SYNC_SECRET || ''
  if (secret.length < 16) return NextResponse.json({ error: 'HRD_SYNC_SECRET belum diisi' }, { status: 503 })
  if (!crypto.timingSafeEqual(digest(req.headers.get('x-hrd-secret') || ''), digest(secret))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Body bukan JSON' }, { status: 400 }) }
  const error = invalid(body)
  if (error) return NextResponse.json({ error }, { status: 400 })
  try {
    return NextResponse.json({ ok: true, ...(await replaceHrdCalendar(body)) })
  } catch (e) {
    console.error('[hrd-holidays]', e)
    return NextResponse.json({ error: 'Gagal menyimpan' }, { status: 500 })
  }
}
