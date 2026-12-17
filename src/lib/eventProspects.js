import { prisma } from '@/lib/prisma'

const YMD = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const DIVS = ['EVENT', 'PH', 'CREATIVE']
const COMPANIES = ['WATERMARK', 'AKB']

export const PROSPECT_SELECT = {
  id: true, clientId: true, name: true, division: true, company: true, startDate: true, endDate: true,
  monthKey: true, notes: true, status: true, projectId: true, createdById: true, createdAt: true,
}

/**
 * Validasi isian potensi. Waktu: { dateMode: 'date', startDate, endDate? } atau { dateMode: 'month', monthKey }.
 * Return { data } atau { error }.
 */
export async function parseProspectInput(body, { partial = false } = {}) {
  const data = {}
  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').replace(/\s+/g, ' ').trim()
    if (!name) return { error: 'Nama acara wajib diisi' }
    if (name.length > 200) return { error: 'Nama acara terlalu panjang' }
    data.name = name
  }
  if (!partial || body.clientId !== undefined) {
    if (!body.clientId) return { error: 'Pilih klien dari daftar' }
    const c = await prisma.client.findUnique({ where: { id: String(body.clientId) }, select: { id: true } })
    if (!c) return { error: 'Klien tidak ditemukan — pilih dari daftar' }
    data.clientId = c.id
  }
  if (!partial || body.division !== undefined) {
    if (!DIVS.includes(body.division)) return { error: 'Divisi tidak valid' }
    data.division = body.division
  }
  if (!partial || body.company !== undefined) {
    const co = body.company || 'WATERMARK'
    if (!COMPANIES.includes(co)) return { error: 'Perusahaan tidak valid' }
    data.company = co
  }
  if (!partial || body.dateMode !== undefined) {
    if (body.dateMode === 'month') {
      if (!MONTH.test(body.monthKey || '')) return { error: 'Pilih perkiraan bulan' }
      Object.assign(data, { monthKey: body.monthKey, startDate: null, endDate: null })
    } else if (body.dateMode === 'date') {
      const s = body.startDate, e = body.endDate || body.startDate
      if (!YMD.test(s || '') || !YMD.test(e || '')) return { error: 'Isi perkiraan tanggal' }
      if (e < s) return { error: 'Tanggal selesai sebelum tanggal mulai' }
      // Disimpan seperti tanggal project (YYYY-MM-DD → 00:00 UTC)
      Object.assign(data, { monthKey: null, startDate: new Date(s), endDate: new Date(e) })
    } else return { error: 'Pilih jenis perkiraan waktu' }
  }
  if (!partial || body.notes !== undefined) data.notes = String(body.notes || '').trim().slice(0, 1000) || null
  return { data }
}

/** Potensi sudah lewat waktunya tapi belum dijadikan project / dibatalkan. todayYmd dalam WIB. */
export function isProspectStale(p, todayYmd) {
  if (p.status !== 'OPEN') return false
  if (p.monthKey) return p.monthKey < todayYmd.slice(0, 7)
  const end = p.endDate || p.startDate
  return !!end && new Date(end).toISOString().slice(0, 10) < todayYmd
}
