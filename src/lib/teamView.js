// Divisi tim yang dipantau di Tugas Saya, dalam urutan per role.
// null  = OWNER (lihat semua divisi)
// []    = user biasa (tidak ada tim)
// [...] = urutan divisi yang ditampilkan sebagai grup tim
export function getTeamDivisions(user) {
  const { role, divisi } = user
  if (role === 'OWNER') return null
  if (role === 'DIRECTOR' || role === 'PROJECT_MANAGER' || role === 'PRODUCER') {
    if (divisi === 'EVENT')        return ['EVENT', 'CREATIVE']
    if (divisi === 'CREATIVE')     return ['CREATIVE']
    if (divisi === 'PH')           return ['PH']
    if (divisi === 'FINANCE_HRGA') return ['FINANCE_HRGA', 'EVENT', 'CREATIVE', 'PH']
  }
  // Bima: FINANCE_STAFF FINANCE_HRGA → lihat semua tim operasional
  if (role === 'FINANCE_STAFF' && divisi === 'FINANCE_HRGA') return ['EVENT', 'CREATIVE', 'PH']
  return []
}
