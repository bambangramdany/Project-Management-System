export const dynamic = 'force-dynamic'
import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { replaceAbsences } from '@/lib/absence'

/**
 * Penerima data cuti / ganti hari dari aplikasi HRD (lihat lib/absence.js).
 * Header `x-hrd-secret` harus sama dengan env HRD_SYNC_SECRET.
 *
 * POST { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', employees: [{ email, dates: ['YYYY-MM-DD'] }] }
 * `dates` = SEMUA tanggal yang disetujui milik orang itu di rentang tersebut (boleh kosong), jadi
 * kiriman yang sama aman diulang.
 */
const MAX_EMPLOYEES = 1000
const MAX_RANGE_DAYS = 800

const isYmd = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
const digest = s => crypto.createHash('sha256').update(s).digest()

function invalid(body) {
  const { from, to, employees } = body || {}
  if (!isYmd(from) || !isYmd(to) || from > to) return 'from dan to wajib YYYY-MM-DD, from <= to'
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_RANGE_DAYS) return 'Rentang tanggal terlalu panjang'
  if (!Array.isArray(employees) || !employees.length || employees.length > MAX_EMPLOYEES) return 'employees wajib berisi data'
  for (const e of employees) {
    if (typeof e?.email !== 'string' || !e.email.includes('@')) return 'Setiap karyawan wajib punya email'
    if (!Array.isArray(e.dates) || !e.dates.every(d => isYmd(d) && d >= from && d <= to)) return 'dates wajib YYYY-MM-DD di dalam rentang'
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
    return NextResponse.json({ ok: true, ...(await replaceAbsences(body)) })
  } catch (e) {
    console.error('[hrd-absence]', e)
    return NextResponse.json({ error: 'Gagal menyimpan' }, { status: 500 })
  }
}
