// Label project tanpa kode: "Klien - Nama project".
// Bila nama project sudah diawali klien (mis. "Midea - Strategic Town Hall"
// atau "Panorama - Abbott ..."), klien tidak ditulis dua kali.
export function projectLabel(project, clientName) {
  const name = (project?.name || '').trim()
  const client = (clientName ?? project?.client?.name ?? project?.clientName ?? '').trim()
  if (!client) return name
  const n = name.toLowerCase()
  const c = client.toLowerCase()
  if (n.startsWith(c)) return name
  const prefix = name.includes(' - ') ? name.split(' - ')[0].trim().toLowerCase() : ''
  if (prefix && (c.includes(prefix) || prefix.includes(c))) return name
  return `${client} - ${name}`
}

// Urutan pilihan project: yang tanggal event-nya paling dekat di atas,
// makin jauh makin ke bawah; lalu yang belum ada tanggal; lalu yang sudah lewat.
export function sortProjectsByDate(projects = [], now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 3600000)
  const todayStart = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - 7 * 3600000
  const t = d => (d ? new Date(d).getTime() : null)
  const rank = p => {
    const start = t(p.startDate)
    const end = t(p.endDate) ?? start
    if (start == null && end == null) return [1, 0]
    if (end >= todayStart) return [0, start ?? end]
    return [2, -(end ?? start)]
  }
  return projects
    .map((p, i) => ({ p, i, r: rank(p) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i)
    .map(x => x.p)
}
