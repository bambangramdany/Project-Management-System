// Roles that can see ALL projects regardless of assignment
export const MANAGER_ROLES = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER']

export function canViewAllProjects(role) {
  return MANAGER_ROLES.includes(role) || ['DIRECTOR', 'FINANCE', 'FINANCE_STAFF'].includes(role)
}

// Statistik Tim di Beranda: PM dan Producer hanya melihat divisinya sendiri (EVENT atau PH).
// null = lihat semua (role lain, atau PM/Producer dengan divisi selain dua itu).
export function statsDivision(user) {
  if (!['PROJECT_MANAGER', 'PRODUCER'].includes(user?.role)) return null
  return ['EVENT', 'PH'].includes(user.divisi) ? user.divisi : null
}

// Team leads who maintain the project list (divisi/status/tanggal pelaksanaan)
// for their division even if their role isn't PROJECT_MANAGER/DIRECTOR.
export const PROJECT_LIST_EDITOR_EMAILS = [
  'wulan@watermark.co.id',
  'irham@watermark.co.id',
  'bastya@watermark.co.id',
  'jamal@watermark.co.id',
]

// Can the user use the quick-edit (divisi/status/tanggal) on the projects list?
export function canQuickEditProjects(user) {
  if (!user) return false
  if (user.role === 'FINANCE_STAFF') return false // lihat semua project, tapi akses terbatas (lib/projectAccess)
  if (canViewAllProjects(user.role)) return true
  return PROJECT_LIST_EDITOR_EMAILS.includes(user.email)
}

export function canEditProject(user, project) {
  if (!user) return false
  if (['OWNER', 'PROJECT_MANAGER', 'PRODUCER'].includes(user.role)) return true
  // Division directors (Event/PH/Creative) can edit projects in their own division
  if (user.role === 'DIRECTOR' && project && user.divisi === project.division) return true
  return false
}

export function canManageUsers(role) {
  return role === 'OWNER'
}

export function canDeleteProject(role) {
  return role === 'OWNER'
}

// Finance / Budget RBAC

// Anung — the Finance & HRGA Director — has full finance visibility/control
// equivalent to the Owner, since he runs approval & payment execution.
export function isFinanceDirector(user) {
  return !!user && user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA'
}

// Pengaturan › Grup WA: hanya akun David, role lain (termasuk OWNER) tidak. Dicocokkan lewat
// id akun, dengan email sebagai cadangan.
const WA_GROUP_ADMIN_ID = 'cmq6hegtb000cscr0co3e5i1i'
const WA_GROUP_ADMIN_EMAILS = ['david@watermark.co.id', 'setyawandavid@gmail.com']

export function canManageWaGroup(user) {
  if (!user || user.impersonating) return false
  return user.id === WA_GROUP_ADMIN_ID || WA_GROUP_ADMIN_EMAILS.includes(user.email?.toLowerCase())
}

// Yang hanya bisa mengatur WA (tanpa Setup Akun dan Audit Log) melihat menu ini sebagai "Notifikasi WA".
export function isWaOnlySettings(user) {
  return canManageWaGroup(user) && user.role !== 'OWNER' && !isFinanceDirector(user)
}

// Penilaian Tim: Owner, Direktur Finance & HRGA, dan tim Finance/HR melihat semua divisi.
// Pengguna lain hanya melihat divisinya sendiri.
export function seesAllDivisi(user) {
  return user?.role === 'OWNER' || isFinanceDirector(user) || ['FINANCE', 'FINANCE_STAFF'].includes(user?.role)
}

// Halaman Klien (daftar, kontak, riwayat project)
export const CLIENT_PAGE_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE']

export function canViewClients(user) {
  return CLIENT_PAGE_ROLES.includes(user?.role)
}

// Angka revenue perusahaan (total per klien, target & realisasi per divisi): Direksi dan Finance saja
export function canViewRevenue(user) {
  return ['OWNER', 'DIRECTOR', 'FINANCE'].includes(user?.role)
}

// Can view a project's budget forecast & payment amounts
export function canViewBudget(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF') return true
  if (isFinanceDirector(user)) return true
  if (user.role === 'DIRECTOR' && user.divisi === project.division) return true
  if (project.picId === user.id) return true
  return false
}

// Can create a payment request (PM/PIC of the project, division director, or Owner)
export function canRequestPayment(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER') return true
  if (user.role === 'PROJECT_MANAGER' && project.picId === user.id) return true
  if (user.role === 'DIRECTOR' && user.divisi === project.division) return true
  return false
}

// Legacy stage: division Director (Event/PH/Creative) approval — kept for any
// payment requests still pending under the old single-track flow.
export function canApproveAsDirector(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER') return true
  return user.role === 'DIRECTOR' && user.divisi === project.division
}

// Stage 1 (only when the requester is a division Director): Owner approves first
export function canApproveAsOwner(user) {
  return user?.role === 'OWNER'
}

// Stage 1: Finance & HRGA Director (Anung) approval — required for ALL expenses
export function canApproveAsFinanceDirector(user) {
  if (!user) return false
  if (user.role === 'OWNER') return true
  return isFinanceDirector(user)
}

// Stage 2: Can mark a payment as PAID (Finance team / Anung as backup / Owner)
export function canProcessPayment(user) {
  if (!user) return false
  if (user.role === 'FINANCE' || user.role === 'FINANCE_STAFF' || user.role === 'OWNER') return true
  return isFinanceDirector(user)
}

// Can edit budget forecast figures
export function canEditBudget(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF') return true
  if (isFinanceDirector(user)) return true
  if (user.role === 'DIRECTOR' && user.divisi === project.division) return true
  if (project.picId === user.id) return true
  if (user.role === 'PRODUCER') return true
  return false
}

// Margin / project-value forecast: visible only to PM (PIC), Finance team, and Direksi/Owner.
export function canViewMargin(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF') return true
  if (user.role === 'DIRECTOR') return true
  if (project.picId === user.id) return true
  return false
}

// Editing project value (contract value): PM (PIC) and Production roles, plus Finance/Owner.
export function canEditProjectValue(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF') return true
  if (isFinanceDirector(user)) return true
  if (project.picId === user.id) return true
  if (user.role === 'PRODUCER') return true
  return false
}

// Lock/unlock the baseline forecast (quotedAmount/label/rows) once quotation is final.
// Once locked, only actual amounts and notes can still be edited (until unlocked).
export function canLockBudget(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF') return true
  if (isFinanceDirector(user)) return true
  if (user.role === 'DIRECTOR' && user.divisi === project.division) return true
  return false
}

// KPI RBAC

// Wulan has cross-team scoring privilege (can score other PMs and any team member)
export const CROSS_TEAM_PM_EMAIL = 'wulan@watermark.co.id'

// Creative-division peers who may evaluate each other (excluding direksi)
const CREATIVE_PEER_EMAILS = [
  'kres@watermark.co.id', 'saffira@watermark.co.id',
  'noval@watermark.co.id', 'kukuh@watermark.co.id',
]

// Explicit KPI-scoring org chart per division (in addition to self-assessment,
// which is always allowed). Mirrors the company's reporting structure so each
// person only sees/scores the teammates relevant to them.
export function canScoreKpi(evaluator, target) {
  if (!evaluator || !target) return false
  // Self-assessment: everyone may score their own monthly KPI
  if (evaluator.id === target.id) return true

  const eEmail = evaluator.email
  const tEmail = target.email

  // Owner: can score anyone except fellow Direksi/Owner (those are peers —
  // handled informally / via anonymous notes, not formal KPI scoring)
  if (evaluator.role === 'OWNER') return !['OWNER', 'DIRECTOR'].includes(target.role)

  // Division Directors: score everyone below in their own division
  if (evaluator.role === 'DIRECTOR') {
    if (['OWNER', 'DIRECTOR'].includes(target.role)) return false
    return evaluator.divisi === target.divisi
  }

  // Event division
  // Wulan (PM Event): KPI bulanan hanya untuk tim EVENT. Divisi lain (termasuk Creative)
  // ia nilai lewat penilaian project (canScoreProjectMember).
  if (eEmail === CROSS_TEAM_PM_EMAIL) {
    if (['OWNER', 'DIRECTOR'].includes(target.role)) return false
    return target.divisi === 'EVENT' && !CREATIVE_PEER_EMAILS.includes(tEmail)
  }

  // Irham: nilai semua tim EVENT di bawah level PM (kecuali Wulan dan David)
  // David sudah di-exclude oleh DIRECTOR check di atas; Wulan adalah PM, exclude juga
  if (eEmail === 'irham@watermark.co.id') {
    if (['OWNER', 'DIRECTOR'].includes(target.role)) return false
    if (target.divisi !== 'EVENT') return false
    return target.role !== 'PROJECT_MANAGER'
  }

  // Pairing peer review
  // Putra -> Eca + Boni (Project Officer)
  if (eEmail === 'putra@watermark.co.id') return ['eca@watermark.co.id', 'boni@watermark.co.id'].includes(tEmail)
  // Eca <-> Boni, keduanya juga nilai Putra (timbal balik)
  if (eEmail === 'eca@watermark.co.id') return ['putra@watermark.co.id', 'boni@watermark.co.id'].includes(tEmail)
  if (eEmail === 'boni@watermark.co.id') return ['putra@watermark.co.id', 'eca@watermark.co.id'].includes(tEmail)

  // Doddi <-> Reghy
  if (eEmail === 'doddi@watermark.co.id') return tEmail === 'reghy@watermark.co.id'
  if (eEmail === 'reghy@watermark.co.id') return tEmail === 'doddi@watermark.co.id'

  // PH division
  // Bastya <-> Jamal
  if (eEmail === 'bastya@watermark.co.id') return tEmail === 'jamal@watermark.co.id'
  if (eEmail === 'jamal@watermark.co.id') return tEmail === 'bastya@watermark.co.id'

  // Creative division
  // Kres/Saffira/Noval/Kukuh saling nilai sesama Creative
  if (CREATIVE_PEER_EMAILS.includes(eEmail)) {
    return target.divisi === 'CREATIVE' && !['OWNER', 'DIRECTOR'].includes(target.role)
  }

  // Finance / HR / GA division
  // Antoni <-> Bima (dua arah); Henri & Sutrisna hanya self-assessment
  if (eEmail === 'antoni@watermark.co.id') return tEmail === 'bima@watermark.co.id'
  if (eEmail === 'bima@watermark.co.id') return tEmail === 'antoni@watermark.co.id'

  return false
}

// Roles that can view the KPI summary (HR / management)
export function canViewKpiSummary(user) {
  return ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF'].includes(user?.role)
}

// Project bonus scoring RBAC

// PIC atau anggota project
function isOnProject(user, project) {
  if (project.picId === user.id || project.pic?.id === user.id) return true
  return !!project.members?.some(m => m.userId === user.id || m.user?.id === user.id)
}

// Level PM/supervisor. Direktur hanya menilai level ini di divisinya sendiri;
// staf di bawahnya dinilai berjenjang oleh PM dan rekan satu project.
const SUPERVISOR_ROLES = ['PROJECT_MANAGER', 'PRODUCER', 'CREATIVE_LEAD']

function isDirectorTarget(director, target) {
  return SUPERVISOR_ROLES.includes(target?.role) && target.divisi === director.divisi
}

// Can the user open the bonus-scoring tab at all for this project?
export function canScoreProject(user, project) {
  if (!user || !project) return false
  if (user.role === 'OWNER') return true
  if (user.email === CROSS_TEAM_PM_EMAIL) return true
  if (user.role === 'DIRECTOR') {
    const people = [project.pic, ...(project.members || []).map(m => m.user)]
    return people.some(u => isDirectorTarget(user, u))
  }
  if (project.picId === user.id) return true
  // Anggota project (termasuk PRODUCER) menilai rekannya. PM hanya lewat aturan di atas.
  return user.role !== 'PROJECT_MANAGER' && isOnProject(user, project)
}

// Can `evaluator` score this specific `target` member for this `project`?
// Rules:
// - Nobody scores themselves
// - Directors/Owner are not scored here (use canSubmitDirectorNote instead)
// - OWNER and the special cross-team PM (Wulan) can score anyone, including other PMs
// - A Director only scores PM/supervisor level from their own division, on any project
// - A regular PM (PIC of the project) can score their team members, but NOT other PMs
// - Below-PM members can score each other and the PM of the same project
// - The target must be on the project (PIC or member)
export function canScoreProjectMember(evaluator, target, project) {
  if (!evaluator || !target || !project) return false
  if (evaluator.id === target.id) return false
  if (['OWNER', 'DIRECTOR'].includes(target.role)) return false
  if (!isOnProject(target, project)) return false

  if (evaluator.role === 'OWNER') return true
  if (evaluator.email === CROSS_TEAM_PM_EMAIL) return true

  if (evaluator.role === 'PROJECT_MANAGER') {
    if (project.picId !== evaluator.id) return false
    return target.role !== 'PROJECT_MANAGER'
  }

  if (evaluator.role === 'DIRECTOR') return isDirectorTarget(evaluator, target)

  // Anggota project (termasuk PRODUCER) menilai rekan dan PM di project yang sama
  return isOnProject(evaluator, project)
}

// Soal budget dan klien bukan ranah tim. Kriteria PM diisi tier di atas PM;
// kriteria crew & budget Producer juga boleh diisi PM.
const MANAGEMENT_CRITERIA = ['profitability', 'client_satisfaction_project']

export function canScoreCriterion(evaluator, key) {
  const above = ['OWNER', 'DIRECTOR'].includes(evaluator?.role) || evaluator?.email === CROSS_TEAM_PM_EMAIL
  if (key === 'crew_budget_management') return above || evaluator?.role === 'PROJECT_MANAGER'
  return above || !MANAGEMENT_CRITERIA.includes(key)
}

// Anonymous notes to directors

// Anyone below Director/Owner can leave an anonymous note for a director
export function canSubmitDirectorNote(user) {
  if (!user) return false
  return !['OWNER', 'DIRECTOR'].includes(user.role)
}

// Only Owner and the Finance/HRGA director (HR) can see who authored a note
export function canViewDirectorNoteAuthors(user) {
  if (!user) return false
  if (user.role === 'OWNER') return true
  return user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA'
}

// Roles that can see ALL bonus scores & notes across the company (Owner + HR)
export function canViewAllScores(user) {
  if (!user) return false
  if (user.role === 'OWNER') return true
  if (user.role === 'FINANCE_STAFF') return true
  return user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA'
}
