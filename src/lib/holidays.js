// Hari libur untuk Morning Briefing, check-in, pengingat, dan skor.
// Sumber utama: menu Hari Libur di aplikasi HRD (dikirim ke sini, lihat lib/hrdCalendar.js).
// Semua tanggal aktif di sana dihitung libur, termasuk cuti bersama dan libur perusahaan.
// Daftar di bawah (SKB 3 Menteri) hanya cadangan: untuk tanggal sebelum HRD_CALENDAR_SINCE,
// dan untuk tahun yang belum dikirim HRD.

// Hari libur nasional (tanggal merah)
const LIBUR_NASIONAL = {
  // 2026
  '2026-01-01': 'Tahun Baru 2026 Masehi',
  '2026-01-16': 'Isra Mikraj Nabi Muhammad SAW',
  '2026-02-17': 'Tahun Baru Imlek 2577 Kongzili',
  '2026-03-19': 'Hari Suci Nyepi',
  '2026-03-21': 'Idulfitri 1447 H',
  '2026-03-22': 'Idulfitri 1447 H',
  '2026-04-03': 'Wafat Yesus Kristus',
  '2026-04-05': 'Paskah',
  '2026-05-01': 'Hari Buruh Internasional',
  '2026-05-14': 'Kenaikan Yesus Kristus',
  '2026-05-27': 'Iduladha 1447 H',
  '2026-05-31': 'Hari Raya Waisak',
  '2026-06-01': 'Hari Lahir Pancasila',
  '2026-06-16': 'Tahun Baru Islam 1448 H',
  '2026-08-17': 'Hari Kemerdekaan RI',
  '2026-08-25': 'Maulid Nabi Muhammad SAW',
  '2026-12-25': 'Hari Natal',
  // 2027
  '2027-01-01': 'Tahun Baru 2027 Masehi',
  '2027-01-05': 'Isra Mikraj Nabi Muhammad SAW',
  '2027-02-06': 'Tahun Baru Imlek 2578 Kongzili',
  '2027-03-08': 'Hari Suci Nyepi',
  '2027-03-10': 'Idulfitri 1448 H',
  '2027-03-11': 'Idulfitri 1448 H',
  '2027-03-26': 'Wafat Yesus Kristus',
  '2027-03-28': 'Paskah',
  '2027-05-01': 'Hari Buruh Internasional',
  '2027-05-06': 'Kenaikan Yesus Kristus',
  '2027-05-17': 'Iduladha 1448 H',
  '2027-05-20': 'Hari Raya Waisak',
  '2027-06-01': 'Hari Lahir Pancasila',
  '2027-06-06': 'Tahun Baru Islam 1449 H',
  '2027-08-15': 'Maulid Nabi Muhammad SAW',
  '2027-08-17': 'Hari Kemerdekaan RI',
  '2027-12-25': 'Hari Natal',
  '2027-12-26': 'Isra Mikraj Nabi Muhammad SAW',
}

// Cuti bersama
const CUTI_BERSAMA = {
  // 2026
  '2026-02-16': 'Cuti bersama Imlek',
  '2026-03-18': 'Cuti bersama Nyepi',
  '2026-03-20': 'Cuti bersama Idulfitri',
  '2026-03-23': 'Cuti bersama Idulfitri',
  '2026-03-24': 'Cuti bersama Idulfitri',
  '2026-05-15': 'Cuti bersama Kenaikan Yesus Kristus',
  '2026-05-28': 'Cuti bersama Iduladha',
  '2026-12-24': 'Cuti bersama Natal',
  // 2027
  '2027-02-05': 'Cuti bersama Imlek',
  '2027-03-09': 'Cuti bersama Idulfitri',
  '2027-03-12': 'Cuti bersama Idulfitri',
  '2027-03-15': 'Cuti bersama Idulfitri',
  '2027-03-25': 'Cuti bersama Wafat Yesus Kristus',
  '2027-05-18': 'Cuti bersama Iduladha',
  '2027-05-19': 'Cuti bersama Waisak',
  '2027-12-24': 'Cuti bersama Natal',
}

// Kantor tetap masuk saat cuti bersama (keputusan Owner, 19 Des 2026). Ubah ke true bila cuti bersama ikut libur.
export const CUTI_BERSAMA_LIBUR = false

// Tanggal sebelum ini tetap memakai daftar bawaan, supaya skor yang sudah lewat tidak berubah.
export const HRD_CALENDAR_SINCE = '2026-12-24'

let hrdNames = new Map()
let hrdYears = new Set()

/** Pasang kalender HRD. `rows` = [{ date: 'YYYY-MM-DD', name, type }]; kosong = pakai daftar bawaan. */
export function setHrdCalendar(rows = []) {
  hrdNames = new Map(rows.map(r => [r.date, r.name]))
  // Tahun dianggap terisi hanya bila sudah ada libur nasionalnya, bukan sekadar satu libur perusahaan
  hrdYears = new Set(rows.filter(r => r.type === 'national').map(r => r.date.slice(0, 4)))
}

/** Nama hari libur untuk tanggal YYYY-MM-DD, atau null bila hari itu bukan hari libur. */
export function holidayName(ymd) {
  if (!ymd) return null
  if (ymd >= HRD_CALENDAR_SINCE && hrdYears.has(ymd.slice(0, 4))) return hrdNames.get(ymd) || null
  return LIBUR_NASIONAL[ymd] || (CUTI_BERSAMA_LIBUR ? CUTI_BERSAMA[ymd] : null) || null
}

// ── Tampilan kalender ──
// Beda dengan holidayName: tanggal yang sudah lewat pun mengikuti HRD, karena ini hanya tampilan.

/** Nama libur untuk ditulis di kalender, atau null. */
export function calendarHoliday(ymd) {
  if (!ymd) return null
  if (hrdYears.has(ymd.slice(0, 4))) return hrdNames.get(ymd) || null
  return LIBUR_NASIONAL[ymd] || CUTI_BERSAMA[ymd] || null
}

/** true bila tanggal ditulis merah: Sabtu, Minggu, atau hari libur. */
export function isRedDate(ymd) {
  const dow = new Date(ymd + 'T00:00:00Z').getUTCDay()
  return dow === 0 || dow === 6 || !!calendarHoliday(ymd)
}

/** true bila YYYY-MM-DD adalah hari kerja: Senin–Jumat dan bukan hari libur. */
export function isWorkDay(ymd) {
  if (!ymd) return false
  const dow = new Date(ymd + 'T00:00:00Z').getUTCDay()
  if (dow === 0 || dow === 6) return false
  return !holidayName(ymd)
}

/** Tanggal hari ini dalam WIB (YYYY-MM-DD). */
export function todayWIBStr(now = Date.now()) {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}
