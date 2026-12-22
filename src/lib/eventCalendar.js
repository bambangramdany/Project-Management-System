/**
 * Kalender Event — tata letak bulanan bergaya poster (dipakai halaman & unduhan gambar).
 * Hanya HARI ACARA: tanggal project (mulai–selesai) atau jadwal multi-lokasi (ProjectDate);
 * hari persiapan / pasca-acara tidak dihitung.
 */

export const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
export const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

// Warna mengikuti garis warna divisi di aplikasi (Tugas Saya → Update Tim)
// tint + ink = latar muda dan teks gelap di halaman kalender; fill = warna penuh di gambar unduhan dan penanda kecil
export const DIVISION_STYLE = {
  EVENT:    { label: 'Event (EO)',        fill: '#3b82f6', text: '#1d4ed8', tint: '#dbeafe', ink: '#1e3a8a' },
  PH:       { label: 'Production House', fill: '#f59e0b', text: '#b45309', tint: '#fde9b3', ink: '#713f12' },
  CREATIVE: { label: 'Creative',          fill: '#8b5cf6', text: '#6d28d9', tint: '#e4dcfd', ink: '#4c1d95' },
  OTHER:    { label: 'Lainnya',           fill: '#6b7280', text: '#374151', tint: '#e5e7eb', ink: '#1f2937' },
}
export const divStyle = d => DIVISION_STYLE[d] || DIVISION_STYLE.OTHER

const pad = n => String(n).padStart(2, '0')
export const ymdOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`
export function addDaysYmd(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}

/** Grid bulan (minggu mulai Minggu): [{ days: [{ ymd, day, inMonth }] }] — month 0-indexed. */
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1))
  const start = addDaysYmd(first.toISOString().slice(0, 10), -first.getUTCDay())
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const lastYmd = ymdOf(year, month, daysInMonth)
  const weeks = []
  let cur = start
  while (cur <= lastYmd) {
    const days = []
    for (let i = 0; i < 7; i++) {
      const [yy, mm, dd] = cur.split('-').map(Number)
      days.push({ ymd: cur, day: dd, inMonth: yy === year && mm === month + 1 })
      cur = addDaysYmd(cur, 1)
    }
    weeks.push({ days })
  }
  return { weeks, from: weeks[0].days[0].ymd, to: weeks.at(-1).days[6].ymd }
}

/**
 * Susun bar acara per minggu. Acara beberapa hari = satu bar memanjang; lewat pergantian minggu
 * → disambung di baris berikutnya (contL/contR). Lajur (lane) dibagi agar bar tidak bertumpuk.
 * events: [{ id, start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', ... }]
 */
export function layoutWeeks(grid, events) {
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.title?.localeCompare(b.title || '') || 0)
  return grid.weeks.map(w => {
    const wStart = w.days[0].ymd, wEnd = w.days[6].ymd
    const lanes = [] // lanes[i] = kolom terakhir terpakai
    const bars = []
    for (const ev of sorted) {
      if (ev.end < wStart || ev.start > wEnd) continue
      const s = ev.start < wStart ? wStart : ev.start
      const e = ev.end > wEnd ? wEnd : ev.end
      const startCol = w.days.findIndex(d => d.ymd === s)
      const endCol = w.days.findIndex(d => d.ymd === e)
      let lane = lanes.findIndex(last => last < startCol)
      if (lane === -1) { lane = lanes.length; lanes.push(endCol) } else lanes[lane] = endCol
      bars.push({ ev, startCol, endCol, lane, contL: ev.start < wStart, contR: ev.end > wEnd })
    }
    return { ...w, bars, laneCount: lanes.length }
  })
}

// Acara lebih dari 14 hari ditulis sekali di atas kalender supaya tidak menutupi setiap minggu
const LONG_DAYS = 14
export const daySpan = ev => Math.round((Date.parse(ev.end) - Date.parse(ev.start)) / 86400000) + 1
export const isLongEvent = ev => daySpan(ev) > LONG_DAYS

/** Teks acara: nama acara tanpa awalan nama klien ("Midea - Town Hall" → "Town Hall"). */
export function eventTitle(ev) {
  let name = ev.projectName || ''
  const c = (ev.clientName || '').trim()
  if (c && name.toLowerCase().startsWith(c.toLowerCase())) name = name.slice(c.length).replace(/^\s*[-–—:|]\s*/, '') || name
  return [name, ev.location].filter(Boolean).join(' ')
}

// Potensi Event (klien baru sounding, project belum dibuat)
export const PROSPECT_EDITOR_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']
export const canEditProspects = user => !!user && PROSPECT_EDITOR_ROLES.includes(user.role)
export const PROSPECT_STYLE = { fill: '#f3f4f6', border: '#6b7280', text: '#374151' }
/** "2027-03" → "Maret 2027" */
export const monthLabel = key => { const [y, m] = String(key || '').split('-').map(Number); return y && m ? `${MONTHS_ID[m - 1]} ${y}` : '' }
