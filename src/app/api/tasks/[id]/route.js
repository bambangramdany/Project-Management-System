import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { NextResponse } from 'next/server'
import { parseCategoryInput } from '@/lib/taskCategories'
import { isLimitedProjectViewer } from '@/lib/projectAccess'

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
  const body = await req.json()
  const { status } = body

  const existing = await prisma.task.findUnique({ where: { id: params.id }, select: { assigneeId: true, projectId: true, title: true, status: true } })
  if (!existing) return NextResponse.json({ error: 'Task tidak ditemukan' }, { status: 404 })

  // Akses terbatas: hanya boleh mengisi/mengubah kategori tugas miliknya sendiri
  // (dari Tugas Saya); progress di-update lewat /api/my-tasks/progress.
  if (isLimitedProjectViewer(session.user)) {
    const onlyCategory = Object.keys(body).every(k => ['categoryGroup', 'categoryDetail', 'categoryOther'].includes(k))
    if (!onlyCategory || existing.assigneeId !== session.user.id) {
      return NextResponse.json({ error: 'Akses lihat saja' }, { status: 403 })
    }
  }

  const hasCategoryInput = 'categoryGroup' in body || 'categoryDetail' in body
  const cat = hasCategoryInput ? parseCategoryInput(body) : { data: null }
  if (cat.error) return NextResponse.json({ error: cat.error }, { status: 400 })
  const assigneeChanged = body.assigneeId !== undefined && (body.assigneeId || null) !== existing.assigneeId

  // Enforce dependency lock: cannot complete task if required tasks are not done
  if (status === 'DONE') {
    const deps = await prisma.taskDependency.findMany({
      where: { dependentTaskId: params.id },
      include: { requiredTask: true },
    })
    const blocked = deps.filter(d => d.requiredTask.status !== 'DONE')
    if (blocked.length > 0) {
      return NextResponse.json(
        { error: `Task terkunci. Selesaikan dulu: ${blocked.map(d => d.requiredTask.title).join(', ')}` },
        { status: 400 }
      )
    }
  }

  const task = await prisma.task.update({
    where: { id: params.id },
    data: {
      ...(status && { status }),
      ...(body.title && { title: body.title }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId }),
      ...(assigneeChanged && { assignedAt: body.assigneeId ? new Date() : null }),
      ...(hasCategoryInput && (cat.data || { categoryGroup: null, categoryDetail: null, categoryOther: null })),
      ...(status && status !== existing.status && { completedAt: status === 'DONE' ? new Date() : null }),
      ...(body.priority && { priority: body.priority }),
      ...(body.dueDate !== undefined && { dueDate: body.dueDate ? new Date(body.dueDate) : null }),
      ...(body.openEnded !== undefined && { openEnded: body.openEnded }),
    },
    include: { assignee: { select: { id: true, name: true } } },
  })

  // Notify newly assigned person
  if (body.assigneeId !== undefined && body.assigneeId && body.assigneeId !== existing?.assigneeId && body.assigneeId !== session.user.id) {
    const project = await prisma.project.findUnique({ where: { id: existing.projectId }, select: { code: true, name: true } })
    await notifyUser({
      userId: body.assigneeId,
      type: 'TASK_ASSIGNED',
      title: 'Task baru ditugaskan untukmu',
      message: `${task.title} — ${project?.code} ${project?.name}`,
      link: `/projects/${existing.projectId}`,
    })
  }

  // When task is done, unblock dependents that now have all requirements met
  if (status === 'DONE') {
    const dependents = await prisma.taskDependency.findMany({
      where: { requiredTaskId: params.id },
      select: { dependentTaskId: true },
    })
    for (const { dependentTaskId } of dependents) {
      const allDeps = await prisma.taskDependency.findMany({
        where: { dependentTaskId },
        include: { requiredTask: true },
      })
      const allDone = allDeps.every(d => d.requiredTask.status === 'DONE')
      if (allDone) {
        await prisma.task.updateMany({
          where: { id: dependentTaskId, status: 'BLOCKED' },
          data: { status: 'TODO' },
        })
      }
    }
  }

  // When undoing done, re-block dependents
  if (status && status !== 'DONE') {
    const dependents = await prisma.taskDependency.findMany({
      where: { requiredTaskId: params.id },
      select: { dependentTaskId: true },
    })
    for (const { dependentTaskId } of dependents) {
      await prisma.task.updateMany({
        where: { id: dependentTaskId, status: { notIn: ['DONE', 'BLOCKED'] } },
        data: { status: 'BLOCKED' },
      })
    }
  }

  return NextResponse.json(task)
  } catch (e) {
    console.error('PATCH /api/tasks/[id] error:', e)
    return NextResponse.json({ error: 'Gagal memperbarui task' }, { status: 500 })
  }
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (isLimitedProjectViewer(session.user)) return NextResponse.json({ error: 'Akses lihat saja' }, { status: 403 })

  try {
    await prisma.task.delete({ where: { id: params.id } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('DELETE /api/tasks/[id] error:', e)
    return NextResponse.json({ error: 'Gagal menghapus task' }, { status: 500 })
  }
}
