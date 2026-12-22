/**
 * Tanggal selesai (YYYY-MM-DD) setelah tanggal mulai diubah. Default-nya sama dengan tanggal mulai;
 * tanggal selesai yang sudah dipilih sendiri dipertahankan selama tidak lebih awal dari tanggal mulai.
 */
export function followEndDate(prevStart, nextStart, end) {
  if (!nextStart) return end === prevStart ? '' : end
  if (!end || end === prevStart || end < nextStart) return nextStart
  return end
}
