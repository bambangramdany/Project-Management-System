/**
 * Ringkasan pagi beban kerja tim (dikirim lewat cron pagi, satu pesan WA per penerima).
 *
 *   - Direktur Event (David): tim Event per kelompok — PM, PO, Production, Magang —
 *     jumlah pekerjaan per orang + lewat deadline / deadline hari ini / tertahan.
 *   - PM Event (Wulan, Irham): kapasitas tim PO, Production & Magang, dirinci per orang
 *     beserta nama project, diurutkan dari yang paling longgar.
 *   - Leader informal tim (Putra untuk PO, Doddi untuk Production): kapasitas & daftar
 *     pekerjaan anggota timnya hari itu.
 *   - PM & leader juga melihat "Beban kamu hari ini" + saran: delegasikan bila bebannya
 *     jauh di atas rata-rata tim, atau bantu ambil alih bila ada anggota yang jauh lebih padat.
 *
 * "Pekerjaan aktif" = task project yang belum selesai + tugas pribadi sekali jalan /
 * harian berkategori.
 */
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'

export const BLOCKED_LABEL = { DELAYED: 'Terlambat', HOLD: 'Hold', PROBLEM: 'Bermasalah' }

// Bukan anggota tim pelaksana: Owner & akun sistem tidak ikut dihitung di laporan mana pun
export const EXCLUDED_ROLES = ['OWNER', 'DIRECTOR']
export const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

/**
 * Tim informal Event (ditetapkan manajemen, tidak selalu sama dengan jabatan di sistem —
 * mis. Eca tercatat Magang tetapi bagian tim PO). Nama dicocokkan dengan nama user
 * (tanpa beda huruf besar/kecil). Ubah di sini bila susunan tim berubah.
 */
export const EVENT_TEAMS = [
  { label: 'PO', title: 'Project Officer', leader: 'Putra', members: ['Putra', 'Boni', 'Eca'] },
  { label: 'Production', title: 'Production', leader: 'Doddi', members: ['Doddi', 'Reghy'] },
]

const ROLE_GROUPS = [
  { label: 'PM', roles: ['PROJECT_MANAGER', 'PRODUCER'] },
  { label: 'PO', roles: ['PROJECT_OFFICER'] },
  { label: 'Production', roles: ['PRODUCTION'] },
  { label: 'Magang', roles: ['INTERNSHIP'] },
  { label: 'Lainnya', roles: null },
]

export const ymdWIB = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
const fmtShort = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()

function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}

/** Pekerjaan aktif untuk daftar user. `title` sudah memuat nama project. */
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
  const withProject = (title, projectName) => (projectName ? `${title} — ${projectName}` : title)
  return [
    ...tasks.map(t => ({ who: t.assigneeId, title: withProject(t.title, t.project?.name), due: t.dueDate, last: t.progressUpdates[0] })),
    ...personal.map(t => ({ who: t.userId, title: withProject(t.title, t.project?.name || t.projectName), due: t.dueDate, last: t.progressUpdates[0] })),
  ]
}

/** Angka per orang. */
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

/** Kelompokkan anggota: tim informal (EVENT_TEAMS) dulu, sisanya per jabatan. */
export function groupMembers(members, allowedLabels) {
  const inTeam = new Set()
  const teamGroups = EVENT_TEAMS.map(t => {
    const people = t.members.map(n => members.find(m => same(m.name, n))).filter(Boolean)
    people.forEach(p => inTeam.add(p.id))
    return { label: t.label, people }
  })
  const rest = members.filter(m => !inTeam.has(m.id))
  const groups = ROLE_GROUPS.map(g => {
    const byRole = rest.filter(m => (g.roles ? g.roles.includes(m.role) : !ROLE_GROUPS.some(x => x.roles && x.roles.includes(m.role))))
    const team = teamGroups.find(t => t.label === g.label)
    return { label: g.label, people: [...(team?.people || []), ...byRole] }
  })
  return groups.filter(g => g.people.length && (!allowedLabels || allowedLabels.includes(g.label)))
}

const cap = (arr, f, n = 8) => arr.slice(0, n).map(f).join('\n') + (arr.length > n ? `\n…dan ${arr.length - n} lagi` : '')

/** Satu baris pekerjaan: judul — project (deadline / status). */
function itemLine(i, todayWIB) {
  const d = ymdWIB(i.due)
  const tags = []
  if (i.last && BLOCKED_LABEL[i.last.status]) tags.push(BLOCKED_LABEL[i.last.status])
  if (d && d < todayWIB) tags.push(`telat, deadline ${fmtShort(d)}`)
  else if (d === todayWIB) tags.push('deadline hari ini')
  else if (d) tags.push(`deadline ${fmtShort(d)}`)
  return `${i.title}${tags.length ? ` (${tags.join(', ')})` : ''}`
}

/** Urutan pekerjaan: telat → hari ini → deadline terdekat → tanpa deadline. */
function byUrgency(a, b) {
  const da = ymdWIB(a.due) || '9999', db = ymdWIB(b.due) || '9999'
  return da.localeCompare(db)
}

/** Pesan untuk Direktur: per kelompok + daftar yang perlu perhatian. */
export function formatDirectorDigest({ groups, items, todayWIB, nameOf }) {
  const perGroup = groups.map(g => `${g.label}: ` + g.people.map(p => {
    const s = personStats(items, p.id, todayWIB)
    const flags = [s.overdue && `${s.overdue} telat`, s.blocked && `${s.blocked} tertahan`].filter(Boolean).join(', ')
    return `${p.name} ${s.active}${flags ? ` (${flags})` : ''}`
  }).join(' · '))
  const ids = new Set(groups.flatMap(g => g.people.map(p => p.id)))
  const mine = items.filter(i => ids.has(i.who))
  const line = i => `• ${nameOf[i.who]}: ${i.title}`
  const overdue = mine.filter(i => i.due && ymdWIB(i.due) < todayWIB).sort(byUrgency)
  const dueToday = mine.filter(i => ymdWIB(i.due) === todayWIB)
  const blocked = mine.filter(i => i.last && BLOCKED_LABEL[i.last.status])
  const busy = new Set(mine.map(i => i.who))
  const idle = groups.flatMap(g => g.people).filter(p => !busy.has(p.id)).map(p => p.name)
  return [
    `Pekerjaan aktif per orang:\n${perGroup.join('\n')}`,
    overdue.length ? `⚠️ Lewat deadline (${overdue.length}):\n${cap(overdue, line)}` : null,
    dueToday.length ? `📅 Deadline hari ini (${dueToday.length}):\n${cap(dueToday, line)}` : null,
    blocked.length ? `⛔ Tertahan (${blocked.length}):\n${cap(blocked, i => `${line(i)} — ${BLOCKED_LABEL[i.last.status]}${i.last.note ? `: ${i.last.note}` : ''}`)}` : null,
    idle.length ? `💤 Belum ada pekerjaan aktif: ${idle.join(', ')}` : null,
  ].filter(Boolean).join('\n\n')
}

/** Rincian per orang (untuk PM & leader tim). */
function personBlock(p, items, todayWIB, maxItems) {
  const s = personStats(items, p.id, todayWIB)
  const flags = [s.overdue && `${s.overdue} telat`, s.dueToday && `${s.dueToday} deadline hari ini`, s.blocked && `${s.blocked} tertahan`].filter(Boolean).join(', ')
  const mine = items.filter(i => i.who === p.id).sort(byUrgency)
  const head = `• ${p.name}: ${s.active} aktif${flags ? ` (${flags})` : ''}`
  if (!mine.length) return head
  const lines = mine.slice(0, maxItems).map(i => `   – ${itemLine(i, todayWIB)}`)
  if (mine.length > maxItems) lines.push(`   …dan ${mine.length - maxItems} lagi`)
  return [head, ...lines].join('\n')
}

function freestLine(people, items, todayWIB) {
  if (!people.length) return null
  const all = people.map(p => ({ p, s: personStats(items, p.id, todayWIB) }))
  const min = Math.min(...all.map(x => x.s.active))
  return `✅ Paling longgar saat ini: ${all.filter(x => x.s.active === min).map(x => x.p.name).join(', ')} (${min} pekerjaan aktif)`
}

/**
 * "Beban kamu hari ini" + saran delegasi / bantu ambil alih.
 * Ambang (agar saran tidak muncul untuk beda tipis): delegasi bila bebanku ≥ rata-rata tim + 2
 * dan ada yang ≥ 2 lebih ringan; bantu bila ada anggota ≥ 2 lebih padat dariku (min. 3 aktif).
 */
export function formatPersonalSection({ me, team, items, todayWIB }) {
  const mine = personStats(items, me.id, todayWIB)
  const others = team.filter(p => p.id !== me.id).map(p => ({ p, s: personStats(items, p.id, todayWIB) }))
  const block = personBlock(me, items, todayWIB, 8).replace(/^• [^:]+:/, '👤 Beban kamu hari ini:')
  if (!others.length) return block
  const avg = others.reduce((n, x) => n + x.s.active, 0) / others.length
  const freest = [...others].sort((a, b) => a.s.active - b.s.active)[0]
  const busiest = [...others].sort((a, b) => b.s.active - a.s.active || b.s.overdue - a.s.overdue)[0]
  let tip = null
  if (mine.active >= avg + 2 && freest.s.active <= mine.active - 2) {
    tip = `💡 Bebanmu (${mine.active}) di atas rata-rata tim (${avg.toFixed(1)}). Pertimbangkan mendelegasikan sebagian ke ${freest.p.name} (${freest.s.active} aktif).`
  } else if (busiest.s.active >= mine.active + 2 && busiest.s.active >= 3) {
    const extra = [busiest.s.overdue && `${busiest.s.overdue} telat`, busiest.s.blocked && `${busiest.s.blocked} tertahan`].filter(Boolean).join(', ')
    tip = `💡 ${busiest.p.name} sedang padat (${busiest.s.active} aktif${extra ? `, ${extra}` : ''}). Kamu bisa membantu ambil alih sementara, lalu kembalikan setelah bebannya turun.`
  }
  return [block, tip].filter(Boolean).join('\n')
}

/** Pesan untuk PM: kapasitas tim pelaksana + nama project, dari yang paling longgar. */
export function formatCapacityDigest({ groups, items, todayWIB }) {
  const sections = groups.map(g => {
    const rows = g.people
      .map(p => ({ p, s: personStats(items, p.id, todayWIB) }))
      .sort((a, b) => a.s.active - b.s.active || a.s.dueWeek - b.s.dueWeek)
      .map(({ p }) => personBlock(p, items, todayWIB, 4))
    return `${g.label}:\n${rows.join('\n')}`
  })
  return [...sections, freestLine(groups.flatMap(g => g.people), items, todayWIB)].filter(Boolean).join('\n\n')
}

/** Pesan untuk leader tim informal: seluruh pekerjaan anggota timnya hari itu. */
export function formatLeaderDigest({ team, leader, people, items, todayWIB }) {
  const total = people.reduce((n, p) => n + personStats(items, p.id, todayWIB).active, 0)
  const others = people.filter(p => p.id !== leader.id)
  return [
    formatPersonalSection({ me: leader, team: people, items, todayWIB }),
    `Tim ${team.title}: ${total} pekerjaan aktif`,
    others.map(p => personBlock(p, items, todayWIB, 8)).join('\n\n'),
    freestLine(people, items, todayWIB),
  ].filter(Boolean).join('\n\n')
}

async function activeUsers(where) {
  return prisma.user.findMany({ where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS }, ...where }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } })
}

/** Direktur Event (David) + PM Event (Wulan, Irham) + leader tim informal (Putra, Doddi). */
export async function sendEventTeamDigests(todayWIB) {
  const [directors, pms, members] = await Promise.all([
    activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
    activeUsers({ role: 'PROJECT_MANAGER', divisi: 'EVENT' }),
    activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
  ])
  if (!members.length) return { director: 0, pm: 0, leaders: 0 }
  const items = await loadOpenItems(members.map(m => m.id))
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))

  const dirMessage = formatDirectorDigest({ groups: groupMembers(members), items, todayWIB, nameOf })
  await Promise.all(directors.map(d => notifyUser({
    userId: d.id, type: 'TEAM_DIGEST', title: 'Ringkasan pagi tim Event', message: dirMessage, link: '/workload',
  })))

  const capGroups = groupMembers(members, ['PO', 'Production', 'Magang'])
  let pmSent = 0
  if (capGroups.length) {
    const capMessage = formatCapacityDigest({ groups: capGroups, items, todayWIB })
    const executors = capGroups.flatMap(g => g.people)
    await Promise.all(pms.map(pm => notifyUser({
      userId: pm.id, type: 'TEAM_CAPACITY', title: 'Kapasitas tim PO & Production hari ini',
      // bagian pribadi: beban PM sendiri dibanding tim pelaksana (calon delegasi)
      message: `${formatPersonalSection({ me: pm, team: [pm, ...executors], items, todayWIB })}\n\n${capMessage}`,
      link: '/workload',
    })))
    pmSent = pms.length
  }

  let leaders = 0
  for (const team of EVENT_TEAMS) {
    const leader = members.find(m => same(m.name, team.leader))
    const people = team.members.map(n => members.find(m => same(m.name, n))).filter(Boolean)
    if (!leader || !people.length) continue
    await notifyUser({
      userId: leader.id, type: 'TEAM_CAPACITY', title: `Kapasitas tim ${team.title} hari ini`,
      message: formatLeaderDigest({ team, leader, people, items, todayWIB }), link: '/my-tasks',
    })
    leaders++
  }
  return { director: directors.length, pm: pmSent, leaders, items: items.length }
}
