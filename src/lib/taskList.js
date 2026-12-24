// Pengelompokan dan ringkasan daftar task di halaman project. Fungsi murni, tanpa React.
import { TAXONOMIES } from './taskCategories'
import { dayKey, todayKey, daysBetween } from './eventDates'

const AREA_LABEL = {
  MANAJEMEN: 'Manajemen Project',
  CREATIVE: 'Creative',
  EVENT_PO: 'Event',
  EVENT_PRODUKSI: 'Produksi Event',
  PH: 'Production House',
}
const AREA_ORDER = ['EVENT_PO', 'EVENT_PRODUKSI', 'CREATIVE', 'PH', 'MANAJEMEN']

/** Tanggal deadline (YYYY-MM-DD), kosong untuk task open-ended atau tanpa deadline. */
export const dueKey = task => (task.openEnded ? '' : dayKey(task.dueDate))

/** Hari keterlambatan task yang belum selesai. 0 bila belum lewat. */
export function lateDays(task, today = todayKey()) {
  const due = dueKey(task)
  return task.status !== 'DONE' && due && due < today ? daysBetween(due, today) : 0
}

/** Tanggal task dibuat menurut waktu Jakarta (YYYY-MM-DD). */
export const createdKey = task => (task.createdAt ? todayKey(new Date(task.createdAt)) : '')

/** Untuk task selesai: berapa hari lewat deadline saat diselesaikan. 0 bila tidak telat. */
export function doneLateDays(task) {
  return doneTiming(task) === 'late' ? daysBetween(dueKey(task), todayKey(new Date(task.completedAt))) : 0
}

/** Untuk task selesai: 'onTime' | 'late' | null (tanpa deadline atau tanggal selesai). */
export function doneTiming(task) {
  const due = dueKey(task)
  if (task.status !== 'DONE' || !due || !task.completedAt) return null
  return todayKey(new Date(task.completedAt)) > due ? 'late' : 'onTime'
}

export function taskSummary(tasks, today = todayKey()) {
  const done = tasks.filter(t => t.status === 'DONE')
  const onTime = done.filter(t => doneTiming(t) === 'onTime').length
  const doneLate = done.filter(t => doneTiming(t) === 'late').length
  return {
    total: tasks.length,
    done: done.length,
    open: tasks.length - done.length,
    overdue: tasks.filter(t => lateDays(t, today) > 0).length,
    dueToday: tasks.filter(t => t.status !== 'DONE' && dueKey(t) === today).length,
    onTime,
    doneLate,
    unknown: done.length - onTime - doneLate,
    comments: tasks.reduce((n, t) => n + (t._count?.comments || 0), 0),
  }
}

const byDue = (a, b) => (dueKey(a) || '9999').localeCompare(dueKey(b) || '9999')

function areaKey(task) {
  if (!task.categoryGroup) return null
  return Object.keys(TAXONOMIES).find(k => task.categoryGroup in TAXONOMIES[k].groups) || null
}

function deadlineKey(task, today) {
  if (task.status === 'DONE') return 'done'
  const due = dueKey(task)
  if (!due) return 'none'
  if (due < today) return 'late'
  if (due === today) return 'today'
  return daysBetween(today, due) <= 7 ? 'week' : 'later'
}

const DEADLINE_GROUPS = [
  ['late', 'Terlambat'], ['today', 'Hari ini'], ['week', '7 hari ke depan'],
  ['later', 'Setelahnya'], ['none', 'Tanpa deadline'], ['done', 'Selesai'],
]

/** mode: 'deadline' | 'area' | 'pic'. Kelompok kosong tidak dikembalikan. */
export function groupTasks(tasks, mode, today = todayKey()) {
  let groups
  if (mode === 'deadline') {
    groups = DEADLINE_GROUPS.map(([key, label]) => ({ key, label, tasks: tasks.filter(t => deadlineKey(t, today) === key) }))
  } else if (mode === 'area') {
    groups = [...AREA_ORDER, null].map(area => ({
      key: area || 'other',
      label: area ? AREA_LABEL[area] : 'Tanpa kategori',
      tasks: tasks.filter(t => areaKey(t) === area),
    }))
  } else {
    const people = new Map()
    for (const t of tasks) {
      const key = t.assignee?.id || 'nobody'
      if (!people.has(key)) people.set(key, { key, label: t.assignee?.name || 'Belum ada PIC', tasks: [] })
      people.get(key).tasks.push(t)
    }
    groups = [...people.values()].sort((a, b) => (a.key === 'nobody') - (b.key === 'nobody') || a.label.localeCompare(b.label))
  }
  return groups.filter(g => g.tasks.length).map(g => ({
    ...g,
    tasks: [...g.tasks].sort(byDue),
    done: g.tasks.filter(t => t.status === 'DONE').length,
  }))
}
