/**
 * Ringkasan pagi beban kerja tim (dikirim lewat cron pagi, satu pesan WA per penerima).
 *
 *   - Direktur Event (David): tim Event per jabatan — PM, PO, Production, Magang —
 *     jumlah pekerjaan per orang + lewat deadline / deadline hari ini / tertahan.
 *   - PM Event (Wulan, Irham): kapasitas tim PO, Production & Magang — siapa penuh,
 *     siapa longgar untuk diberi tugas.
 *
 * "Pekerjaan aktif" = task project yang belum selesai + tugas pribadi sekali jalan /
 * harian berkategori (sama seperti ringkasan Creative).
 */
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'

export const BLOCKED_LABEL = { DELAYED: 'Terlambat', HOLD: 'Hold', PROBLEM: 'Bermasalah' }

const ROLE_GROUPS = [
  { label: 'PM', roles: ['PROJECT_MANAGER', 'PRODUCER'] },
  { label: 'PO', roles: ['PROJECT_OFFICER'] },
  { label: 'Production', roles: ['PRODUCTION'] },
  { label: 'Magang', roles: ['INTERNSHIP'] },
]

export const ymdWIB = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)

function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}

/** Pekerjaan aktif untuk daftar user. */
export async function loadOpenItems(userIds) {
  if (!userIds.length) return []
  const latest = { orderBy: { date: 'desc' }, take: 1, select: { status: true, note: true } }
  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: { in: userIds }, status: { not: 'DONE' } },
      select: { title: true, dueDate: true, assigneeId: true, project: { select: { code: true } }, progressUpdates: latest },
    }),
    prisma.personalTask.findMany({
      where: { userId: { in: userIds }, status: { not: 'DONE' }, OR: [{ timing: null }, { timing: 'daily', categoryGroup: { not: null } }] },
      select: { title: true, dueDate: true, userId: true, progressUpdates: latest },
    }),
  ])
  return [
    ...tasks.map(t => ({ who: t.assigneeId, title: t.project?.code ? `${t.title} (${t.project.code})` : t.title, due: t.dueDate, last: t.progressUpdates[0] })),
    ...personal.map(t => ({ who: t.userId, title: t.title, due: t.dueDate, last: t.progressUpdates[0] })),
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

function groupMembers(members, allowedLabels) {
  return ROLE_GROUPS
    .filter(g => !allowedLabels || allowedLabels.includes(g.label))
    .map(g => ({ label: g.label, people: members.filter(m => g.roles.includes(m.role)) }))
    .filter(g => g.people.length)
}

const cap = (arr, f, n = 8) => arr.slice(0, n).map(f).join('\n') + (arr.length > n ? `\n…dan ${arr.length - n} lagi` : '')

/** Pesan untuk Direktur: per jabatan + daftar yang perlu perhatian. */
export function formatDirectorDigest({ groups, items, todayWIB, nameOf }) {
  const perGroup = groups.map(g => `${g.label}: ` + g.people.map(p => {
    const s = personStats(items, p.id, todayWIB)
    const flags = [s.overdue && `${s.overdue} telat`, s.blocked && `${s.blocked} tertahan`].filter(Boolean).join(', ')
    return `${p.name} ${s.active}${flags ? ` (${flags})` : ''}`
  }).join(' · '))
  const ids = new Set(groups.flatMap(g => g.people.map(p => p.id)))
  const mine = items.filter(i => ids.has(i.who))
  const line = i => `• ${nameOf[i.who]}: ${i.title}`
  const overdue = mine.filter(i => i.due && ymdWIB(i.due) < todayWIB)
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

/** Pesan untuk PM: kapasitas tim pelaksana, diurutkan dari yang paling longgar. */
export function formatCapacityDigest({ groups, items, todayWIB }) {
  const sections = groups.map(g => {
    const rows = g.people
      .map(p => ({ p, s: personStats(items, p.id, todayWIB) }))
      .sort((a, b) => a.s.active - b.s.active || a.s.dueWeek - b.s.dueWeek)
      .map(({ p, s }) => {
        const extra = [s.dueWeek && `${s.dueWeek} deadline ≤7 hari`, s.overdue && `${s.overdue} telat`, s.blocked && `${s.blocked} tertahan`].filter(Boolean).join(', ')
        return `• ${p.name}: ${s.active} aktif${extra ? ` (${extra})` : ''}`
      })
    return `${g.label}:\n${rows.join('\n')}`
  })
  const all = groups.flatMap(g => g.people.map(p => ({ p, s: personStats(items, p.id, todayWIB) })))
  const minActive = Math.min(...all.map(x => x.s.active))
  const free = all.filter(x => x.s.active === minActive).map(x => x.p.name)
  return [
    ...sections,
    free.length ? `✅ Paling longgar saat ini: ${free.join(', ')} (${minActive} pekerjaan aktif)` : null,
  ].filter(Boolean).join('\n\n')
}

async function activeUsers(where) {
  return prisma.user.findMany({ where: { employeeStatus: 'ACTIVE', ...where }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } })
}

/** Direktur Event (David) + PM Event (Wulan, Irham). */
export async function sendEventTeamDigests(todayWIB) {
  const [directors, pms, members] = await Promise.all([
    activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
    activeUsers({ role: 'PROJECT_MANAGER', divisi: 'EVENT' }),
    activeUsers({ divisi: 'EVENT', role: { not: 'DIRECTOR' } }),
  ])
  if (!members.length) return { director: 0, pm: 0 }
  const items = await loadOpenItems(members.map(m => m.id))
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))

  const dirGroups = groupMembers(members)
  const dirMessage = formatDirectorDigest({ groups: dirGroups, items, todayWIB, nameOf })
  await Promise.all(directors.map(d => notifyUser({
    userId: d.id, type: 'TEAM_DIGEST', title: 'Ringkasan pagi tim Event', message: dirMessage, link: '/workload',
  })))

  const capGroups = groupMembers(members, ['PO', 'Production', 'Magang'])
  let pmSent = 0
  if (capGroups.length) {
    const capMessage = formatCapacityDigest({ groups: capGroups, items, todayWIB })
    await Promise.all(pms.map(pm => notifyUser({
      userId: pm.id, type: 'TEAM_CAPACITY', title: 'Kapasitas tim PO & Production hari ini', message: capMessage, link: '/workload',
    })))
    pmSent = pms.length
  }
  return { director: directors.length, pm: pmSent, items: items.length }
}
