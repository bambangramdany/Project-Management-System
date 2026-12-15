// Batas waktu laporan progress sore (jam WIB, desimal).
// Laporan dikirim antara EVENING_START_HOUR_WIB dan EVENING_DEADLINE_HOUR_WIB = tepat waktu;
// setelah EVENING_DEADLINE_HOUR_WIB = terlambat (nilai 50%).
export const EVENING_START_HOUR_WIB = 17
export const EVENING_DEADLINE_HOUR_WIB = 21
// Sama dengan di atas, dalam jam UTC (WIB = UTC+7) — untuk perbandingan getUTCHours().
export const EVENING_DEADLINE_HOUR_UTC = EVENING_DEADLINE_HOUR_WIB - 7

// Batas check-in pagi: paling lambat 08:10 WIB (desimal, resolusi menit — 08:10:59 masih
// tepat waktu). Setelahnya = terlambat. Label teks: MORNING_DEADLINE_LABEL.
export const MORNING_DEADLINE_HOUR_WIB = 8 + 10 / 60
export const MORNING_DEADLINE_LABEL = '08:10'

// ── Penilaian harian check-in ────────────────────────────────────────────────
// Aturan:
//   tepat waktu                         → 100
//   terlambat                           → 50
//   ada keterangan (izin/cuti/alasan) yang DISETUJUI Director → 100 (tidak dihukum)
//   tidak check-in tanpa keterangan disetujui                → 0
export const DAY_POINTS = { onTime: 100, excused: 100, late: 50, early: 0, missed: 0 }

export function hourWIBOf(dt) {
  if (!dt) return null
  const wib = new Date(new Date(dt).getTime() + 7 * 60 * 60 * 1000)
  return wib.getUTCHours() + wib.getUTCMinutes() / 60
}

/** @returns 'onTime' | 'late' | 'excused' | 'missed' */
export function morningStatus(rec) {
  if (rec?.morningReasonStatus === 'APPROVED') return 'excused'
  const h = hourWIBOf(rec?.morningAckAt)
  if (h === null) return 'missed'
  return h <= MORNING_DEADLINE_HOUR_WIB ? 'onTime' : 'late'
}

/** @returns 'onTime' | 'late' | 'early' | 'excused' | 'missed'  ('early' = dikirim sebelum 17:00) */
export function eveningStatus(rec) {
  if (rec?.eveningReasonStatus === 'APPROVED') return 'excused'
  const h = hourWIBOf(rec?.eveningAt)
  if (h === null) return 'missed'
  if (h > EVENING_DEADLINE_HOUR_WIB) return 'late'
  if (h >= EVENING_START_HOUR_WIB) return 'onTime'
  return 'early'
}

/**
 * Ringkas satu user untuk daftar hari kerja.
 * @param {string[]} workDays  tanggal YYYY-MM-DD yang dinilai
 * @param {object[]} records   DailyCheckIn milik user tsb
 */
export function summarizeCheckins(workDays, records) {
  const byDate = Object.fromEntries(records.map(r => [r.date, r]))
  const total = workDays.length || 1
  const tally = statusFn => {
    const c = { onTime: 0, late: 0, excused: 0, early: 0, missed: 0 }
    for (const wd of workDays) c[statusFn(byDate[wd])]++
    const points = Object.entries(c).reduce((s, [k, n]) => s + DAY_POINTS[k] * n, 0)
    return { ...c, score: Math.round(points / total) }
  }
  return { morning: tally(morningStatus), evening: tally(eveningStatus), totalDays: total }
}
