/**
 * Pengajuan budget, CC, reimburse, dan Opex dicatat hanya di aplikasi HRD, supaya tidak dobel.
 * Selama true, input manualnya di PM disembunyikan dan ditolak server. Data lama tetap tampil.
 */
export const INPUT_VIA_HRD = true
export const HRD_INPUT_MESSAGE = 'Pengajuan dan pengeluaran dicatat di aplikasi HRD.'

/** Project Event & PH yang dibuat atau berjalan mulai tanggal ini dikirim ke HRD. */
export const HRD_PROJECTS_FROM = new Date('2027-01-01T00:00:00+07:00')

/**
 * Pengecualian: project lama yang tetap disinkron, dikenali dari nomor quotation-nya.
 * Di HRD nomor yang sama juga harus masuk build_pm_project_snapshot().
 */
export const HRD_EXTRA_QUOTATIONS = ['WTM/EVENT/QUOT/2026/151'] // Midea Strategic Town Hall

/** Angka project ini datang dari HRD tapi penawarannya belum ada di sana. */
export function isWaitingHrd(project) {
  if (!INPUT_VIA_HRD || !project || project.hrdLink?.offerValue) return false
  if (project.hrdLink) return true
  return ['EVENT', 'PH'].includes(project.division) && !!project.clientId
    && [project.createdAt, project.startDate].some(d => d && new Date(d) >= HRD_PROJECTS_FROM)
}
