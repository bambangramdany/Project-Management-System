import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { EVENING_DEADLINE_HOUR_UTC } from '@/lib/checkinTime'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { NextResponse } from 'next/server'
import { projectLabel, sortProjectsByDate } from '@/lib/projectLabel'
import { getTeamDivisions } from '@/lib/teamView'
import { EXCLUDED_ROLES } from '@/lib/teamDigest'
import { addCommentCounts } from '@/lib/personalTaskComments'
import { isInvoiceTask, requiresCategory, parseCategoryInput, timingTakesCategory } from '@/lib/taskCategories'

export const dynamic = 'force-dynamic'

const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

const DIV_LABEL = {
  EVENT:        'Tim Event Organizer (EO)',
  CREATIVE:     'Tim Creative',
  PH:           'Tim Production House (PH)',
  FINANCE_HRGA: 'Tim Finance / HR & GA',
}

function startOfTodayUTC() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

// Daftar tugas tim: tugas yang belum selesai, ditambah tugas yang ditandai
// Selesai hari ini (WIB). Tanpa ini, tugas yang staf isi lalu langsung
// tandai Selesai hilang dari tampilan atasan dan tidak terhitung update hari ini.
function startOfTodayWIB() {
  const wib = new Date(Date.now() + 7 * 3600000)
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - 7 * 3600000)
}

function openOrDoneToday() {
  return { OR: [{ status: { not: 'DONE' } }, { completedAt: { gte: startOfTodayWIB() } }] }
}

function isPastDeadlineWIB() {
  const now = new Date()
  return now.getUTCHours() >= EVENING_DEADLINE_HOUR_UTC
}

function shapeItem(item, kind, today, userId) {
  const uid = userId || item.assigneeId || item.userId
  const latest = (item.progressUpdates || []).find(u => u.userId === uid) || item.progressUpdates?.[0] || null
  const hasToday = latest && new Date(latest.date).getTime() === today.getTime()
  return {
    id: item.id,
    kind,
    title: item.title,
    description: item.description,
    dueDate: item.dueDate,
    timing: item.timing || null,
    status: item.status,
    createdAt: item.createdAt,
    project: item.project || null,
    clientName: item.clientName || item.project?.client?.name || null,
    projectName: item.projectName || item.project?.name || null,
    assignee: item.assignee || item.user || null,
    latestUpdate: latest ? { status: latest.status, note: latest.note, reason: latest.reason || null, date: latest.date, savedAt: latest.updatedAt || latest.createdAt } : null,
    categoryGroup: item.categoryGroup || null,
    categoryDetail: item.categoryDetail || null,
    categoryOther: item.categoryOther || null,
    isInvoice: kind === 'personal' && isInvoiceTask(item),
    hasTodayUpdate: !!hasToday,
  }
}

export async function GET() {
  try {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = session.user.id
  const today = startOfTodayUTC()
  const teamDivisions = getTeamDivisions(session.user)
  // Hari event/syuting: batas 21:00 tidak berlaku. `today` = tanggal ProgressUpdate (berganti 07:00 WIB).
  // Cuti/ganti hari (data HRD): tidak ditagih update.
  const range = { from: today.toISOString().slice(0, 10), ...(teamDivisions === null ? {} : { userIds: [userId] }) }
  const [eventDays, absences] = await Promise.all([loadEventDays(range), loadAbsences(range)])
  const deadlinePassed = isPastDeadlineWIB() && !eventDays.has(userId) && !absences.has(userId)

  // OWNER: task sendiri (atas, editable) + monitoring semua tim (bawah, read-only)
  // Tanpa batas jumlah (take): urutan dueDate asc menaruh tugas tanpa tenggat
  // (mis. tugas Harian yang baru dibuat) di paling akhir, jadi batas 300 dulu
  // memotong tugas terbaru tim dan tugas hari ini tidak tampil di Tugas Saya.
  if (teamDivisions === null) {
    const DIV_ORDER = ['EVENT', 'CREATIVE', 'PH', 'FINANCE_HRGA']
    const [myOwnTasks, myOwnPersonalTasks, allTasks, allPersonalTasks, memberProjects] = await Promise.all([
      // Task project yang di-assign ke OWNER
      prisma.task.findMany({
        where: { assigneeId: userId, status: { not: 'DONE' } },
        include: {
          project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
          progressUpdates: { where: { userId }, orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      // Personal task OWNER
      prisma.personalTask.findMany({
        where: { userId, status: { not: 'DONE' } },
        include: {
          project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
          progressUpdates: { where: { userId }, orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      // Task tim (tanpa Direktur Utama dan Direktur) — assignee.divisi sudah termasuk, tidak perlu allUsers
      prisma.task.findMany({
        where: { ...openOrDoneToday(), assigneeId: { not: userId }, assignee: { email: { notIn: HIDDEN_EMAILS }, role: { notIn: EXCLUDED_ROLES } } },
        select: {
          id: true, title: true, description: true, dueDate: true, status: true, createdAt: true, assigneeId: true,
          project: { select: { id: true, name: true, status: true, division: true, client: { select: { name: true } } } },
          assignee: { select: { id: true, name: true, divisi: true, role: true } },
          progressUpdates: { select: { userId: true, status: true, note: true, date: true, createdAt: true, updatedAt: true }, orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      // Personal task tim (tanpa Direktur Utama, Direktur, dan dirinya sendiri)
      prisma.personalTask.findMany({
        where: { ...openOrDoneToday(), userId: { not: userId }, user: { email: { notIn: HIDDEN_EMAILS }, role: { notIn: EXCLUDED_ROLES } } },
        select: {
          id: true, title: true, description: true, dueDate: true, status: true, createdAt: true, userId: true,
          timing: true, clientName: true, projectName: true,
          project: { select: { id: true, name: true, status: true, division: true, client: { select: { name: true } } } },
          user: { select: { id: true, name: true, divisi: true, role: true } },
          progressUpdates: { select: { userId: true, status: true, note: true, date: true, createdAt: true, updatedAt: true }, orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      // Untuk OWNER: ambil 50 project aktif terbaru (hindari DONE/CANCELED/FAILED)
      prisma.project.findMany({
        where: { status: { notIn: ['DONE', 'CANCELED', 'FAILED'] } },
        select: { id: true, name: true, startDate: true, endDate: true, client: { select: { name: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      }),
    ])

    const myItems = [
      ...myOwnTasks.map(t => shapeItem(t, 'task', today, userId)),
      ...myOwnPersonalTasks.map(t => shapeItem(t, 'personal', today, userId)),
    ]

    // Divisi langsung dari relasi assignee/user yang sudah di-select
    const shapeTask = (item, kind) => {
      const uid = kind === 'task' ? item.assigneeId : item.userId
      const divisi = (kind === 'task' ? item.assignee?.divisi : item.user?.divisi) || 'EVENT'
      return { ...shapeItem(item, kind, today, uid), _divisi: divisi, onEventDay: eventDays.has(uid), onLeave: absences.has(uid) }
    }
    const allTeamItems = [
      ...allTasks.map(t => shapeTask(t, 'task')),
      ...allPersonalTasks.map(t => shapeTask(t, 'personal')),
    ]
    const groups = DIV_ORDER.map(div => ({
      divisi: div,
      label: DIV_LABEL[div] || div,
      items: allTeamItems.filter(i => i._divisi === div),
    })).filter(g => g.items.length > 0)
    await addCommentCounts([...myItems, ...allTeamItems])

    return NextResponse.json(
      {
        mode: 'owner',
        myItems,
        groups,
        deadlinePassed,
        today: today.toISOString(),
        projectOptions: sortProjectsByDate(memberProjects).map(p => ({ id: p.id, name: p.name, clientName: p.client?.name || null, label: projectLabel(p) })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  }

  // DIRECTOR / PM / FINANCE_STAFF dengan tim: mode team_lead
  // Tampilkan: (1) task sendiri — bisa di-edit, (2) task tim per divisi — read-only
  if (teamDivisions.length > 0) {
    const [myTasks, myPersonalTasks, teamTasks, teamPersonalTasks, memberProjects] = await Promise.all([
      // Task sendiri
      prisma.task.findMany({
        where: { assigneeId: userId, status: { not: 'DONE' } },
        include: {
          project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
          progressUpdates: { where: { userId }, orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.personalTask.findMany({
        where: { userId, status: { not: 'DONE' } },
        include: {
          project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
          progressUpdates: { where: { userId }, orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      // Task tim — assignee.divisi sudah termasuk, tidak perlu allUsers
      prisma.task.findMany({
        where: {
          ...openOrDoneToday(),
          assigneeId: { not: userId },
          assignee: { divisi: { in: teamDivisions }, email: { notIn: HIDDEN_EMAILS }, role: { notIn: EXCLUDED_ROLES } },
        },
        include: {
          project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
          assignee: { select: { id: true, name: true, divisi: true, role: true } },
          progressUpdates: { orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.personalTask.findMany({
        where: {
          ...openOrDoneToday(),
          userId: { not: userId },
          user: { divisi: { in: teamDivisions }, email: { notIn: HIDDEN_EMAILS }, role: { notIn: EXCLUDED_ROLES } },
        },
        include: {
          project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
          user: { select: { id: true, name: true, divisi: true, role: true } },
          progressUpdates: { orderBy: { date: 'desc' }, take: 1 },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.project.findMany({
        where: {
          OR: [
            { picId: userId },
            { members: { some: { userId } } },
            { tasks: { some: { assigneeId: userId } } },
          ],
        },
        select: { id: true, name: true, startDate: true, endDate: true, client: { select: { name: true } } },
        orderBy: { updatedAt: 'desc' },
      }),
    ])

    // Task diri sendiri
    const myItems = [
      ...myTasks.map(t => shapeItem(t, 'task', today, userId)),
      ...myPersonalTasks.map(t => shapeItem(t, 'personal', today, userId)),
    ]

    const shapeTeamTask = (item, kind) => {
      const uid = kind === 'task' ? item.assigneeId : item.userId
      const divisi = (kind === 'task' ? item.assignee?.divisi : item.user?.divisi) || 'EVENT'
      return { ...shapeItem(item, kind, today, uid), _divisi: divisi, onEventDay: eventDays.has(uid), onLeave: absences.has(uid) }
    }
    const allTeamItems = [
      ...teamTasks.map(t => shapeTeamTask(t, 'task')),
      ...teamPersonalTasks.map(t => shapeTeamTask(t, 'personal')),
    ]

    // Grup per divisi, sesuai urutan teamDivisions
    const groups = teamDivisions.map(div => ({
      divisi: div,
      label: DIV_LABEL[div] || div,
      items: allTeamItems.filter(i => i._divisi === div),
    }))
    await addCommentCounts([...myItems, ...allTeamItems])

    return NextResponse.json(
      {
        mode: 'team_lead',
        myItems,
        groups,
        deadlinePassed,
        today: today.toISOString(),
        projectOptions: sortProjectsByDate(memberProjects).map(p => ({ id: p.id, name: p.name, clientName: p.client?.name || null, label: projectLabel(p) })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  }

  // USER BIASA: hanya tugas sendiri
  const [tasks, personalTasks, memberProjects] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: userId, status: { not: 'DONE' } },
      include: {
        project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
        progressUpdates: { where: { userId }, orderBy: { date: 'desc' }, take: 1 },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.personalTask.findMany({
      where: { userId, status: { not: 'DONE' } },
      include: {
        project: { select: { id: true, name: true, status: true, client: { select: { name: true } } } },
        progressUpdates: { where: { userId }, orderBy: { date: 'desc' }, take: 1 },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.project.findMany({
      where: {
        OR: [
          { picId: userId },
          { members: { some: { userId } } },
          { tasks: { some: { assigneeId: userId } } },
        ],
      },
      select: { id: true, name: true, startDate: true, endDate: true, client: { select: { name: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
  ])

  const items = [
    ...tasks.map(t => shapeItem(t, 'task', today, userId)),
    ...personalTasks.map(t => shapeItem(t, 'personal', today, userId)),
  ]
  await addCommentCounts(items)

  return NextResponse.json(
    {
      mode: 'personal',
      items,
      deadlinePassed,
      today: today.toISOString(),
      projectOptions: sortProjectsByDate(memberProjects).map(p => ({ id: p.id, name: p.name, clientName: p.client?.name || null, label: projectLabel(p) })),
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
  } catch (e) {
    console.error('[my-tasks] GET error:', e)
    return NextResponse.json({ error: e.message, type: e.constructor?.name, v: 'nov02' }, { status: 500 })
  }
}

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  if (!body.title || !body.title.trim()) {
    return NextResponse.json({ error: 'Judul wajib diisi' }, { status: 400 })
  }

  const cat = parseCategoryInput(body)
  if (cat.error) return NextResponse.json({ error: cat.error }, { status: 400 })
  if (timingTakesCategory(body.timing) && !cat.data && requiresCategory(session.user)) {
    return NextResponse.json({ error: 'Kategori tugas wajib diisi', needCategory: true }, { status: 400 })
  }

  const item = await prisma.personalTask.create({
    data: {
      ...(cat.data || {}),
      userId: session.user.id,
      title: body.title.trim(),
      description: body.description || null,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      timing: body.timing || null,
      projectId: body.projectId || null,
      clientName: body.projectId ? null : (body.clientName || null),
      projectName: body.projectId ? null : (body.projectName || null),
    },
    include: { project: { select: { id: true, name: true, client: { select: { name: true } } } } },
  })

  return NextResponse.json(item, { status: 201 })
}
