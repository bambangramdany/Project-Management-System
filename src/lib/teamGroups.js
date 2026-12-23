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

/**
 * Divisi yang dipilih saat halaman dibuka; '' = semua divisi.
 * Owner, direktur Finance/HRGA, dan tim Finance melihat semua divisi.
 */
export function defaultDivisiFor(user) {
  if (!user) return ''
  if (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role)) return ''
  if (user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA') return ''
  return user.divisi || ''
}

// Warna per jabatan untuk nama/label di daftar tugas tim.
// Kelas Tailwind ditulis lengkap supaya ikut ter-build.
const ROLE_STYLE = {
  OWNER:            { label: 'Direktur Utama',   text: 'text-slate-800',   chip: 'bg-slate-100 text-slate-800 border-slate-300', card: 'bg-slate-50 border-slate-300', head: 'bg-slate-100' },
  DIRECTOR:         { label: 'Direktur',         text: 'text-slate-800',   chip: 'bg-slate-100 text-slate-800 border-slate-300', card: 'bg-slate-50 border-slate-300', head: 'bg-slate-100' },
  PROJECT_MANAGER:  { label: 'Project Manager',  text: 'text-red-600',     chip: 'bg-red-50 text-red-700 border-red-200', card: 'bg-red-50 border-red-200', head: 'bg-red-100' },
  PROJECT_OFFICER:  { label: 'Project Officer',  text: 'text-blue-600',    chip: 'bg-blue-50 text-blue-700 border-blue-200', card: 'bg-blue-50 border-blue-200', head: 'bg-blue-100' },
  PRODUCER:         { label: 'Producer',         text: 'text-purple-600',  chip: 'bg-purple-50 text-purple-700 border-purple-200', card: 'bg-purple-50 border-purple-200', head: 'bg-purple-100' },
  PRODUCTION:       { label: 'Production',       text: 'text-green-600',   chip: 'bg-green-50 text-green-700 border-green-200', card: 'bg-green-50 border-green-200', head: 'bg-green-100' },
  CREATIVE_LEAD:    { label: 'Creative Lead',    text: 'text-pink-600',    chip: 'bg-pink-50 text-pink-700 border-pink-200', card: 'bg-pink-50 border-pink-200', head: 'bg-pink-100' },
  GRAPHIC_DESIGNER: { label: 'Graphic Designer', text: 'text-orange-600',  chip: 'bg-orange-50 text-orange-700 border-orange-200', card: 'bg-orange-50 border-orange-200', head: 'bg-orange-100' },
  STAGE_DESIGNER:   { label: 'Stage Designer',   text: 'text-amber-600',   chip: 'bg-amber-50 text-amber-700 border-amber-200', card: 'bg-amber-50 border-amber-200', head: 'bg-amber-100' },
  MOTION_GRAPHICS:  { label: 'Motion Graphics',  text: 'text-cyan-600',    chip: 'bg-cyan-50 text-cyan-700 border-cyan-200', card: 'bg-cyan-50 border-cyan-200', head: 'bg-cyan-100' },
  CONTENT_CREATOR:  { label: 'Content Creator',  text: 'text-rose-600',    chip: 'bg-rose-50 text-rose-700 border-rose-200', card: 'bg-rose-50 border-rose-200', head: 'bg-rose-100' },
  EDITOR:           { label: 'Editor',           text: 'text-indigo-600',  chip: 'bg-indigo-50 text-indigo-700 border-indigo-200', card: 'bg-indigo-50 border-indigo-200', head: 'bg-indigo-100' },
  FINANCE:          { label: 'Finance',          text: 'text-teal-600',    chip: 'bg-teal-50 text-teal-700 border-teal-200', card: 'bg-teal-50 border-teal-200', head: 'bg-teal-100' },
  FINANCE_STAFF:    { label: 'Finance',          text: 'text-teal-600',    chip: 'bg-teal-50 text-teal-700 border-teal-200', card: 'bg-teal-50 border-teal-200', head: 'bg-teal-100' },
  INTERNSHIP:       { label: 'Internship',       text: 'text-gray-500',    chip: 'bg-gray-100 text-gray-600 border-gray-200', card: 'bg-gray-50 border-gray-200', head: 'bg-gray-100' },
  MEMBER:           { label: 'Staf',             text: 'text-stone-600',   chip: 'bg-stone-50 text-stone-700 border-stone-200', card: 'bg-stone-50 border-stone-200', head: 'bg-stone-100' },
}

/** { label, text, chip, card, head } untuk satu jabatan; null bila role tidak dikenal. */
export function roleStyle(role) {
  return ROLE_STYLE[role] || null
}

/**
 * Kelompok untuk tab Tim (detail project), dengan urutan yang sama seperti sortProjectTeam:
 * semua anggota Creative, termasuk Creative Director, jadi satu kelompok paling bawah.
 */
export function groupProjectTeam(users = []) {
  const groups = new Map()
  for (const u of sortProjectTeam(users)) {
    const creative = projectTeamRank(u) >= 100
    const key = creative ? 'KREATIF' : teamGroupKey(u)
    const label = TEAM_ROLE_GROUPS.find(g => g.key === key).label
    if (!groups.has(key)) groups.set(key, { key, label, users: [] })
    groups.get(key).users.push(u)
  }
  return [...groups.values()]
}
