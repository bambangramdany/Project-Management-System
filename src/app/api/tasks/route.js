import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { parseCategoryInput, requiresCategory } from '@/lib/taskCategories'
import { isLimitedProjectViewer, isCreativeCoordinator } from '@/lib/projectAccess'
import { canEditProject } from '@/lib/rbac'
import { notifyCreativeTaskAssigned } from '@/lib/creativeNotify'
import { projectLabel } from '@/lib/projectLabel'

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (isLimitedProjectViewer(session.user)) return NextResponse.json({ error: 'Akses lihat saja' }, { status: 403 })

  try {
    const body = await req.json()

    if (!body.projectId || !body.title) {
      return NextResponse.json({ error: 'projectId dan title wajib diisi' }, { status: 400 })
    }

    const cat = parseCategoryInput(body)
    if (cat.error) return NextResponse.json({ error: cat.error }, { status: 400 })
    const assignee = body.assigneeId
      ? await prisma.user.findUnique({ where: { id: body.assigneeId }, select: { id: true, name: true, role: true, divisi: true } })
      : null

    // Direktur di project divisi lain: hanya Koordinator Creative, dan hanya untuk anggota Creative
    const project = await prisma.project.findUnique({ where: { id: body.projectId }, select: { id: true, name: true, division: true, picId: true, client: { select: { name: true } } } })
    if (!project) return NextResponse.json({ error: 'Project tidak ditemukan' }, { status: 404 })
    if (session.user.role === 'DIRECTOR' && !canEditProject(session.user, project)) {
      if (!isCreativeCoordinator(session.user) || assignee?.divisi !== 'CREATIVE') {
        return NextResponse.json({ error: 'Di project divisi lain, Direktur Creative hanya bisa memberi task ke anggota Creative' }, { status: 403 })
      }
    }

    if (body.assigneeId && !cat.data) {
      if (requiresCategory(assignee)) {
        return NextResponse.json({ error: 'Kategori tugas wajib diisi untuk anggota tim ini', needCategory: true }, { status: 400 })
      }
    }

    const lastTask = await prisma.task.findFirst({
      where: { projectId: body.projectId },
      orderBy: { order: 'desc' },
    })

    const task = await prisma.task.create({
      data: {
        projectId: body.projectId,
        title: body.title,
        description: body.description || null,
        assigneeId: body.assigneeId || null,
        assignedAt: body.assigneeId ? new Date() : null,
        ...(cat.data || {}),
        status: body.status || 'TODO',
        priority: body.priority || 'MEDIUM',
        startDate: body.startDate ? new Date(body.startDate) : null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        openEnded: body.openEnded || false,
        order: (lastTask?.order ?? 0) + 1,
      },
      include: { assignee: { select: { id: true, name: true } } },
    })

    // Add dependencies
    if (body.dependsOn?.length) {
      await prisma.taskDependency.createMany({
        data: body.dependsOn.map(reqId => ({ dependentTaskId: task.id, requiredTaskId: reqId })),
        skipDuplicates: true,
      })
    }

    // Info ke Koordinator Creative jika PM memberi task langsung ke anggota Creative
    await notifyCreativeTaskAssigned({ taskTitle: task.title, assignee, actor: session.user, project }).catch(() => {})

    // Notify assignee of new task
    if (task.assigneeId && task.assigneeId !== session.user.id) {
      const project = await prisma.project.findUnique({ where: { id: body.projectId }, select: { name: true, client: { select: { name: true } } } })
      await notifyUser({
        userId: task.assigneeId,
        type: 'TASK_ASSIGNED',
        title: 'Task baru ditugaskan untukmu',
        message: `${task.title} · ${project ? projectLabel(project) : ''}`,
        link: `/projects/${body.projectId}`,
      }).catch(() => {})
    }

    return NextResponse.json(task, { status: 201 })
  } catch (e) {
    console.error('POST /api/tasks error:', e)
    return NextResponse.json({ error: 'Gagal membuat task' }, { status: 500 })
  }
}
