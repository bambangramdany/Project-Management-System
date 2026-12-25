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
import { loadOpenItems, groupByName, formatTeamSummary, addedUsers, waBold, EXCLUDED_ROLES, HIDDEN_EMAILS } from '@/lib/teamDigest'
import { projectLabel } from '@/lib/projectLabel'
import { markAway } from '@/lib/absence'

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
    ? `Project masuk Preparation: ${projectLabel(project)}`
    : `Project baru (${DIV_LABEL[project.division]}): ${projectLabel(project)}`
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
    message: `${taskTitle}${project ? ` — ${projectLabel(project)}` : ''}`,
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
    message: `${project ? `${projectLabel(project)}\n` : ''}Kendala: ${note || '—'}`,
    link: project ? `/projects/${project.id}` : '/my-tasks',
  })
}

/** 4. Ringkasan pagi tim Creative untuk koordinator. */
// Pembagian kerja Creative per nama (jabatan di sistem belum mencerminkan 2D/3D/Motion)
export const CREATIVE_GROUPS = [
  { label: '2D', names: ['Kukuh'] },
  { label: '3D', names: [['Kresensia', 'Kres'], 'Saffira'] },
  { label: 'Motion', names: ['Noval'] },
]

export function buildCreativeDigest({ members, items, todayWIB, hide = [] }) {
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))
  const groups = groupByName(members, CREATIVE_GROUPS)
  const title = 'Ringkasan pagi tim Creative'
  return {
    type: 'CREATIVE_DIGEST', title, waTitle: waBold(title), link: '/workload',
    message: formatTeamSummary({ groups, items, todayWIB, nameOf, countLabel: 'Tugas aktif per orang:', idleLabel: 'Belum ada tugas aktif', hide }),
  }
}

export async function creativeMorningDigests(todayWIB, { add = [], hide = [] } = {}) {
  const coordinators = await creativeCoordinatorIds()
  const recipients = [...coordinators, ...(await addedUsers(add, coordinators.map(id => ({ id })))).map(u => u.id)]
  if (!recipients.length) return []

  const members = await markAway(await prisma.user.findMany({
    where: { divisi: 'CREATIVE', employeeStatus: 'ACTIVE', role: { notIn: EXCLUDED_ROLES }, email: { notIn: HIDDEN_EMAILS } },
    select: { id: true, name: true, role: true },
    orderBy: { name: 'asc' },
  }), todayWIB)
  if (!members.length) return []
  const items = await loadOpenItems(members.map(m => m.id)) // judul sudah memuat nama project
  const msg = buildCreativeDigest({ members, items, todayWIB, hide })
  return recipients.map(userId => ({ userId, ...msg, group: 'creative' }))
}
