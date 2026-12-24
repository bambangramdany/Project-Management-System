// Siapa boleh mengisi dan membaca Penilaian Sikap & Skill (HrdMonthlyEvaluation).
// Dipakai halaman Penilaian, Laporan Kinerja, dan /api/hrd/evaluations.
import { isFinanceDirector } from '@/lib/rbac'

/** HRD, Owner, dan Direktur Finance & HRGA: semua divisi. */
export function evaluatesAllDivisions(user) {
  return !!user && (!!user.canHrdEvaluate || user.role === 'OWNER' || isFinanceDirector(user))
}

/** Direktur divisi lain: hanya anggota divisinya sendiri. */
export function canOpenAttitude(user) {
  return evaluatesAllDivisions(user) || (user?.role === 'DIRECTOR' && !!user.divisi && user.divisi !== 'NONE')
}

export function canEvaluateAttitude(user, target) {
  if (evaluatesAllDivisions(user)) return true
  return canOpenAttitude(user) && !!target && target.id !== user.id &&
    target.divisi === user.divisi && !['OWNER', 'DIRECTOR'].includes(target.role)
}
