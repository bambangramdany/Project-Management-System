import { isFinanceDirector } from '@/lib/rbac'

// Staf HRD yang mengelola pengumuman & jadwal sharing session
const HR_STAFF_EMAILS = ['bima@watermark.co.id']

/**
 * Boleh membuat pengumuman dan mengatur jadwal sharing session.
 * Tidak memberi akses ke data karyawan, penilaian, atau surat pembinaan.
 */
export function canManageHr(user) {
  if (!user) return false
  return user.role === 'OWNER' || isFinanceDirector(user) ||
    !!user.canHrAnnounce || !!user.canHrdEvaluate || HR_STAFF_EMAILS.includes(user.email)
}
