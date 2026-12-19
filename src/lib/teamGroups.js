// Kelompok jabatan untuk pemilih Anggota Tim. Urutan di array = urutan tampil.
// Kelompok yang kosong tidak ditampilkan.
export const TEAM_ROLE_GROUPS = [
  { key: 'DIREKSI', label: 'Direksi', roles: ['OWNER', 'DIRECTOR'] },
  { key: 'MANAGER', label: 'Manager', roles: ['PROJECT_MANAGER'] },
  { key: 'PRODUCER', label: 'Producer', roles: ['PRODUCER'] },
  { key: 'PRODUCTION', label: 'Production', roles: ['PRODUCTION'] },
  { key: 'PO', label: 'Project Officer', roles: ['PROJECT_OFFICER'] },
  { key: 'KREATIF', label: 'Kreatif', roles: ['CREATIVE_LEAD', 'GRAPHIC_DESIGNER', 'STAGE_DESIGNER', 'MOTION_GRAPHICS', 'CONTENT_CREATOR', 'EDITOR'] },
  { key: 'INTERNSHIP', label: 'Internship', roles: ['INTERNSHIP'] },
  { key: 'FINANCE', label: 'Finance & HRGA', roles: ['FINANCE', 'FINANCE_STAFF'] },
  { key: 'LAINNYA', label: 'Lainnya', roles: [] },
]

/** Kunci kelompok untuk satu user. Staf umum (MEMBER) di divisi Finance/HRGA ikut Finance & HRGA. */
export function teamGroupKey(u) {
  const g = TEAM_ROLE_GROUPS.find(x => x.roles.includes(u?.role))
  if (g) return g.key
  if (u?.divisi === 'FINANCE_HRGA') return 'FINANCE'
  return 'LAINNYA'
}

/** [{ key, label, users }] sesuai urutan TEAM_ROLE_GROUPS. Urutan user di dalam kelompok tetap. */
export function groupTeam(users = []) {
  const map = new Map(TEAM_ROLE_GROUPS.map(g => [g.key, { key: g.key, label: g.label, users: [] }]))
  for (const u of users) map.get(teamGroupKey(u)).users.push(u)
  return [...map.values()].filter(g => g.users.length)
}

// Urutan daftar di tab Tim (detail project): Direktur Divisi, Project Manager,
// Project Officer, Producer/Production, Internship, jabatan lain, lalu tim Creative
// paling bawah (Creative Director di urutan pertama tim Creative).
const CREATIVE_ROLES = TEAM_ROLE_GROUPS.find(g => g.key === 'KREATIF').roles
const PROJECT_ROLE_RANK = {
  OWNER: 0, DIRECTOR: 0,
  PROJECT_MANAGER: 1,
  PROJECT_OFFICER: 2,
  PRODUCER: 3,
  PRODUCTION: 4,
  INTERNSHIP: 6,
}
const OTHER_ROLE_RANK = 5

function projectTeamRank(u) {
  const isCreative = u?.divisi === 'CREATIVE' || CREATIVE_ROLES.includes(u?.role)
  if (isCreative) {
    const inner = u?.role === 'DIRECTOR' || u?.role === 'OWNER' ? 0
      : u?.role === 'CREATIVE_LEAD' ? 1
      : u?.role === 'INTERNSHIP' ? 3 : 2
    return 100 + inner
  }
  return PROJECT_ROLE_RANK[u?.role] ?? OTHER_ROLE_RANK
}

/** Urutkan anggota project untuk tab Tim. Urutan asli dipakai bila jabatannya setara. */
export function sortProjectTeam(users = []) {
  return users
    .map((u, i) => ({ u, i }))
    .sort((a, b) => projectTeamRank(a.u) - projectTeamRank(b.u) || a.i - b.i)
    .map(x => x.u)
}

// Urutan hierarki untuk daftar lintas divisi (Nilai KPI, Rekap Bulanan, Laporan Kinerja):
// per divisi (Event, PH, lainnya, Creative paling bawah), lalu jabatan seperti tab Tim.
const HIERARCHY_DIV_ORDER = ['EVENT', 'PH', 'MARKETING', 'FINANCE_HRGA', 'NONE', 'CREATIVE']
const hierarchyDivRank = d => {
  const i = HIERARCHY_DIV_ORDER.indexOf(d || 'NONE')
  return i < 0 ? HIERARCHY_DIV_ORDER.indexOf('NONE') : i
}

/** Urutkan list sesuai hierarki. `get` mengambil { role, divisi } dari tiap item. */
export function sortByHierarchy(list = [], get = x => x) {
  return list
    .map((item, i) => ({ item, i, u: get(item) || {} }))
    .sort((a, b) =>
      hierarchyDivRank(a.u.divisi) - hierarchyDivRank(b.u.divisi) ||
      projectTeamRank(a.u) - projectTeamRank(b.u) ||
      a.i - b.i)
    .map(x => x.item)
}
