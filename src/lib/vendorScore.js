/**
 * Skor pengisi data vendor (papan peringkat di halaman /vendors).
 * Dihitung langsung dari data Vendor dan VendorRating, tidak disimpan di database,
 * jadi melengkapi data vendor ikut menaikkan skor penginputnya.
 */

// Role yang bertugas mengisi database vendor: ikut papan skor dan dihitung ke KPI vendor_database
export const VENDOR_KPI_ROLES = ['PROJECT_OFFICER', 'PRODUCTION']
export const VENDOR_MONTHLY_TARGET = 4 // vendor baru per orang per bulan

export const VENDOR_POINT_BASE = 5      // vendor baru
export const VENDOR_POINT_COMPLETE = 3  // tiap kelengkapan di bawah
export const VENDOR_POINT_RATING = 5    // vendor yang dinilai, satu kali per vendor

const filled = v => v != null && String(v).trim() !== ''

export const VENDOR_COMPLETENESS = [
  { key: 'tier',    label: 'sub-kategori dan tier', ok: v => filled(v.subCategory) && filled(v.qualityTier) },
  { key: 'city',    label: 'kota',                  ok: v => filled(v.city) },
  { key: 'contact', label: 'PIC dan nomor HP',      ok: v => filled(v.picContact) && filled(v.phone) },
  { key: 'price',   label: 'harga',                 ok: v => v.priceMin > 0 || v.priceMax > 0 || filled(v.priceNote) },
  { key: 'files',   label: 'lampiran',              ok: v => Array.isArray(v.photos) && v.photos.length > 0 },
]

export const VENDOR_POINT_MAX = VENDOR_POINT_BASE + VENDOR_COMPLETENESS.length * VENDOR_POINT_COMPLETE

const norm = s => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

// Nama dan kota yang sama dianggap vendor yang sama: hanya input pertama yang mendapat poin.
function withoutDuplicates(vendors) {
  const seen = new Set()
  return [...vendors]
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .filter(v => {
      const key = `${norm(v.name)}|${norm(v.city)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/**
 * @param {{ users: {id, name, role}[], vendors: object[], ratings: {vendorId, createdById, createdAt}[], since?: Date|null }} q
 *   vendors harus berisi semua vendor (bukan hanya sejak `since`) supaya duplikat dikenali.
 * @returns semua `users` terurut dari skor tertinggi. Skor seri mendapat peringkat yang sama, skor 0 rank null.
 *   topScore = skor tertinggi, topCount = vendor terbanyak. Hanya ditandai kalau pemegangnya satu orang.
 */
export function rankVendorContributors({ users, vendors, ratings, since = null }) {
  const inPeriod = d => !since || new Date(d) >= since
  const rows = new Map(users.map(u => [u.id, { userId: u.id, name: u.name, role: u.role, vendorCount: 0, checks: 0, rated: new Set() }]))

  for (const v of withoutDuplicates(vendors)) {
    const row = rows.get(v.enteredById)
    if (!row || !inPeriod(v.createdAt)) continue
    row.vendorCount++
    row.checks += VENDOR_COMPLETENESS.filter(c => c.ok(v)).length
  }
  for (const r of ratings) {
    if (inPeriod(r.createdAt)) rows.get(r.createdById)?.rated.add(r.vendorId)
  }

  const list = [...rows.values()]
    .map(({ checks, rated, ...r }) => ({
      ...r,
      ratedCount: rated.size,
      completeness: r.vendorCount ? Math.round((checks / (r.vendorCount * VENDOR_COMPLETENESS.length)) * 100) : null,
      score: r.vendorCount * VENDOR_POINT_BASE + checks * VENDOR_POINT_COMPLETE + rated.size * VENDOR_POINT_RATING,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'id'))

  const maxCount = Math.max(0, ...list.map(r => r.vendorCount))
  const soleTop = list.filter(r => r.score === list[0].score).length === 1
  const soleCount = list.filter(r => r.vendorCount === maxCount).length === 1
  return list.map(r => {
    const rank = r.score > 0 ? list.findIndex(x => x.score === r.score) + 1 : null
    return { ...r, rank, topScore: soleTop && rank === 1, topCount: soleCount && maxCount > 0 && r.vendorCount === maxCount }
  })
}

/** Tanggal 1 bulan berjalan pukul 00.00 WIB. */
export function startOfMonthWIB(now = Date.now()) {
  const ym = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 7)
  return new Date(`${ym}-01T00:00:00+07:00`)
}
