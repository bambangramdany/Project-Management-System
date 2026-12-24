import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canViewAllProjects } from '@/lib/rbac'
import { computeProjectHealth } from '@/lib/health'
import { NextResponse } from 'next/server'
import { pitchResultForStatus } from '@/lib/constants'
import { isLimitedProjectViewer, seesAllProjects, sanitizeProjectFor, involvementWhere } from '@/lib/projectAccess'
import { notifyCreativeProject } from '@/lib/creativeNotify'
import { logAudit } from '@/lib/audit'
import { looksDuplicate } from '@/lib/projectName'
import { projectLabel } from '@/lib/projectLabel'
import { INPUT_VIA_HRD } from '@/lib/hrdInput'

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status')
  const category = searchParams.get('category')
  const search = searchParams.get('search')
  // light=1 : hanya data dasar, tanpa tasks/budget/health (untuk dropdown, finance, scores)
  // list=1  : untuk halaman list project — include tasks (health) tapi skip budgetItems (paling berat)
  const light = searchParams.get('light') === '1'
  const listMode = searchParams.get('list') === '1'
  // dates=1 : (bersama light) sertakan jadwal multi-tanggal dan anggota yang sudah dinilai user ini
  const withDates = searchParams.get('dates') === '1'

  const where = {}
  if (status) where.status = status
  if (category) where.category = category

  // Search: name or client name
  const searchClause = search ? { OR: [
    { name: { contains: search, mode: 'insensitive' } },
    { client: { name: { contains: search, mode: 'insensitive' } } },
  ]} : null

  // Akses terbatas: hanya project tempat ia terlibat (lihat lib/projectAccess.js)
  const visibilityClause = !seesAllProjects(session.user) ? involvementWhere(session.user.id) : null

  // Combine search + visibility with AND so neither overwrites the other
  if (searchClause && visibilityClause) {
    where.AND = [searchClause, visibilityClause]
  } else if (searchClause) {
    where.OR = searchClause.OR
  } else if (visibilityClause) {
    where.OR = visibilityClause.OR
  }

  const projects = await prisma.project.findMany({
    where,
    include: {
      client: { select: { id: true, name: true, industry: true } },
      pic: { select: { id: true, name: true, role: true, divisi: true } },
      // list mode: cukup userId saja (untuk filter "project saya"), bukan full user object
      members: listMode
        ? { select: { userId: true } }
        : { include: { user: { select: { id: true, name: true, role: true, divisi: true } } } },
      ...(light && withDates ? {
        projectDates: { select: { startDate: true, endDate: true } },
        // vendor_rating_project terisi otomatis dari rating vendor, jadi tidak dihitung "sudah dinilai"
        scores: { where: { evaluatorId: session.user.id, score: { gt: 0 }, criteria: { not: 'vendor_rating_project' } }, select: { userId: true } },
      } : {}),
      ...(light ? {} : {
        _count: { select: { tasks: true, projectDates: true } },
        tasks: { select: { status: true, dueDate: true } },
        // list mode: skip budgetItems (berat, hanya dipakai untuk finance health detail)
        ...(listMode ? {} : { budgetItems: { select: { quotedAmount: true, actualAmount: true } } }),
      }),
    },
    orderBy: { updatedAt: 'desc' },
  })

  if (light) return NextResponse.json(projects.map(p => sanitizeProjectFor(session.user, p)))

  const withHealth = projects.map(p => {
    const { tasks, budgetItems, ...rest } = p
    // list mode: normalise members → array of {user: {id}} compatible with client code
    if (listMode) {
      rest.members = (rest.members || []).map(m => ({ user: { id: m.userId } }))
      rest.doneTasks = (tasks || []).filter(t => t.status === 'DONE').length
    }
    return sanitizeProjectFor(session.user, { ...rest, health: computeProjectHealth({ ...p, budgetItems: budgetItems ?? [] }) })
  })

  return NextResponse.json(withHealth)
}

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewAllProjects(session.user.role) || isLimitedProjectViewer(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()

  // Cegah project ganda: nama sama di divisi yang sama → minta konfirmasi dulu
  const division = body.division || 'EVENT'
  const nameNorm = String(body.name || '').replace(/\s+/g, ' ').trim()
  if (!nameNorm) return NextResponse.json({ error: 'Nama project wajib diisi' }, { status: 400 })
  // Tanpa klien, project tidak dikirim ke HRD dan tidak bisa terhubung ke quotation-nya
  const clientId = body.clientId ? String(body.clientId) : null
  if (!clientId || !(await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } }))) {
    return NextResponse.json({ error: 'Klien wajib dipilih dari daftar' }, { status: 400 })
  }
  if (!body.allowDuplicate) {
    // nama sama atau sangat mirip (mis. "SKK MIGAS | Motion Graphics" vs "SKK MIGAS - Graphic Motion")
    const sameDivision = await prisma.project.findMany({
      where: { division },
      select: { id: true, name: true, status: true, client: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    })
    const dup = sameDivision.find(p => looksDuplicate(p.name, nameNorm))
    if (dup) {
      return NextResponse.json({ error: 'Nama project sudah ada', duplicate: dup }, { status: 409 })
    }
  }

  // Auto-generate code (lewati kode yang sudah dipakai, mis. setelah ada project dihapus)
  let n = await prisma.project.count()
  let code
  do { n++; code = `P-${String(n).padStart(3, '0')}` } while (await prisma.project.findUnique({ where: { code }, select: { id: true } }))

  const project = await prisma.project.create({
    data: {
      code,
      name: nameNorm,
      clientId,
      category: body.category,
      budgetTier: body.budgetTier || null,
      eventComplexity: body.eventComplexity || null,
      recommendation: body.recommendation || null,
      picId: body.picId || null,
      division: body.division || 'EVENT',
      briefDate: body.briefDate ? new Date(body.briefDate) : null,
      startDate: body.startDate ? new Date(body.startDate) : null,
      endDate: body.endDate ? new Date(body.endDate) : null,
      loadInDays: body.loadInDays ? parseInt(body.loadInDays) : 0,
      status: body.status || 'HOLD',
      pitchStatus: body.pitchStatus || null,
      pitchResult: pitchResultForStatus(body.status || 'HOLD'),
      notes: body.notes || null,
      // Nomor quotation diterbitkan HRD (lib/hrdProjects.js)
      quotationNumber:   INPUT_VIA_HRD ? null : body.quotationNumber || null,
      projectValue:      body.estimatedValue ? parseFloat(body.estimatedValue) : null,
      quotationDeadline: body.quotationDeadline ? new Date(body.quotationDeadline) : null,
    },
    include: { client: true, pic: true },
  })

  await logAudit({
    userId: session.user.id, action: 'PROJECT_CREATE', entity: 'Project', entityId: project.id,
    summary: `${session.user.name} membuat project ${projectLabel(project)}${body.allowDuplicate ? ' (nama sama sudah ada, dikonfirmasi)' : ''}`,
  }).catch(() => {})

  // Dibuat dari "Potensi Event" di Kalender → potensi selesai, digantikan project ini
  if (body.prospectId) {
    await prisma.eventProspect.updateMany({
      where: { id: String(body.prospectId), status: 'OPEN' },
      data: { status: 'CONVERTED', projectId: project.id },
    }).catch(() => {})
  }

  // Project Event/PH baru → Koordinator Creative tahu ada kebutuhan desain
  await notifyCreativeProject(project, { reason: 'new', actorId: session.user.id }).catch(() => {})

  return NextResponse.json(project, { status: 201 })
}
