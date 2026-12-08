/**
 * Notifikasi untuk Koordinator Creative (Direktur Creative — Fakhril).
 *
 *   1. Project Event/PH baru dibuat / masuk Preparation → app + WA
 *   2. PM memberi task langsung ke anggota Creative       → app saja (info)
 *   3. Task anggota Creative jadi Terlambat/Hold/Bermasalah → app + WA (sekali per perubahan status)
 *   4. Ringkasan pagi tim Creative (dipanggil cron pagi)  → WA, satu pesan
 */
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { isCreativeCoordinator } from '@/lib/projectAccess'

const STATUS_LABEL = { DELAYED: 'Terlambat', HOLD: 'Hold', PROBLEM: 'Bermasalah' }
const DIV_LABEL = { EVENT: 'Event', PH: 'PH', CREATIVE: 'Creative', FINANCE_HRGA: 'Finance' }

export async function creativeCoordinatorIds() {
  const users = await prisma.user.findMany({
    where: { role: 'DIRECTOR', divisi: 'CREATIVE', employeeStatus: 'ACTIVE' },
    select: { id: true },
  })
  return users.map(u => u.id)
}

async function notifyCoordinators({ excludeUserId, ...payload }) {
  const ids = (await creativeCoordinatorIds()).filter(id => id !== excludeUserId)
  await Promise.all(ids.map(userId => notifyUser({ userId, ...payload })))
  return ids.length
}

/** 1. Project Event/PH perlu alokasi tim Creative. */
export async function notifyCreativeProject(project, { reason, actorId } = {}) {
  if (!project || !['EVENT', 'PH'].includes(project.division)) return 0
  const title = reason === 'preparation'
    ? `Project masuk Preparation: ${project.code} ${project.name}`
    : `Project baru (${DIV_LABEL[project.division]}): ${project.code} ${project.name}`
  return notifyCoordinators({
    excludeUserId: actorId,
    type: 'CREATIVE_PROJECT',
    title,
    message: 'Cek kebutuhan desain dan bagi tugas ke tim Creative bila diperlukan.',
    link: `/projects/${project.id}`,
  })
}

/** 2. Task diberikan ke anggota Creative oleh orang lain (bukan koordinator). Info saja, tanpa WA. */
export async function notifyCreativeTaskAssigned({ taskTitle, assignee, actor, project }) {
  if (!assignee || assignee.divisi !== 'CREATIVE' || isCreativeCoordinator(actor)) return 0
  return notifyCoordinators({
    excludeUserId: actor?.id,
    type: 'CREATIVE_TASK_ASSIGNED',
    title: `${actor?.name || 'PM'} memberi task ke ${assignee.name}`,
    message: `${taskTitle}${project ? ` — ${project.code} ${project.name}` : ''}`,
    link: project ? `/projects/${project.id}` : '/workload',
    whatsapp: false,
  })
}

/** 3. Task anggota Creative tersendat. */
export async function notifyCreativeBlocked({ user, status, note, itemTitle, project }) {
  if (!user || user.divisi !== 'CREATIVE' || !STATUS_LABEL[status]) return 0
  return notifyCoordinators({
    excludeUserId: user.id,
    type: 'CREATIVE_TASK_BLOCKED',
    title: `${user.name}: ${STATUS_LABEL[status]} — ${itemTitle}`,
    message: `${project ? `${project.code} ${project.name}\n` : ''}Kendala: ${note || '—'}`,
    link: project ? `/projects/${project.id}` : '/my-tasks',
  })
}

/** 4. Ringkasan pagi tim Creative untuk koordinator. */
export async function sendCreativeMorningDigest(todayWIB) {
  const coordinators = await creativeCoordinatorIds()
  if (!coordinators.length) return { sent: 0 }

  const members = await prisma.user.findMany({
    where: { divisi: 'CREATIVE', employeeStatus: 'ACTIVE', role: { not: 'DIRECTOR' } },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  })
  if (!members.length) return { sent: 0 }
  const ids = members.map(m => m.id)
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))

  const latest = { orderBy: { date: 'desc' }, take: 1, select: { status: true, note: true } }
  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: { in: ids }, status: { not: 'DONE' } },
      select: { title: true, dueDate: true, assigneeId: true, project: { select: { code: true } }, progressUpdates: latest },
    }),
    prisma.personalTask.findMany({
      // tugas pribadi sekali jalan / harian yang berkategori (pekerjaan nyata)
      where: { userId: { in: ids }, status: { not: 'DONE' }, OR: [{ timing: null }, { timing: 'daily', categoryGroup: { not: null } }] },
      select: { title: true, dueDate: true, userId: true, progressUpdates: latest },
    }),
  ])
  const items = [
    ...tasks.map(t => ({ who: t.assigneeId, title: t.project?.code ? `${t.title} (${t.project.code})` : t.title, due: t.dueDate, last: t.progressUpdates[0] })),
    ...personal.map(t => ({ who: t.userId, title: t.title, due: t.dueDate, last: t.progressUpdates[0] })),
  ]
  const ymd = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
  const line = i => `• ${nameOf[i.who]}: ${i.title}`
  const dueToday = items.filter(i => ymd(i.due) === todayWIB)
  const overdue = items.filter(i => i.due && ymd(i.due) < todayWIB)
  const blocked = items.filter(i => i.last && STATUS_LABEL[i.last.status])
  const busy = new Set(items.map(i => i.who))
  const idle = members.filter(m => !busy.has(m.id)).map(m => m.name)
  const perPerson = members.map(m => `${m.name} ${items.filter(i => i.who === m.id).length}`).join(' · ')

  const cap = (arr, f) => arr.slice(0, 8).map(f).join('\n') + (arr.length > 8 ? `\n…dan ${arr.length - 8} lagi` : '')
  const sections = [
    `Tugas aktif per orang: ${perPerson}`,
    overdue.length ? `⚠️ Lewat deadline (${overdue.length}):\n${cap(overdue, line)}` : null,
    dueToday.length ? `📅 Deadline hari ini (${dueToday.length}):\n${cap(dueToday, line)}` : null,
    blocked.length ? `⛔ Tertahan (${blocked.length}):\n${cap(blocked, i => `${line(i)} — ${STATUS_LABEL[i.last.status]}${i.last.note ? `: ${i.last.note}` : ''}`)}` : null,
    idle.length ? `💤 Belum ada tugas aktif: ${idle.join(', ')}` : null,
  ].filter(Boolean)

  await Promise.all(coordinators.map(userId => notifyUser({
    userId,
    type: 'CREATIVE_DIGEST',
    title: 'Ringkasan pagi tim Creative',
    message: sections.join('\n\n'),
    link: '/workload',
  })))
  return { sent: coordinators.length, overdue: overdue.length, dueToday: dueToday.length, blocked: blocked.length, idle: idle.length }
}
