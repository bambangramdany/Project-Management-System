// Kelompok jabatan untuk pemilih Anggota Tim. Urutan di array = urutan tampil.
// Kelompok yang kosong tidak ditampilkan. Internship selalu paling bawah.
export const TEAM_ROLE_GROUPS = [
  { key: 'KREATIF', label: 'Kreatif', roles: ['CREATIVE_LEAD', 'GRAPHIC_DESIGNER', 'STAGE_DESIGNER', 'MOTION_GRAPHICS', 'CONTENT_CREATOR', 'EDITOR'] },
  { key: 'MANAGER', label: 'Manager', roles: ['PROJECT_MANAGER'] },
  { key: 'PRODUCER', label: 'Producer', roles: ['PRODUCER'] },
  { key: 'PRODUCTION', label: 'Production', roles: ['PRODUCTION'] },
  { key: 'PO', label: 'Project Officer', roles: ['PROJECT_OFFICER'] },
  { key: 'DIREKSI', label: 'Direksi', roles: ['OWNER', 'DIRECTOR'] },
  { key: 'FINANCE', label: 'Finance & HRGA', roles: ['FINANCE', 'FINANCE_STAFF'] },
  { key: 'LAINNYA', label: 'Lainnya', roles: [] },
  { key: 'INTERNSHIP', label: 'Internship', roles: ['INTERNSHIP'] },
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
