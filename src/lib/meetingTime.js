import { isWorkDay } from '@/lib/holidays'

// Aturan jam meeting yang dipakai server (lib/meeting.js) dan tampilan. Tanpa akses database.

export const DURATIONS = [30, 60, 90, 120]
// Ruang bisa dimasuki dari 15 menit sebelum mulai sampai 30 menit setelah jadwal selesai.
const OPEN_BEFORE_MS = 15 * 60 * 1000
const OPEN_AFTER_MS = 30 * 60 * 1000
const WIB_MS = 7 * 3600 * 1000
const DAY_MS = 24 * 3600 * 1000

export function meetingWindow(m) {
  const start = new Date(m.startAt).getTime()
  return { opensAt: start - OPEN_BEFORE_MS, closesAt: start + m.durationMin * 60 * 1000 + OPEN_AFTER_MS }
}

/** Keadaan meeting saat ini: 'soon' (ruang belum buka), 'ready' (ruang buka, belum mulai), 'live', 'over' (lewat jadwal, ruang masih buka), 'ended'. */
export function meetingPhase(m, now) {
  const start = new Date(m.startAt).getTime()
  const { opensAt, closesAt } = meetingWindow(m)
  if (now < opensAt) return 'soon'
  if (now < start) return 'ready'
  if (now < start + m.durationMin * 60 * 1000) return 'live'
  return now <= closesAt ? 'over' : 'ended'
}

/** Tanggal WIB (YYYY-MM-DD) dari Date, ISO string, atau angka ms. */
export function dayWIB(t) {
  return new Date(new Date(t).getTime() + WIB_MS).toISOString().slice(0, 10)
}

/** Jam WIB, misalnya "14.00". */
export function clockWIB(t) {
  return new Date(new Date(t).getTime() + WIB_MS).toISOString().slice(11, 16).replace(':', '.')
}

export function endOf(m) {
  return new Date(m.startAt).getTime() + m.durationMin * 60 * 1000
}

export function durationLabel(min) {
  if (min < 60) return `${min} menit`
  return min % 60 ? `${Math.floor(min / 60)} jam ${min % 60} menit` : `${min / 60} jam`
}

/** { name: 'Hari ini' | 'Besok' | 'Kamis', date: '24 Desember' } untuk satu tanggal WIB. */
export function dayTitle(ymd, now) {
  const d = new Date(`${ymd}T00:00:00Z`)
  const weekday = d.toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'UTC' })
  const date = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  if (ymd === dayWIB(now)) return { name: 'Hari ini', date: `${weekday}, ${date}` }
  if (ymd === dayWIB(now + DAY_MS)) return { name: 'Besok', date: `${weekday}, ${date}` }
  return { name: weekday, date }
}

/** Tahap Morning Briefing hari ini menurut jam WIB. Batas jamnya mengikuti lib/briefing.js. */
export function briefingPhase(now) {
  if (!isWorkDay(dayWIB(now))) return 'off'
  const clock = clockWIB(now)
  if (clock < '07.30') return 'before'
  if (clock < '08.10') return 'open'
  if (clock < '08.30') return 'closed'
  return 'ended'
}

/** Tanggal WIB briefing berikutnya: hari ini selama belum selesai, selain itu hari kerja berikutnya. */
export function nextBriefingDay(now) {
  const phase = briefingPhase(now)
  if (phase !== 'off' && phase !== 'ended') return dayWIB(now)
  let t = now + DAY_MS
  for (let i = 0; i < 30 && !isWorkDay(dayWIB(t)); i++) t += DAY_MS
  return dayWIB(t)
}
