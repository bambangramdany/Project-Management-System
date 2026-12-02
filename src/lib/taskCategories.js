/**
 * Kategori Tugas — daftar resmi yang disepakati (Des 2026).
 *
 * Dua tingkat: `group` (kolom 1) → `detail` (kolom 2). Setiap kolom 2 punya
 * pilihan "Lainnya" yang wajib disertai teks (`categoryOther`); isian itu tetap
 * tercatat di bawah group-nya sehingga analisis per kelompok tidak hilang.
 *
 * Mengubah daftar: tambahkan item di sini. Item yang sudah dipakai jangan
 * diganti namanya tanpa migrasi data (data lama menyimpan teksnya).
 */

export const OTHER = 'Lainnya'

const VENDOR = [
  'LED / Multimedia', 'Lighting', 'Sound system', 'Stage & dekorasi', 'Rigging', 'Genset',
  'Vendor games / entertainment', 'Rental furniture / tenda / AC', 'Livestreaming / sistem registrasi',
]

export const TAXONOMIES = {
  MANAJEMEN: {
    label: 'Manajemen Project',
    groupLabel: 'Jenis pekerjaan', detailLabel: 'Detail',
    groups: {
      'Manajemen project': [
        'Brief klien', 'Proposal & RAB', 'Pitching', 'Koordinasi klien',
        'Koordinasi tim internal', 'Evaluasi & laporan akhir',
      ],
    },
    quick: [['Manajemen project', 'Proposal & RAB'], ['Manajemen project', 'Koordinasi klien'], ['Manajemen project', 'Pitching']],
  },
  CREATIVE: {
    label: 'Creative',
    groupLabel: 'Jenis desain', detailLabel: 'Detail',
    groups: {
      'Desain 2D': ['Key Visual', 'Collateral (backdrop, banner, ID card, signage)', 'Adaptasi / resize desain', 'Deck presentasi / pitching', 'Konten media sosial'],
      'Desain 3D': ['Panggung', 'Layout Ballroom', 'Layout Foyer', 'Booth', 'Gate / Entrance / Photobooth', 'Gambar kerja / file produksi'],
      'Multimedia': ['Motion graphic / video opening', 'Konten visual LED panggung'],
    },
    quick: [['Desain 3D', 'Panggung'], ['Desain 2D', 'Key Visual'], ['Desain 2D', 'Adaptasi / resize desain']],
  },
  EVENT_PRODUKSI: {
    label: 'Event · Produksi',
    groupLabel: 'Tahap', detailLabel: 'Vendor',
    groups: {
      'Follow up harga': VENDOR,
      'Konfirmasi & booking (PO/DP)': VENDOR,
      'Technical meeting / survey venue': VENDOR,
      'Monitoring loading, gladi & hari-H': VENDOR,
    },
    quick: [['Follow up harga', 'LED / Multimedia'], ['Follow up harga', 'Sound system'], ['Konfirmasi & booking (PO/DP)', 'Lighting']],
  },
  EVENT_PO: {
    label: 'Event · Project Officer',
    groupLabel: 'Jenis pekerjaan', detailLabel: 'Detail',
    groups: {
      'Follow up': ['Talent (MC, band, KOL)', 'Meals / catering', 'Merchandise / souvenir', 'Perizinan', 'Venue', 'Akomodasi & tiket', 'Transportasi', 'Printing / banner', 'Usher / SPG / security'],
      'Persiapan acara': ['Registrasi peserta & undangan (RSVP)', 'Penyusunan rundown'],
      'Pasca-event': ['Laporan & dokumentasi'],
    },
    quick: [['Follow up', 'Talent (MC, band, KOL)'], ['Follow up', 'Venue'], ['Follow up', 'Meals / catering']],
  },
  PH: {
    label: 'Production House',
    groupLabel: 'Tahap produksi', detailLabel: 'Detail',
    groups: {
      'Pra-produksi': ['Konsep & treatment', 'Script & storyboard', 'Survey lokasi & perizinan', 'Casting & booking talent', 'Booking crew & equipment', 'Shooting schedule & shot list', 'RAB / budget produksi'],
      'Produksi': ['Shooting / produksi', 'Dokumentasi & liputan event'],
      'Pasca-produksi': ['Offline editing (rough cut)', 'Online editing & color grading', 'Audio: musik, VO, mixing', 'Motion graphic & animasi', 'Cutdown / adaptasi format', 'Mastering & delivery file'],
    },
    quick: [['Pasca-produksi', 'Offline editing (rough cut)'], ['Produksi', 'Shooting / produksi'], ['Pra-produksi', 'Script & storyboard']],
  },
}

// Alasan tertunda untuk tugas invoice (Finance), dipilih saat status Terlambat/Hold/Bermasalah.
export const INVOICE_DELAY_REASONS = [
  'Menunggu BAST / berita acara dari PM',
  'Menunggu PO / nomor vendor dari klien',
  'Menunggu add cost final',
  'Revisi nilai / item dari klien',
  'Menunggu approval internal',
  'Kendala portal / registrasi vendor klien',
  'Klien belum bayar walau jatuh tempo',
  'Lainnya',
]

export const INVOICE_TASK_MARKER = '[inv-queue:'
export function isInvoiceTask(item) {
  return !!item?.description && item.description.includes(INVOICE_TASK_MARKER)
}

const MANAGER_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']

/**
 * Daftar kategori default untuk seseorang (berdasarkan divisi & jabatan).
 * `null` = tidak wajib kategori (Finance & HRGA, atau user tak dikenal).
 */
export function taxonomyKeyFor(user) {
  if (!user) return null
  if (user.divisi === 'FINANCE_HRGA') return null
  if (MANAGER_ROLES.includes(user.role)) return 'MANAJEMEN'
  if (user.divisi === 'CREATIVE') return 'CREATIVE'
  if (user.divisi === 'PH') return 'PH'
  if (user.divisi === 'EVENT') return user.role === 'PRODUCTION' ? 'EVENT_PRODUKSI' : 'EVENT_PO'
  return null
}

export function requiresCategory(user) {
  return taxonomyKeyFor(user) !== null
}

/** Frekuensi tugas personal yang wajib/bisa diberi kategori: sekali jalan & harian. */
export function timingTakesCategory(timing) {
  return !timing || timing === 'daily'
}

/** Apakah tugas personal ini memakai kategori? (bukan tugas invoice otomatis, bukan rutin mingguan dst.) */
export function personalTakesCategory(item) {
  return !isInvoiceTask(item) && timingTakesCategory(item?.timing)
}

/** Apakah kombinasi group/detail ada di salah satu daftar resmi? */
export function isValidCategory(group, detail, other) {
  if (!group || !detail) return false
  const inGroup = Object.values(TAXONOMIES).some(t => Array.isArray(t.groups[group]) &&
    (t.groups[group].includes(detail) || detail === OTHER))
  if (!inGroup) return false
  if (detail === OTHER) return !!(other && other.trim())
  return true
}

/** Normalisasi input kategori dari request → field Prisma, atau error string. */
export function parseCategoryInput(body) {
  const group = (body.categoryGroup || '').trim()
  const detail = (body.categoryDetail || '').trim()
  const other = (body.categoryOther || '').trim()
  if (!group && !detail) return { data: null }
  if (!isValidCategory(group, detail, other)) {
    return { error: detail === OTHER ? 'Tulis jenis pekerjaan untuk pilihan "Lainnya"' : 'Kategori tidak dikenal' }
  }
  return { data: { categoryGroup: group, categoryDetail: detail, categoryOther: detail === OTHER ? other.slice(0, 120) : null } }
}

/** Label tampilan, mis. "Desain 3D › Panggung" atau "Desain 3D › Lainnya: kostum maskot". */
export function categoryLabel(item) {
  if (!item?.categoryGroup) return null
  const d = item.categoryDetail === OTHER ? `Lainnya: ${item.categoryOther || '—'}` : item.categoryDetail
  return `${item.categoryGroup} › ${d}`
}
