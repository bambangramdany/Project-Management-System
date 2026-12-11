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
import { loadOpenItems, groupByRole, formatTeamSummary, waBold, EXCLUDED_ROLES, HIDDEN_EMAILS } from '@/lib/teamDigest'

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
// Urutan kelompok & orang di ringkasan Creative (2D → 3D → Motion)
export const CREATIVE_GROUPS = [
  { label: '2D', roles: ['CREATIVE_LEAD', 'GRAPHIC_DESIGNER'] },
  { label: '3D', roles: ['STAGE_DESIGNER'] },
  { label: 'Motion', roles: ['MOTION_GRAPHICS', 'CONTENT_CREATOR', 'EDITOR'] },
  { label: 'Lainnya', roles: null },
]
export const CREATIVE_ORDER = ['Kukuh', 'Kres', 'Saffira', 'Noval']

export function buildCreativeDigest({ members, items, todayWIB }) {
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))
  const groups = groupByRole(members, CREATIVE_GROUPS, { order: CREATIVE_ORDER })
  const title = 'Ringkasan pagi tim Creative'
  return {
    type: 'CREATIVE_DIGEST', title, waTitle: waBold(title), link: '/workload',
    message: formatTeamSummary({ groups, items, todayWIB, nameOf, countLabel: 'Tugas aktif per orang:', idleLabel: 'Belum ada tugas aktif' }),
  }
}

export async function sendCreativeMorningDigest(todayWIB) {
  const coordinators = await creativeCoordinatorIds()
  if (!coordinators.length) return { sent: 0 }

  const members = await prisma.user.findMany({
    where: { divisi: 'CREATIVE', employeeStatus: 'ACTIVE', role: { notIn: EXCLUDED_ROLES }, email: { notIn: HIDDEN_EMAILS } },
    select: { id: true, name: true, role: true },
    orderBy: { name: 'asc' },
  })
  if (!members.length) return { sent: 0 }
  const items = await loadOpenItems(members.map(m => m.id)) // judul sudah memuat nama project
  const msg = buildCreativeDigest({ members, items, todayWIB })
  await Promise.all(coordinators.map(userId => notifyUser({ userId, ...msg })))
  return { sent: coordinators.length, items: items.length }
}
