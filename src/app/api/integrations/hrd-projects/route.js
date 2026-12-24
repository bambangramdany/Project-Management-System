export const dynamic = 'force-dynamic'
import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { replaceHrdProjects, pmProjectsForHrd } from '@/lib/hrdProjects'

/**
 * Penerima data project & budget dari aplikasi HRD (lihat lib/hrdProjects.js).
 * Header `x-hrd-secret` harus sama dengan env HRD_SYNC_SECRET.
 *
 * POST { fromYear, projects: [...], opex: [{ month: 'YYYY-MM', used, paid, approved }], costs: [{ projectId, month, amount }] }
 * Balasannya memuat pmProjects: project tahap brief di PM, untuk dibuatkan nomor quotation di HRD.
 * Isinya SEMUA data sejak fromYear, jadi aman dikirim berulang. Daftar kosong sah
 * (awal tahun belum ada project) dan mengosongkan cermin.
 */
const MAX_PROJECTS = 5000

const isText = s => typeof s === 'string' && !!s.trim()
const isAmount = n => typeof n === 'number' && Number.isFinite(n)
const isOptionalAmount = n => n === null || n === undefined || isAmount(n)
const digest = s => crypto.createHash('sha256').update(s).digest()

function invalid(body) {
  const { projects, opex } = body || {}
  if (body?.costs !== undefined && !Array.isArray(body.costs)) return 'costs wajib berupa daftar'
  if (!Array.isArray(projects) || projects.length > MAX_PROJECTS) return 'projects wajib berupa daftar'
  if (!Array.isArray(opex) || opex.length > MAX_PROJECTS) return 'opex wajib berupa daftar'
  const ids = new Set()
  for (const p of projects) {
    if (![p?.id, p?.quotationNumber, p?.clientName, p?.projectName].every(v => typeof v === 'string') || !isText(p.id) || !isText(p.quotationNumber)) {
      return 'Setiap project wajib punya id, quotationNumber, clientName, projectName'
    }
    if (ids.has(p.id)) return 'id project kembar'
    ids.add(p.id)
    if (![p.used, p.approved, p.paid].every(isAmount)) return 'used, approved, paid wajib angka'
    if (![p.offerValue, p.hppValue].every(isOptionalAmount)) return 'offerValue, hppValue wajib angka atau null'
  }
  const months = new Set()
  for (const o of opex) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(o?.month || '') || months.has(o.month)) return 'month wajib YYYY-MM dan unik'
    months.add(o.month)
    if (![o.used, o.paid].every(isAmount)) return 'opex used, paid wajib angka'
  }
  const costKeys = new Set()
  for (const c of body.costs ?? []) {
    const key = `${c?.projectId}|${c?.month}`
    if (!isText(c?.projectId) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.month || '') || !isAmount(c.amount) || costKeys.has(key)) {
      return 'costs wajib { projectId, month, amount } yang unik'
    }
    costKeys.add(key)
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
    const saved = await replaceHrdProjects(body)
    return NextResponse.json({ ok: true, ...saved, pmProjects: await pmProjectsForHrd() })
  } catch (e) {
    console.error('[hrd-projects]', e)
    return NextResponse.json({ error: 'Gagal menyimpan' }, { status: 500 })
  }
}
