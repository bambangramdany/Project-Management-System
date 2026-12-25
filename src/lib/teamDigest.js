/**
 * Ringkasan pagi beban kerja tim (cron pagi). Format WhatsApp: *teks* = tebal.
 *
 *   - Direktur Event (David) & PM Event (Wulan, Irham): pesan pembuka + satu pesan per tim
 *     PM → PO → Production → Magang (PM juga mendapat "Beban kamu hari ini").
 *   - Leader tim informal (Putra: PO, Doddi: Production): beban sendiri + pekerjaan timnya.
 *   - Koordinator Creative (Fakhril): per kelompok 2D → 3D → Motion (lihat creativeNotify).
 *   - Direktur Finance & HRGA (Anung) dan Direktur PH (Gunadarma): lihat DIVISION_DIGESTS.
 *
 * Semua daftar diurutkan mengikuti urutan kelompok, lalu urutan orang di kelompok,
 * lalu pekerjaan paling mendesak. "Pekerjaan aktif" = task project belum selesai +
 * tugas pribadi sekali jalan / harian berkategori.
 */
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { markAway } from '@/lib/absence'
import { todayWIBStr } from '@/lib/holidays'

export const BLOCKED_LABEL = { DELAYED: 'Terlambat', HOLD: 'Hold', PROBLEM: 'Bermasalah' }

// Bukan anggota tim pelaksana: Owner, Direktur & akun sistem tidak ikut dihitung
export const EXCLUDED_ROLES = ['OWNER', 'DIRECTOR']
export const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

/** Penanda orang yang cuti/ganti hari di daftar tim (jenis izinnya tidak ditulis). */
export const AWAY_TAG = ' · cuti/ganti hari'

export const EVENT_GROUPS = [
  { label: 'PM', roles: ['PROJECT_MANAGER', 'PRODUCER'] },
  { label: 'PO', roles: ['PROJECT_OFFICER'] },
  { label: 'Production', roles: ['PRODUCTION'] },
  { label: 'Magang', roles: ['INTERNSHIP'] },
  { label: 'Lainnya', roles: null },
]

/**
 * Tim informal untuk pesan leader (ditetapkan manajemen; bisa beda dari jabatan di sistem —
 * Eca tercatat Magang tetapi sehari-hari membantu PO). Nama dicocokkan dengan nama user.
 */
export const EVENT_TEAMS = [
  { title: 'Project Officer', leader: 'Putra', members: ['Putra', 'Boni', 'Eca'] },
  { title: 'Production', leader: 'Doddi', members: ['Doddi', 'Reghy'] },
]

export const ymdWIB = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
const fmtShort = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
function addDays(ymd, n) { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

/** Pekerjaan aktif. `title` = "Judul (Nama Project)". */
export async function loadOpenItems(userIds) {
  if (!userIds.length) return []
  const latest = { orderBy: { date: 'desc' }, take: 1, select: { status: true, note: true } }
  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: { in: userIds }, status: { not: 'DONE' } },
      select: { title: true, dueDate: true, assigneeId: true, project: { select: { name: true } }, progressUpdates: latest },
    }),
    prisma.personalTask.findMany({
      where: { userId: { in: userIds }, status: { not: 'DONE' }, OR: [{ timing: null }, { timing: 'daily', categoryGroup: { not: null } }] },
      select: { title: true, dueDate: true, userId: true, projectName: true, project: { select: { name: true } }, progressUpdates: latest },
    }),
  ])
  const withProject = (title, projectName) => (projectName ? `${title} (${projectName})` : title)
  return [
    ...tasks.map(t => ({ who: t.assigneeId, title: withProject(t.title, t.project?.name), due: t.dueDate, last: t.progressUpdates[0] })),
    ...personal.map(t => ({ who: t.userId, title: withProject(t.title, t.project?.name || t.projectName), due: t.dueDate, last: t.progressUpdates[0] })),
  ]
}

export function personStats(items, userId, todayWIB) {
  const mine = items.filter(i => i.who === userId)
  const weekEnd = addDays(todayWIB, 7)
  return {
    active: mine.length,
    overdue: mine.filter(i => i.due && ymdWIB(i.due) < todayWIB).length,
    dueToday: mine.filter(i => ymdWIB(i.due) === todayWIB).length,
    dueWeek: mine.filter(i => { const d = ymdWIB(i.due); return d && d >= todayWIB && d <= weekEnd }).length,
    blocked: mine.filter(i => i.last && BLOCKED_LABEL[i.last.status]).length,
  }
}

/**
 * Kelompokkan per jabatan sesuai `defs` (urutan kelompok = urutan defs).
 * Orang di dalam kelompok: urutan `order` (nama) dulu, sisanya abjad.
 */
export function groupByRole(members, defs, { order = [], only } = {}) {
  const rank = m => { const i = order.findIndex(n => same(n, m.name)); return i < 0 ? 999 : i }
  const known = defs.flatMap(d => d.roles || [])
  return defs
    .filter(d => !only || only.includes(d.label))
    .map(d => ({
      label: d.label,
      people: members
        .filter(m => (d.roles ? d.roles.includes(m.role) : !known.includes(m.role)))
        .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
    }))
    .filter(g => g.people.length)
}

/**
 * Kelompokkan per NAMA (untuk tim yang jabatannya di sistem tidak mencerminkan
 * pembagian kerja). `names`: urutan tampil; tiap entri boleh berupa daftar alias.
 * Yang tidak tercantum masuk "Lainnya" (mis. karyawan baru), kecuali ada di `skip`.
 */
export function groupByName(members, defs, { skip = [] } = {}) {
  const matches = (alias, m) => [].concat(alias).some(n => same(n, m.name))
  const used = new Set()
  const groups = defs.map(d => ({
    label: d.label,
    people: d.names.map(a => members.find(m => !used.has(m.id) && matches(a, m))).filter(Boolean).map(m => (used.add(m.id), m)),
  }))
  const rest = members.filter(m => !used.has(m.id) && !skip.some(n => same(n, m.name)))
    .sort((a, b) => a.name.localeCompare(b.name))
  return [...groups, { label: 'Lainnya', people: rest }].filter(g => g.people.length)
}

const byUrgency = (a, b) => (ymdWIB(a.due) || '9999').localeCompare(ymdWIB(b.due) || '9999')

/** Pekerjaan diurutkan mengikuti urutan orang (kelompok → orang), lalu paling mendesak. */
function orderedItems(items, people) {
  return people.flatMap(p => items.filter(i => i.who === p.id).sort(byUrgency))
}

function flagsText(s, { withToday = false } = {}) {
  return [s.overdue && `${s.overdue} telat`, withToday && s.dueToday && `${s.dueToday} deadline hari ini`, s.blocked && `${s.blocked} tertahan`]
    .filter(Boolean).join(', ')
}

function itemTags(i, todayWIB) {
  const d = ymdWIB(i.due)
  const tags = []
  if (i.last && BLOCKED_LABEL[i.last.status]) tags.push(BLOCKED_LABEL[i.last.status])
  if (d && d < todayWIB) tags.push(`telat, deadline ${fmtShort(d)}`)
  else if (d === todayWIB) tags.push('deadline hari ini')
  else if (d) tags.push(`deadline ${fmtShort(d)}`)
  return tags.join(', ')
}

const capList = (arr, f, n = 10) => arr.slice(0, n).map(f).join('\n') + (arr.length > n ? `\n…dan ${arr.length - n} lagi` : '')

/**
 * Daftar dikelompokkan per orang (nama ditulis sekali, bernomor), urutan mengikuti `arr`:
 *   1. Doddi
 *   • Survey Venue (Midea)
 *
 *   2. Reghy
 *   • ...
 * `f(item)` = teks pekerjaan tanpa nama. Maks. `n` pekerjaan per orang.
 */
export function listByPerson(arr, nameOf, f, n = 8) {
  const order = [...new Set(arr.map(i => i.who))]
  return order.map((who, k) => {
    const mine = arr.filter(i => i.who === who)
    return `${k + 1}. ${nameOf[who]}\n${capList(mine, i => `• ${f(i)}`, n)}`
  }).join('\n\n')
}

/**
 * Ringkasan untuk Direktur / Koordinator: angka per orang per kelompok + daftar perhatian.
 * Dipakai untuk tim Event (David) dan tim Creative (Fakhril).
 */
export function formatTeamSummary({ groups, items, todayWIB, nameOf, countLabel = 'Pekerjaan aktif per orang:', idleLabel = 'Belum ada pekerjaan aktif', idleNote = null, zeroNote = null, selfId = null, byPerson = false, hide = [] }) {
  const people = groups.flatMap(g => g.people)
  const perGroup = groups.map(g => `*${g.label}*\n` + g.people.map(p => {
    const s = personStats(items, p.id, todayWIB)
    const f = flagsText(s)
    return `- ${p.name} ${s.active}${f ? ` (${f})` : !s.active && zeroNote && !p.away ? ` (${zeroNote})` : ''}${p.away ? AWAY_TAG : ''}`
  }).join('\n')).join('\n\n')
  const all = orderedItems(items, people)
  const line = i => `• ${nameOf[i.who]}: ${i.title}`
  // byPerson: nama ditulis sekali per orang (pesan per tim Event)
  const list = (arr, suffix = () => '') => byPerson
    ? listByPerson(arr, nameOf, i => `${i.title}${suffix(i)}`)
    : capList(arr, i => `${line(i)}${suffix(i)}`)
  const overdue = all.filter(i => i.due && ymdWIB(i.due) < todayWIB)
  const dueToday = all.filter(i => ymdWIB(i.due) === todayWIB)
  const blocked = all.filter(i => i.last && BLOCKED_LABEL[i.last.status])
  const busy = new Set(all.map(i => i.who))
  // `selfId`: penerima tidak diminta mengecek dirinya sendiri
  const idle = people.filter(p => !busy.has(p.id) && p.id !== selfId && !p.away).map(p => `- ${p.name}`)
  const show = k => !hide.includes(k) // bagian yang dihilangkan di halaman Notifikasi WA
  return [
    `${countLabel}\n${perGroup}`,
    show('overdue') && overdue.length ? `⚠️ *Lewat deadline (${overdue.length}):*\n${list(overdue)}` : null,
    show('dueToday') && dueToday.length ? `📅 *Deadline hari ini (${dueToday.length}):*\n${list(dueToday)}` : null,
    show('blocked') && blocked.length ? `⛔ *Tertahan (${blocked.length}):*\n${list(blocked, i => ` — ${BLOCKED_LABEL[i.last.status]}${i.last.note ? `: ${i.last.note}` : ''}`)}` : null,
    show('idle') && idle.length ? `💤 *${idleLabel}:*\n${idle.join('\n')}${idleNote ? `\n${idleNote}` : ''}` : null,
  ].filter(Boolean).join('\n\n')
}

/** Rincian satu orang: "- Nama: N aktif (...)" + pekerjaan (untuk PM & leader). */
function personBlock(p, items, todayWIB, maxItems) {
  const s = personStats(items, p.id, todayWIB)
  const f = flagsText(s, { withToday: true })
  const mine = items.filter(i => i.who === p.id).sort(byUrgency)
  const lines = mine.slice(0, maxItems).map(i => { const t = itemTags(i, todayWIB); return `   • ${i.title}${t ? ` — ${t}` : ''}` })
  if (mine.length > maxItems) lines.push(`   …dan ${mine.length - maxItems} lagi`)
  return [`- ${p.name}: ${s.active} aktif${f ? ` (${f})` : ''}${p.away ? AWAY_TAG : ''}`, ...lines].join('\n')
}

function freestLine(everyone, items, todayWIB) {
  const people = everyone.filter(p => !p.away)
  if (!people.length) return null
  const all = people.map(p => ({ p, s: personStats(items, p.id, todayWIB) }))
  const min = Math.min(...all.map(x => x.s.active))
  return `✅ *Paling longgar saat ini:* ${all.filter(x => x.s.active === min).map(x => x.p.name).join(', ')} (${min} pekerjaan aktif)`
}

/**
 * "Beban kamu hari ini" + saran. Delegasi bila bebanku ≥ rata-rata tim + 2 dan ada yang ≥ 2
 * lebih ringan; bantu bila ada anggota ≥ 2 lebih padat dariku (min. 3 aktif).
 */
export function formatPersonalSection({ me, team, items, todayWIB }) {
  const mine = personStats(items, me.id, todayWIB)
  const f = flagsText(mine, { withToday: true })
  const list = items.filter(i => i.who === me.id).sort(byUrgency)
  const lines = list.slice(0, 8).map(i => { const t = itemTags(i, todayWIB); return `• ${i.title}${t ? ` — ${t}` : ''}` })
  if (list.length > 8) lines.push(`…dan ${list.length - 8} lagi`)
  const head = `👤 *Beban kamu hari ini: ${mine.active} aktif${f ? ` (${f})` : ''}*`
  const others = team.filter(p => p.id !== me.id && !p.away).map(p => ({ p, s: personStats(items, p.id, todayWIB) }))
  let tip = null
  if (others.length) {
    const avg = others.reduce((n, x) => n + x.s.active, 0) / others.length
    const freest = [...others].sort((a, b) => a.s.active - b.s.active)[0]
    const busiest = [...others].sort((a, b) => b.s.active - a.s.active || b.s.overdue - a.s.overdue)[0]
    if (mine.active >= avg + 2 && freest.s.active <= mine.active - 2) {
      tip = `💡 Bebanmu (${mine.active}) di atas rata-rata anggota tim lainnya (${avg.toLocaleString('id-ID', { maximumFractionDigits: 1 })}). Pertimbangkan mendelegasikan sebagian ke ${freest.p.name} (${freest.s.active} aktif).`
    } else if (busiest.s.active >= mine.active + 2 && busiest.s.active >= 3) {
      const ex = flagsText(busiest.s)
      tip = `💡 ${busiest.p.name} sedang padat (${busiest.s.active} aktif${ex ? `, ${ex}` : ''}). Kamu bisa membantu ambil alih sementara, lalu kembalikan setelah bebannya turun.`
    }
  }
  return [head, ...lines, tip].filter(Boolean).join('\n')
}

/** Pesan leader tim informal: beban sendiri + pekerjaan anggota tim. */
export function formatLeaderDigest({ team, leader, people, items, todayWIB }) {
  const total = people.reduce((n, p) => n + personStats(items, p.id, todayWIB).active, 0)
  const others = people.filter(p => p.id !== leader.id)
  return [
    formatPersonalSection({ me: leader, team: people, items, todayWIB }),
    `*Tim ${team.title}: ${total} pekerjaan aktif*\n${others.map(p => personBlock(p, items, todayWIB, 8)).join('\n\n')}`,
    freestLine(people, items, todayWIB),
  ].filter(Boolean).join('\n\n')
}

export const waBold = title => `*${String(title).toUpperCase()}*`

/** Karyawan aktif; `away` = sedang cuti/ganti hari hari ini (data HRD). */
export async function activeUsers(where) {
  const users = await prisma.user.findMany({ where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS }, ...where }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } })
  return markAway(users, todayWIBStr())
}

/**
 * Susun semua pesan tim Event (tanpa mengirim) — dipakai pengiriman & pratinjau.
 *   - Direktur (David) & PM (Wulan, Irham): dipecah per tim (buildEventMorningSplit);
 *     PM juga mendapat "Beban kamu hari ini" di pesan pembuka.
 *   - Leader tim informal (Putra, Doddi): satu pesan seperti sebelumnya.
 */
export function buildEventMessages({ directors, pms, members, items, todayWIB, hide = [] }) {
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))
  const out = []
  const groups = groupByRole(members, EVENT_GROUPS)
  directors.forEach(d => buildEventMorningSplit({ groups, items, todayWIB, nameOf, selfId: d.id, hide })
    .forEach(m => out.push({ kind: 'director', userId: d.id, type: 'TEAM_DIGEST', ...m })))

  const executors = groupByRole(members, EVENT_GROUPS, { only: ['PO', 'Production', 'Magang'] }).flatMap(g => g.people)
  pms.forEach(pm => buildEventMorningSplit({
    groups, items, todayWIB, nameOf, selfId: pm.id, hide,
    personal: formatPersonalSection({ me: pm, team: [pm, ...executors], items, todayWIB }),
  }).forEach(m => out.push({ kind: 'pm', userId: pm.id, type: 'TEAM_DIGEST', ...m })))

  for (const team of EVENT_TEAMS) {
    const leader = members.find(m => same(m.name, team.leader))
    const people = team.members.map(n => members.find(m => same(m.name, n))).filter(Boolean)
    if (!leader || !people.length) continue
    const title = `Kapasitas tim ${team.title} hari ini`
    out.push({ kind: 'leader', userId: leader.id, type: 'TEAM_CAPACITY', title, waTitle: waBold(title), link: '/my-tasks', message: formatLeaderDigest({ team, leader, people, items, todayWIB }) })
  }
  return out
}

/** Penerima tambahan dari halaman Notifikasi WA: yang masih aktif dan belum menjadi penerima. */
export async function addedUsers(ids, current = []) {
  const extra = ids.filter(id => !current.some(u => u.id === id))
  return extra.length ? activeUsers({ id: { in: extra } }) : []
}

/** Pesan untuk Direktur Event + PM Event + leader tim informal. `group` = kelompok penerima di waPersonalDefs. */
export async function eventTeamDigests(todayWIB, { add = [], hide = [] } = {}) {
  const [directors, pms, members] = await Promise.all([
    activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
    activeUsers({ role: 'PROJECT_MANAGER', divisi: 'EVENT' }),
    activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
  ])
  if (!members.length) return []
  const extra = await addedUsers(add, [...directors, ...pms])
  const items = await loadOpenItems(members.map(m => m.id))
  return buildEventMessages({ directors: [...directors, ...extra], pms, members, items, todayWIB, hide })
    .map(({ kind, ...m }) => ({ ...m, group: kind === 'leader' ? 'leaders' : 'event' }))
}

/**
 * Ringkasan per divisi untuk Direktur divisinya (pembagian per nama, urutan sesuai daftar).
 *   - FINANCE_HRGA → Anung: Antoni, Bima, Henri. Sutrisna (Office Boy) tidak wajib mengisi tugas.
 *   - PH → Gunadarma: Bastya, lalu Jamal. Bastya & Jamal juga saling menerima beban kerja satu sama lain.
 */
export const DIVISION_DIGESTS = {
  finance: {
    divisi: 'FINANCE_HRGA', title: 'Ringkasan pagi tim Finance & HRGA',
    groups: [{ label: 'Finance & HRGA', names: ['Antoni', 'Bima', 'Henri'] }], skip: ['Sutrisna'],
  },
  ph: {
    divisi: 'PH', title: 'Ringkasan pagi tim PH',
    groups: [{ label: 'PM', names: ['Bastya'] }, { label: 'Producer', names: ['Jamal'] }], skip: [],
    // Bastya & Jamal saling menerima beban kerja satu sama lain agar bisa saling back up
    peers: { title: 'Beban kerja tim PH hari ini' },
  },
}

export function buildDivisionDigest(key, { members, items, todayWIB, hide = [] }) {
  const cfg = DIVISION_DIGESTS[key]
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))
  const groups = groupByName(members, cfg.groups, { skip: cfg.skip })
  return {
    type: 'TEAM_DIGEST', title: cfg.title, waTitle: waBold(cfg.title), link: '/workload',
    message: formatTeamSummary({ groups, items, todayWIB, nameOf, countLabel: 'Tugas aktif per orang:', idleLabel: 'Belum ada tugas aktif', hide }),
  }
}

/** Pesan antar-rekan: beban sendiri + beban rekan setim (urutan sesuai daftar nama). */
export function buildPeerMessages(key, { members, items, todayWIB }) {
  const cfg = DIVISION_DIGESTS[key]
  if (!cfg.peers) return []
  const people = groupByName(members, cfg.groups, { skip: cfg.skip }).flatMap(g => g.people)
  if (people.length < 2) return []
  const title = cfg.peers.title
  return people.map(me => ({
    userId: me.id, type: 'TEAM_CAPACITY', title, waTitle: waBold(title), link: '/my-tasks',
    message: [
      formatPersonalSection({ me, team: people, items, todayWIB }),
      `*Beban rekan kamu:*\n${people.filter(p => p.id !== me.id).map(p => personBlock(p, items, todayWIB, 8)).join('\n\n')}`,
    ].join('\n\n'),
  }))
}

export async function divisionDigests(key, todayWIB, { add = [], hide = [] } = {}) {
  const cfg = DIVISION_DIGESTS[key]
  const [directors, all] = await Promise.all([
    activeUsers({ role: 'DIRECTOR', divisi: cfg.divisi }),
    activeUsers({ divisi: cfg.divisi, role: { notIn: EXCLUDED_ROLES } }),
  ])
  const members = all.filter(m => !cfg.skip.some(n => same(n, m.name)))
  const recipients = [...directors, ...await addedUsers(add, directors)]
  if (!recipients.length || !members.length) return []
  const items = await loadOpenItems(members.map(m => m.id))
  const msg = buildDivisionDigest(key, { members, items, todayWIB, hide })
  return [
    ...recipients.map(d => ({ userId: d.id, ...msg, group: key })),
    ...buildPeerMessages(key, { members, items, todayWIB }).map(m => ({ ...m, group: 'peers' })),
  ]
}

export const ZERO_NOTE = 'tidak ada pekerjaan'
export const IDLE_CHECK_NOTE = 'Mohon dicek ke yang bersangkutan: belum update tugas?'

/**
 * Ringkasan pagi tim Event dipecah per tim (untuk David, Wulan, Irham): 1 pesan pembuka
 * (rekap check-in disisipkan lewat `decorate`/`topSection`, beban pribadi PM, angka per tim)
 * lalu 1 pesan per tim — tim tanpa pekerjaan tetap dikirim agar bisa dicek.
 *   `personal`: bagian "Beban kamu hari ini" (PM). `selfId`: penerima (tidak dicek dirinya).
 */
export function buildEventMorningSplit({ groups, items, todayWIB, nameOf, topSection = null, personal = null, selfId = null, hide = [] }) {
  const stats = g => g.people.reduce((a, p) => {
    const s = personStats(items, p.id, todayWIB)
    return { active: a.active + s.active, overdue: a.overdue + s.overdue, blocked: a.blocked + s.blocked }
  }, { active: 0, overdue: 0, blocked: 0 })
  const lines = groups.map(g => {
    const s = stats(g)
    const f = [s.overdue && `${s.overdue} telat`, s.blocked && `${s.blocked} tertahan`].filter(Boolean).join(', ')
    return `- ${g.label}: ${s.active} aktif${f ? ` (${f})` : !s.active ? ` (${ZERO_NOTE})` : ''}`
  })
  const title = 'Ringkasan pagi tim Event'
  const overview = {
    title, waTitle: waBold(title), link: '/workload',
    message: [topSection, personal, `Pekerjaan aktif per tim:\n${lines.join('\n')}`,
      `Rincian ${groups.map(g => g.label).join(', ')} menyusul di pesan berikutnya.`].filter(Boolean).join('\n\n'),
  }
  const sections = groups.map(g => {
    const t = `Ringkasan pagi Event — ${g.label}`
    const body = formatTeamSummary({ groups: [g], items, todayWIB, nameOf, zeroNote: ZERO_NOTE, idleNote: IDLE_CHECK_NOTE, selfId, byPerson: true, hide })
      .replace(/^Pekerjaan aktif per orang:\n\*[^*\n]+\*\n/, 'Pekerjaan aktif per orang:\n')
    return { title: t, waTitle: waBold(t), link: '/workload', message: body }
  })
  return [overview, ...sections]
}

/**
 * Kirim beberapa pesan berurutan per penerima (urutan WA terjaga). Jeda antar-pesan diatur
 * antrean WA cron (startWaPacing di notify).
 */
export async function sendInOrder(messages) {
  const byUser = new Map()
  for (const m of messages) { if (!byUser.has(m.userId)) byUser.set(m.userId, []); byUser.get(m.userId).push(m) }
  await Promise.all([...byUser.values()].map(async list => {
    for (const m of list) await notifyUser(m)
  }))
}
