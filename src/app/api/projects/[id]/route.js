import { getHrdFigures, getHrdLink } from '@/lib/hrdFigures'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canEditProject, canDeleteProject, canQuickEditProjects } from '@/lib/rbac'
import { logAudit } from '@/lib/audit'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { pitchResultForStatus } from '@/lib/constants'
import { isLimitedProjectViewer, sanitizeProjectFor, isCreativeCoordinator } from '@/lib/projectAccess'
import { notifyCreativeProject } from '@/lib/creativeNotify'
import { checkProjectRead } from '@/lib/projectAccessServer'
import { INPUT_VIA_HRD } from '@/lib/hrdInput'
import { briefFilePaths, removeBriefStorage } from '@/lib/briefFilesServer'

const STATUS_LABELS = {
  PITCHING: 'Pitching', PREPARATION: 'Persiapan', EVENT_DAY: 'Hari-H',
  DONE: 'Selesai', FAILED: 'Gagal', CANCELED: 'Dibatalkan',
}
// Status yang wajib dibroadcast ke seluruh anggota tim
const BROADCAST_STATUSES = new Set(['EVENT_DAY', 'DONE', 'FAILED', 'CANCELED'])

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const project = await prisma.project.findUnique({
    where: { id: params.id },
    include: {
      client: true,
      pic: { select: { id: true, name: true, email: true, role: true, jobTitle: true, divisi: true } },
      members: { include: { user: { select: { id: true, name: true, role: true, jobTitle: true, divisi: true } } } },
      tasks: {
        include: {
          assignee: { select: { id: true, name: true, divisi: true } },
          dependencies: { include: { requiredTask: { select: { id: true, title: true, status: true } } } },
          _count: { select: { comments: true } },
        },
        orderBy: { order: 'asc' },
      },
      briefItems: { orderBy: { order: 'asc' } },
      quotations: { select: { id: true, status: true, quotationNumber: true } },
    },
  })

  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const hrd = (await getHrdFigures().catch(() => new Map())).get(project.id) || null
  const hrdLink = await getHrdLink(project).catch(() => null)
  return NextResponse.json(sanitizeProjectFor(session.user, { ...project, hrd, hrdLink }))
}

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const existingProject = await prisma.project.findUnique({ where: { id: params.id } })
  if (!existingProject) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  // Anggota tim: addMemberIds/removeMemberIds hanya menyentuh orang yang disebut, jadi perubahan
  // orang lain tidak tertimpa. memberIds mengganti seluruh daftar.
  const { memberIds, addMemberIds, removeMemberIds, ...fields } = body
  const hasMemberChange = [memberIds, addMemberIds, removeMemberIds].some(v => v !== undefined)
  if (INPUT_VIA_HRD) delete fields.quotationNumber
  // Klien boleh diganti, tapi tidak boleh dikosongkan lagi
  if ('clientId' in fields && !fields.clientId && existingProject.clientId) {
    return NextResponse.json({ error: 'Klien project tidak boleh dikosongkan' }, { status: 400 })
  }
  // Nilai dari penawaran HRD tidak diubah di PM (akan tertimpa sinkronisasi)
  if ('projectValue' in fields && (await getHrdFigures()).get(params.id)?.value) delete fields.projectValue

  // Evaluation notes on closed projects can be added by any authenticated team
  // member (for shared post-mortem learning), even without general edit rights.
  // (anggota tim tidak termasuk: mengubah anggota tim butuh hak edit project)
  const isEvaluationOnly = !hasMemberChange && Object.keys(fields).length > 0 && Object.keys(fields).every(k => k === 'evaluationNote')
  // Quick-edit on the projects list (divisi/status/tanggal pelaksanaan) is
  // allowed for designated team leads even without general edit rights.
  const isQuickEditOnly = !hasMemberChange && Object.keys(fields).length > 0 && Object.keys(fields).every(k => ['division', 'status', 'startDate', 'picId'].includes(k))

  let addedIds = []
  let removedIds = []
  if (hasMemberChange) {
    const current = (await prisma.projectMember.findMany({ where: { projectId: params.id }, select: { userId: true } })).map(m => m.userId)
    const wanted = Array.isArray(memberIds) ? memberIds : null
    const toAdd = wanted || (Array.isArray(addMemberIds) ? addMemberIds : [])
    const toRemove = wanted ? current.filter(id => !wanted.includes(id)) : (Array.isArray(removeMemberIds) ? removeMemberIds : [])
    addedIds = [...new Set(toAdd)].filter(id => !current.includes(id))
    removedIds = current.filter(id => toRemove.includes(id))
  }

  if (!isEvaluationOnly && !canEditProject(session.user, existingProject)) {
    const quickOk = isQuickEditOnly && canQuickEditProjects(session.user)
    // Koordinator Creative: boleh menambah/mengeluarkan anggota Creative saja
    let creativeMembersOk = false
    if (!quickOk && isCreativeCoordinator(session.user) && hasMemberChange && Object.keys(fields).length === 0) {
      const changed = [...addedIds, ...removedIds]
      const changedUsers = changed.length ? await prisma.user.findMany({ where: { id: { in: changed } }, select: { divisi: true } }) : []
      creativeMembersOk = changed.length > 0 && changedUsers.length === changed.length && changedUsers.every(u => u.divisi === 'CREATIVE')
    }
    if (!quickOk && !creativeMembersOk) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const data = {}
  const allowed = ['name','status','pitchStatus','wonLossReason','vendorWinner','category',
    'budgetTier','eventComplexity','recommendation','picId','clientId','briefDate','submitDate','submitDate2',
    'pitchDuration','startDate','endDate','projectDuration','projectValue','estimasiBudget','notes','evaluationNote','division',
    'quotationNumber','invoiceNumber']

  for (const key of allowed) {
    if (key in fields) {
      if (['briefDate','submitDate','submitDate2','startDate','endDate'].includes(key)) {
        data[key] = fields[key] ? new Date(fields[key]) : null
      } else {
        data[key] = fields[key]
      }
    }
  }

  // Project dengan Tanggal Pelaksanaan: tanggal utama mengikuti jadwal, tidak bisa diubah sendiri.
  if (('startDate' in data || 'endDate' in data) && await prisma.projectDate.count({ where: { projectId: params.id } })) {
    delete data.startDate
    delete data.endDate
  }

  if ('status' in data) data.pitchResult = pitchResultForStatus(data.status, existingProject.pitchResult)

  const project = await prisma.project.update({
    where: { id: params.id },
    data,
    include: { client: true, pic: true },
  })

  if (addedIds.length || removedIds.length) {
    const newMemberIds = addedIds.filter(id => id !== session.user.id)

    if (removedIds.length) {
      await prisma.projectMember.deleteMany({ where: { projectId: params.id, userId: { in: removedIds } } })
    }
    if (addedIds.length) {
      await prisma.projectMember.createMany({
        data: addedIds.map(userId => ({ projectId: params.id, userId })),
        skipDuplicates: true,
      })
    }

    // Notify newly added members
    await Promise.all(newMemberIds.map(userId => notifyUser({
      userId,
      type: 'PROJECT_MEMBER_ADDED',
      title: `Kamu ditambahkan ke project "${project.name}"`,
      message: `${session.user.name} menambahkan kamu sebagai anggota tim project ini.`,
      link: `/projects/${project.id}`,
    })))

    await logAudit({
      userId: session.user.id, action: 'PROJECT_MEMBERS_CHANGE', entity: 'Project', entityId: project.id,
      summary: `${session.user.name} mengubah anggota project ${project.name}`,
      meta: { added: addedIds, removed: removedIds },
    })
  }

  // Log notable field changes + broadcast status change to team
  if (data.status && data.status !== existingProject.status) {
    await logAudit({
      userId: session.user.id, action: 'PROJECT_STATUS_CHANGE', entity: 'Project', entityId: project.id,
      summary: `${session.user.name} mengubah status project ${project.name} dari ${existingProject.status} ke ${data.status}`,
      meta: { from: existingProject.status, to: data.status },
    })

    // Project masuk Preparation (menang) → Koordinator Creative bagi tugas desain
    if (data.status === 'PREPARATION') {
      await notifyCreativeProject(project, { reason: 'preparation', actorId: session.user.id }).catch(() => {})
    }

    // Broadcast ke seluruh anggota tim untuk status krusial
    if (BROADCAST_STATUSES.has(data.status)) {
      const members = await prisma.projectMember.findMany({
        where: { projectId: params.id },
        select: { userId: true },
      })
      const recipientIds = new Set(members.map(m => m.userId))
      if (existingProject.picId) recipientIds.add(existingProject.picId)
      recipientIds.delete(session.user.id) // jangan kirim ke diri sendiri

      const statusLabel = STATUS_LABELS[data.status] ?? data.status
      await Promise.all([...recipientIds].map(userId => notifyUser({
        userId,
        type: 'PROJECT_STATUS_CHANGE',
        title: `Status project "${project.name}" → ${statusLabel}`,
        message: `${session.user.name} mengubah status project dari ${STATUS_LABELS[existingProject.status] ?? existingProject.status} ke ${statusLabel}.`,
        link: `/projects/${project.id}`,
      })))
    }
  }
  if ('projectValue' in data && data.projectValue !== existingProject.projectValue) {
    await logAudit({
      userId: session.user.id, action: 'PROJECT_VALUE_CHANGE', entity: 'Project', entityId: project.id,
      summary: `${session.user.name} mengubah nilai project ${project.name} dari ${existingProject.projectValue ?? '-'} ke ${data.projectValue ?? '-'}`,
      meta: { from: existingProject.projectValue, to: data.projectValue },
    })
  }
  if ('picId' in data && data.picId !== existingProject.picId) {
    await logAudit({
      userId: session.user.id, action: 'PROJECT_PIC_CHANGE', entity: 'Project', entityId: project.id,
      summary: `${session.user.name} mengubah PIC project ${project.name}`,
      meta: { from: existingProject.picId, to: data.picId },
    })
  }

  return NextResponse.json(project)
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canDeleteProject(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  // OWNER bisa force-delete (untuk menghapus duplikat project), role lain tidak bisa
  // hapus project yang masih punya quotation aktif atau invoice aktif
  const isOwner = session.user.role === 'OWNER'
  if (!isOwner) {
    const activeQuotations = await prisma.quotation.count({
      where: { projectId: params.id, status: { in: ['WON', 'APPROVED', 'PENDING_DIRECTOR', 'PENDING_WULAN'] } },
    })
    if (activeQuotations > 0) {
      return NextResponse.json({ error: 'Project memiliki quotation aktif dan tidak bisa dihapus' }, { status: 400 })
    }
    // Invoice terhubung melalui Quotation (tidak ada projectId langsung di Invoice)
    const activeInvoices = await prisma.invoice.count({
      where: {
        quotation: { projectId: params.id },
        status: { not: 'CANCELLED' },
      },
    })
    if (activeInvoices > 0) {
      return NextResponse.json({ error: 'Project memiliki invoice aktif dan tidak bisa dihapus' }, { status: 400 })
    }
  }

  // Putuskan relasi opsional sebelum delete agar tidak kena FK constraint
  // (Quotation.projectId tidak memiliki cascade di DB level)
  await prisma.quotation.updateMany({
    where: { projectId: params.id },
    data: { projectId: null },
  })

  // Path lampiran brief dicatat dulu: barisnya ikut terhapus bersama project
  const briefPaths = await briefFilePaths(params.id)
  await prisma.project.delete({ where: { id: params.id } })
  await removeBriefStorage(briefPaths).catch(e => console.error('[brief-file] gagal hapus', e))

  await logAudit({
    userId: session.user.id,
    action: 'PROJECT_DELETE',
    entity: 'Project',
    entityId: params.id,
    summary: `${session.user.name} menghapus project ${params.id}`,
  })

  return NextResponse.json({ ok: true })
}
