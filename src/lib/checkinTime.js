// Batas waktu laporan progress sore (jam WIB, desimal).
// Laporan dikirim antara EVENING_START_HOUR_WIB dan EVENING_DEADLINE_HOUR_WIB = tepat waktu;
// setelah EVENING_DEADLINE_HOUR_WIB = terlambat (nilai 50%).
export const EVENING_START_HOUR_WIB = 17
export const EVENING_DEADLINE_HOUR_WIB = 21
// Sama dengan di atas, dalam jam UTC (WIB = UTC+7) — untuk perbandingan getUTCHours().
export const EVENING_DEADLINE_HOUR_UTC = EVENING_DEADLINE_HOUR_WIB - 7

// Yang berstatus Event/Shooting di Rekap Morning Briefing bebas dari batas di atas (lib/eventDay.js):
// laporannya boleh masuk sampai jam ini keesokan paginya. Sama dengan pergantian hari
// ProgressUpdate (00:00 UTC), jadi update tugas dini hari juga masih masuk ke hari event.
export const EVENT_GRACE_HOUR_WIB = 7

// Batas check-in pagi: paling lambat 08:10 WIB (desimal, resolusi menit — 08:10:59 masih
// tepat waktu). Setelahnya = terlambat. Label teks: MORNING_DEADLINE_LABEL.
export const MORNING_DEADLINE_HOUR_WIB = 8 + 10 / 60
export const MORNING_DEADLINE_LABEL = '08:10'

// Penilaian harian check-in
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

/**
 * @param {boolean} eventDay  hari event/syuting: batas 21:00 tidak berlaku
 * @returns 'onTime' | 'late' | 'early' | 'excused' | 'missed'  ('early' = dikirim sebelum 17:00)
 */
export function eveningStatus(rec, eventDay = false) {
  if (rec?.eveningReasonStatus === 'APPROVED') return 'excused'
  let h = hourWIBOf(rec?.eveningAt)
  if (h === null) return 'missed'
  // Laporan lewat tengah malam (hari event) tercatat di hari sebelumnya: 01:00 = jam 25
  const sentDate = new Date(new Date(rec.eveningAt).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
  if (rec.date && sentDate > rec.date) h += 24
  if (h > EVENING_DEADLINE_HOUR_WIB) return eventDay ? 'onTime' : 'late'
  if (h >= EVENING_START_HOUR_WIB) return 'onTime'
  return 'early'
}

/**
 * Ringkas satu user untuk daftar hari kerja.
 * @param {string[]} workDays  tanggal YYYY-MM-DD yang dinilai
 * @param {object[]} records   DailyCheckIn milik user tsb
 * @param {Map}      eventDays tanggal event/syuting user tsb (loadEventDays)
 * @param {Set}      absences  tanggal cuti/ganti hari user tsb (loadAbsences): tidak dihitung sama sekali
 */
export function summarizeCheckins(allWorkDays, records, eventDays, absences) {
  const workDays = allWorkDays.filter(d => !absences?.has(d))
  const allAway = !workDays.length && allWorkDays.length > 0 // cuti sepanjang periode: tidak ada yang dinilai, jangan jadi 0
  const byDate = Object.fromEntries(records.map(r => [r.date, r]))
  const total = workDays.length || 1
  const tally = statusFn => {
    const c = { onTime: 0, late: 0, excused: 0, early: 0, missed: 0 }
    for (const wd of workDays) c[statusFn(byDate[wd], wd)]++
    const points = Object.entries(c).reduce((s, [k, n]) => s + DAY_POINTS[k] * n, 0)
    return { ...c, score: allAway ? 100 : Math.round(points / total) }
  }
  return { morning: tally(rec => morningStatus(rec)), evening: tally((rec, wd) => eveningStatus(rec, !!eventDays?.has(wd))), totalDays: total }
}

/**
 * Streak check-in: hari kerja berturut-turut dengan check-in pagi (atau alasan yang disetujui),
 * dihitung mundur. Akhir pekan, libur, dan cuti tidak ada di `workDays`, jadi tidak memutus.
 * Hari ini yang belum check-in juga tidak memutus: harinya belum selesai.
 * @param {string[]} workDays  tanggal YYYY-MM-DD, urut lama → baru, tanpa tanggal mendatang
 */
export function checkinStreak(workDays, records, today) {
  const byDate = Object.fromEntries(records.map(r => [r.date, r]))
  let streak = 0
  for (let i = workDays.length - 1; i >= 0; i--) {
    const rec = byDate[workDays[i]]
    if (rec?.morningReasonStatus === 'APPROVED') continue // izin disetujui: tidak memutus, tidak menambah
    if (rec?.morningAckAt) streak++
    else if (workDays[i] !== today) break
  }
  return streak
}
