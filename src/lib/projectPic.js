// Satu aturan pilihan PIC untuk semua form project (Project Baru, Edit info, Edit cepat).
// Yang bisa jadi PIC: Direktur Utama (semua divisi), lalu Direktur, PM, dan Producer di divisi project.
const DIVISION_PIC_ROLES = ['DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']
const PIC_ORDER = ['OWNER', ...DIVISION_PIC_ROLES]

export function canBePic(user, division) {
  if (user?.role === 'OWNER') return true
  return DIVISION_PIC_ROLES.includes(user?.role) && user.divisi === division
}

/**
 * Pilihan PIC untuk divisi project. `currentPic` (PIC yang sudah tersimpan) tetap ditampilkan
 * walau tidak memenuhi aturan, supaya PIC project lama tidak terlihat kosong.
 */
export function picOptions(team = [], division, currentPic = null) {
  const list = team
    .filter(u => canBePic(u, division))
    .sort((a, b) => PIC_ORDER.indexOf(a.role) - PIC_ORDER.indexOf(b.role))
  if (currentPic?.id && !list.some(u => u.id === currentPic.id)) {
    list.push(team.find(u => u.id === currentPic.id) || currentPic)
  }
  return list
}
