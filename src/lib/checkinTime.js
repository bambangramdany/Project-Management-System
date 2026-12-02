// Batas waktu laporan progress sore (jam WIB, desimal).
// Laporan dikirim antara EVENING_START_HOUR_WIB dan EVENING_DEADLINE_HOUR_WIB = tepat waktu;
// setelah EVENING_DEADLINE_HOUR_WIB = terlambat (nilai 50%).
export const EVENING_START_HOUR_WIB = 17
export const EVENING_DEADLINE_HOUR_WIB = 21
// Sama dengan di atas, dalam jam UTC (WIB = UTC+7) — untuk perbandingan getUTCHours().
export const EVENING_DEADLINE_HOUR_UTC = EVENING_DEADLINE_HOUR_WIB - 7

// Batas check-in pagi: paling lambat 08:05 WIB (desimal). Setelahnya = terlambat.
export const MORNING_DEADLINE_HOUR_WIB = 8 + 5 / 60
