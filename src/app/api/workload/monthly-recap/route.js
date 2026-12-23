import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { loadAbsences } from '@/lib/absence'
import { NextResponse } from 'next/server'
import { isValidMonth, recapPeriod, recapUser } from '@/lib/monthlyRecap'
import { todayWIBStr } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

const ALLOWED_ROLES = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF', 'PROJECT_MANAGER', 'PRODUCER']
const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']
// Rekap hanya untuk staff & PM — Owner dan Direksi tidak perlu masuk tabel ini
const EXCLUDED_ROLES = ['OWNER', 'DIRECTOR']

export async function GET(req) {
  await loadHrdCalendar()
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    const month = new URL(req.url).searchParams.get('month') || todayWIBStr().slice(0, 7) // YYYY-MM
    if (!isValidMonth(month)) return NextResponse.json({ error: 'Format bulan tidak valid' }, { status: 400 })
    const period = recapPeriod(month)
    const periodStart = new Date(`${period.first}T00:00:00+07:00`)
    const periodEnd = new Date(`${period.next}T00:00:00+07:00`)

    const users = await prisma.user.findMany({
      where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS }, role: { notIn: EXCLUDED_ROLES } },
      select: { id: true, name: true, role: true, jobTitle: true, divisi: true },
      orderBy: [{ divisi: 'asc' }, { name: 'asc' }],
    })
    const userIds = users.map(u => u.id)

    // Masih berjalan, atau selesai sejak awal periode (updatedAt tidak pernah lebih awal dari tanggal selesai).
    // Tanggal selesai yang pasti ditentukan di lib/monthlyRecap.
    const relevant = {
      createdAt: { lt: periodEnd },
      OR: [{ status: { not: 'DONE' } }, { updatedAt: { gte: periodStart } }],
    }
    const fields = {
      status: true, dueDate: true, createdAt: true, updatedAt: true, completedAt: true,
      progressUpdates: { where: { status: 'DONE' }, select: { date: true }, orderBy: { date: 'desc' }, take: 1 },
    }
    const [tasks, personal, updates] = await Promise.all([
      prisma.task.findMany({
        where: { assigneeId: { in: userIds }, ...relevant },
        select: { assigneeId: true, assignedAt: true, ...fields },
      }),
      prisma.personalTask.findMany({
        where: { userId: { in: userIds }, ...relevant },
        select: { userId: true, ...fields },
      }),
      prisma.progressUpdate.findMany({
        // date = tengah malam UTC dari tanggal update
        where: { userId: { in: userIds }, date: { gte: new Date(`${period.first}T00:00:00Z`), lt: new Date(`${period.next}T00:00:00Z`) } },
        select: { userId: true, date: true, status: true },
      }),
    ])

    const absences = await loadAbsences({ from: period.first, to: period.asOf, userIds })

    const byUser = new Map(userIds.map(id => [id, { tasks: [], updates: [] }]))
    tasks.forEach(t => byUser.get(t.assigneeId).tasks.push(t))
    personal.forEach(t => byUser.get(t.userId).tasks.push(t))
    updates.forEach(u => byUser.get(u.userId).updates.push(u))

    const recap = users.map(user => ({
      userId: user.id,
      nama: user.name,
      jabatan: user.jobTitle || '-',
      divisi: user.divisi || '-',
      role: user.role,
      ...recapUser({ ...byUser.get(user.id), period, absences: absences.get(user.id) }),
    }))

    return NextResponse.json({
      month, asOf: period.asOf,
      workdays: period.workDays.length, totalWorkdays: period.totalWorkDays,
      recap,
    })
  } catch (e) {
    console.error('GET /api/workload/monthly-recap error:', e)
    return NextResponse.json({ error: 'Gagal memuat rekap bulanan' }, { status: 500 })
  }
}
