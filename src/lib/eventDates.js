// Tanggal project disimpan sebagai tengah malam UTC dari input <input type="date">,
// jadi hari kalendernya dibaca dari 10 karakter pertama ISO, bukan lewat zona waktu browser.
const DAY = 86400000

export const dayKey = value => (value ? new Date(value).toISOString().slice(0, 10) : '')

/** Hari ini menurut waktu Jakarta (YYYY-MM-DD). */
export const todayKey = (now = new Date()) => new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10)

/** Selisih hari kalender dari a ke b. Positif bila b sesudah a. */
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)

const format = (key, options) => new Date(key).toLocaleDateString('id-ID', { timeZone: 'UTC', ...options })

/** "21 Desember 2026", "22–23 Desember 2026", "30 Des – 2 Jan". */
export function formatDayRange(start, end, { month = 'long', year = false } = {}) {
  const y = year ? { year: 'numeric' } : {}
  if (!start) return ''
  if (!end || end <= start) return format(start, { day: 'numeric', month, ...y })
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${Number(start.slice(8))}–${format(end, { day: 'numeric', month, ...y })}`
  }
  const startYear = year && start.slice(0, 4) !== end.slice(0, 4) ? y : {}
  return `${format(start, { day: 'numeric', month, ...startYear })} – ${format(end, { day: 'numeric', month, ...y })}`
}

/** "Senin" atau "Selasa sampai Rabu". */
export function formatWeekdays(start, end) {
  const first = format(start, { weekday: 'long' })
  return end && end > start ? `${first} sampai ${format(end, { weekday: 'long' })}` : first
}

/** "hari ini", "besok", "3 hari lagi", "2 hari lalu". Rentang yang sedang berjalan dihitung hari ini. */
export function relativeDay(start, end, today = todayKey()) {
  const last = end && end > start ? end : start
  if (start <= today && today <= last) return 'hari ini'
  if (start > today) {
    const n = daysBetween(today, start)
    return n === 1 ? 'besok' : `${n} hari lagi`
  }
  const n = daysBetween(last, today)
  return n === 1 ? 'kemarin' : `${n} hari lalu`
}

/**
 * Susun Tanggal Pelaksanaan untuk panel jadwal.
 * featured = jadwal yang sedang berjalan, atau yang paling dekat bila belum mulai; null bila semua sudah lewat.
 */
export function arrangeSchedule(dates = [], today = todayKey()) {
  const rows = dates
    .map(d => {
      const start = dayKey(d.startDate)
      const end = dayKey(d.endDate)
      return { ...d, start, end: end > start ? end : start }
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  const featured = rows.find(r => r.start <= today && today <= r.end) || rows.find(r => r.start > today) || null

  const days = new Set()
  for (const r of rows) {
    for (let t = Date.parse(r.start); t <= Date.parse(r.end); t += DAY) days.add(new Date(t).toISOString().slice(0, 10))
  }
  const ordered = [...days].sort()
  return { featured, others: rows.filter(r => r !== featured), dayNumber: ordered.indexOf(today) + 1, totalDays: ordered.length }
}
