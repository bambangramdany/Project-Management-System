export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { NextResponse } from 'next/server'
import { isFinanceDirector } from '@/lib/rbac'
import { analyzeItem, summarize, summarizeByCategory, averageByCategory, sortForReview, wibDate } from '@/lib/workHistory'
import { requiresCategory, isInvoiceTask } from '@/lib/taskCategories'
import { projectLabel } from '@/lib/projectLabel'

const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

// Owner & Direktur HRD (Finance & HRGA) → semua orang; Direktur divisi → divisinya sendiri.
function canViewAll(user) {
  return user.role === 'OWNER' || isFinanceDirector(user)
}
function canView(viewer, target) {
  if (!viewer || !target || viewer.id === target.id) return false
  if (canViewAll(viewer)) return true
  return viewer.role === 'DIRECTOR' && !!viewer.divisi && viewer.divisi === target.divisi
}

/**
 * GET /api/work-history                         → daftar orang yang boleh dilihat
 * GET /api/work-history?userId=...&days=90      → analisis riwayat kerja orang tsb
 */
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const viewer = session.user
  if (viewer.role !== 'OWNER' && viewer.role !== 'DIRECTOR') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId')

  if (!userId) {
    const users = await prisma.user.findMany({
      where: {
        employeeStatus: 'ACTIVE',
        email: { notIn: HIDDEN_EMAILS },
        role: { not: 'OWNER' },
        id: { not: viewer.id },
        ...(canViewAll(viewer) ? {} : { divisi: viewer.divisi || '__none__' }),
      },
      select: { id: true, name: true, role: true, divisi: true, jobTitle: true },
      orderBy: [{ divisi: 'asc' }, { name: 'asc' }],
    })
    return NextResponse.json({ users, overview: await categoryOverview(users) })
  }

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, divisi: true, jobTitle: true },
  })
  if (!target) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 })
  if (!canView(viewer, target)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const days = Math.min(Math.max(parseInt(searchParams.get('days') || '90', 10) || 90, 7), 365)
  const today = wibDate(new Date())
  const fromDate = wibDate(new Date(Date.now() - days * 86400000))
  const from = new Date(fromDate + 'T00:00:00+07:00')

  // Tugas yang masih berjalan, atau yang tersentuh/selesai dalam periode
  const activeOrRecent = { OR: [{ status: { not: 'DONE' } }, { updatedAt: { gte: from } }] }
  const updatesOfTarget = {
    where: { userId: target.id },
    select: { date: true, status: true, note: true, reason: true, late: true },
    orderBy: { date: 'asc' },
  }

  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: target.id, ...activeOrRecent },
      select: {
        id: true, title: true, status: true, createdAt: true, updatedAt: true,
        startDate: true, dueDate: true, ...CATEGORY_FIELDS, assignedAt: true, completedAt: true,
        project: { select: { name: true, client: { select: { name: true } } } },
        progressUpdates: updatesOfTarget,
      },
    }),
    prisma.personalTask.findMany({
      // Dianalisis: sekali jalan, dan harian yang berkategori (pekerjaan nyata).
      // Rutin mingguan/bulanan/dst. dan harian tanpa kategori (mis. kebersihan) dikecualikan.
      where: { userId: target.id, AND: [activeOrRecent, ANALYZABLE_PERSONAL] },
      select: {
        id: true, title: true, status: true, createdAt: true, updatedAt: true, dueDate: true,
        ...CATEGORY_FIELDS, completedAt: true,
        projectName: true, project: { select: { name: true } },
        progressUpdates: updatesOfTarget,
      },
    }),
  ])

  // Hari event/syuting: update lewat 21:00 tidak dihitung telat
  const eventDays = (await loadEventDays({ from: '0000-01-01', to: today, userIds: [target.id] })).get(target.id)
  const absences = (await loadAbsences({ from: '0000-01-01', to: today, userIds: [target.id] })).get(target.id)
  const withEventDays = t => ({
    ...t,
    progressUpdates: t.progressUpdates.map(u => (u.late && (eventDays?.has(u.date.toISOString().slice(0, 10)) || absences?.has(u.date.toISOString().slice(0, 10))) ? { ...u, late: false } : u)),
  })

  const items = [
    ...tasks.map(withEventDays).map(t => ({ ...t, kind: 'task', projectName: t.project ? projectLabel(t.project) : null })),
    ...personal.map(withEventDays).map(t => ({ ...t, kind: 'personal', projectName: t.project?.name || t.projectName || null })),
  ]

  const analyzed = items
    .map(it => analyzeItem(it, today, fromDate, absences))
    // buang yang selesai sebelum periode (tersentuh lagi hanya karena diedit)
    .filter(a => !a.isDone || a.doneDate >= fromDate)

  // Pembanding: anggota tim lain yang mengerjakan kategori yang sama dalam periode ini
  const groups = [...new Set(analyzed.map(a => a.categoryGroup).filter(Boolean))]
  let teamAvg = {}
  if (groups.length) {
    const peerWhere = { status: 'DONE', categoryGroup: { in: groups }, updatedAt: { gte: from } }
    const peerUpdates = { select: { userId: true, date: true, status: true, note: true, late: true } }
    const [peerTasks, peerPersonal] = await Promise.all([
      prisma.task.findMany({
        where: { ...peerWhere, assigneeId: { not: target.id } },
        select: { id: true, title: true, status: true, createdAt: true, updatedAt: true, startDate: true, dueDate: true,
          ...CATEGORY_FIELDS, assignedAt: true, completedAt: true, assigneeId: true, progressUpdates: peerUpdates },
        take: 2000,
      }),
      prisma.personalTask.findMany({
        where: { ...peerWhere, OR: [{ timing: null }, { timing: 'daily' }], userId: { not: target.id } },
        select: { id: true, title: true, status: true, createdAt: true, updatedAt: true, dueDate: true,
          ...CATEGORY_FIELDS, completedAt: true, userId: true, progressUpdates: peerUpdates },
        take: 2000,
      }),
    ])
    const peers = [
      ...peerTasks.map(t => ({ ...t, kind: 'task', progressUpdates: t.progressUpdates.filter(u => u.userId === t.assigneeId) })),
      ...peerPersonal.map(t => ({ ...t, kind: 'personal', progressUpdates: t.progressUpdates.filter(u => u.userId === t.userId) })),
    ].map(it => analyzeItem(it, today, fromDate)).filter(a => a.doneDate >= fromDate)
    teamAvg = averageByCategory(peers)
  }

  return NextResponse.json({
    user: target,
    period: { from: fromDate, to: today, days },
    categoryRequired: requiresCategory(target),
    summary: summarize(analyzed),
    byCategory: summarizeByCategory(analyzed, teamAvg),
    items: sortForReview(analyzed),
  })
}

const CATEGORY_FIELDS = { categoryGroup: true, categoryDetail: true, categoryOther: true }
const ANALYZABLE_PERSONAL = { OR: [{ timing: null }, { timing: 'daily', categoryGroup: { not: null } }] }

/**
 * Kelengkapan kategori per divisi (tugas berjalan + selesai 90 hari terakhir) dan
 * isian "Lainnya" yang sering muncul — bahan untuk menambah kategori resmi.
 */
async function categoryOverview(users) {
  const since = new Date(Date.now() - 90 * 86400000)
  const relevant = users.filter(u => requiresCategory(u))
  const ids = relevant.map(u => u.id)
  if (!ids.length) return { completeness: [], others: [] }
  const recent = { OR: [{ status: { not: 'DONE' } }, { updatedAt: { gte: since } }] }
  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({ where: { assigneeId: { in: ids }, ...recent }, select: { assigneeId: true, ...CATEGORY_FIELDS } }),
    prisma.personalTask.findMany({ where: { userId: { in: ids }, AND: [recent, { OR: [{ timing: null }, { timing: 'daily' }] }] }, select: { userId: true, description: true, ...CATEGORY_FIELDS } }),
  ])
  const divOf = Object.fromEntries(relevant.map(u => [u.id, u.divisi]))
  const comp = {}
  const others = {}
  const rows = [
    ...tasks.map(t => ({ uid: t.assigneeId, ...t })),
    ...personal.filter(p => !isInvoiceTask(p)).map(p => ({ uid: p.userId, ...p })),
  ]
  for (const r of rows) {
    const d = divOf[r.uid] || 'LAINNYA'
    comp[d] ||= { divisi: d, total: 0, filled: 0 }
    comp[d].total++
    if (r.categoryGroup) comp[d].filled++
    if (r.categoryDetail === 'Lainnya' && r.categoryOther) {
      const k = `${r.categoryGroup} › ${r.categoryOther.trim().toLowerCase()}`
      others[k] ||= { group: r.categoryGroup, text: r.categoryOther.trim(), count: 0 }
      others[k].count++
    }
  }
  return {
    completeness: Object.values(comp).map(c => ({ ...c, pct: c.total ? Math.round((c.filled / c.total) * 100) : null })),
    others: Object.values(others).sort((a, b) => b.count - a.count).slice(0, 10),
  }
}
