/**
 * Akses halaman project untuk tim pelaksana (Des 2026).
 *
 * Akses penuh  : Owner, Direktur, Project Manager, Producer, Finance.
 * Akses terbatas: semua jabatan lain (Creative, Project Officer, Produksi, magang,
 *                staf GA, Finance Staff):
 *   - hanya project tempat ia terlibat (PIC / anggota tim / pemegang task / tugas
 *     personal yang dikaitkan) — kecuali Finance Staff yang mengurus invoice semua project
 *   - tab: Tim, Tasks, MoM & Timeline, Vendor, Ringkasan (+ Finance lihat-saja untuk Finance Staff)
 *   - lihat saja; yang tetap bisa: diskusi di tab Tasks, update progress tugas sendiri
 *     (via Tugas Saya), dan catatan evaluasi (post-mortem bersama, sesuai desain lama)
 *   - harga vendor disembunyikan untuk divisi Creative
 *
 * File ini aman dipakai di server dan browser (tanpa akses database).
 */

export const FULL_ACCESS_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE']

export function isLimitedProjectViewer(user) {
  return !!user && !FULL_ACCESS_ROLES.includes(user.role)
}

/** Finance Staff (Bima) mengurus invoice semua project → boleh melihat semua project. */
export function seesAllProjects(user) {
  return !!user && (!isLimitedProjectViewer(user) || user.role === 'FINANCE_STAFF')
}

export function canSeeProjectFinance(user) {
  return !!user && (!isLimitedProjectViewer(user) || user.role === 'FINANCE_STAFF')
}

export function canSeeVendorPrices(user) {
  return !!user && (!isLimitedProjectViewer(user) || user.divisi !== 'CREATIVE')
}

export const ALL_PROJECT_TABS = ['team', 'tasks', 'timeline', 'vendors', 'ringkasan', 'finance']

export function visibleProjectTabs(user) {
  if (!isLimitedProjectViewer(user)) return ALL_PROJECT_TABS
  return ['team', 'tasks', 'timeline', 'vendors', 'ringkasan', ...(canSeeProjectFinance(user) ? ['finance'] : [])]
}

// Selalu disembunyikan dari akses terbatas: penilaian komersial & hasil pitch
const HIDDEN_FOR_LIMITED = ['budgetTier', 'recommendation', 'pitchResult', 'wonLossReason', 'vendorWinner', 'loseDocUrl', 'loseDocName']
// Disembunyikan kecuali boleh melihat Finance (Finance Staff)
const FINANCE_FIELDS = ['projectValue', 'estimasiBudget', 'includesPpn', 'quotationNumber', 'quotationFileUrl', 'quotationFileName',
  'invoiceNumber', 'budgetLockedAt', 'budgetLockedById', 'quotations', 'budgetItems', 'hrd', 'hrdLink']

/** Salinan data project tanpa kolom yang tidak boleh dilihat user ini. */
export function sanitizeProjectFor(user, project) {
  if (!project || !isLimitedProjectViewer(user)) return project
  const out = { ...project }
  for (const k of HIDDEN_FOR_LIMITED) delete out[k]
  if (!canSeeProjectFinance(user)) for (const k of FINANCE_FIELDS) delete out[k]
  return out
}

/** Klausa Prisma "project tempat user terlibat" (termasuk di-tag di MoM). */
export function involvementWhere(userId) {
  return {
    OR: [
      { picId: userId },
      { members: { some: { userId } } },
      { tasks: { some: { assigneeId: userId } } },
      { personalTasks: { some: { userId } } },
      // di-tag di MoM (MeetingNote.attendees = JSON array user ID)
      { meetingNotes: { some: { attendees: { contains: userId } } } },
    ],
  }
}

/**
 * Koordinator Creative (Direktur Creative): boleh membagi task ke anggota Creative
 * dan mengatur anggota Creative di tab Tim pada semua project (termasuk Event & PH),
 * tanpa hak edit lain di project divisi lain.
 */
export function isCreativeCoordinator(user) {
  return !!user && user.role === 'DIRECTOR' && user.divisi === 'CREATIVE'
}
