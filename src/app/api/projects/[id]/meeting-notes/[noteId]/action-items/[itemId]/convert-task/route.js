import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { isLimitedProjectViewer } from '@/lib/projectAccess'
import { notifyCreativeTaskAssigned } from '@/lib/creativeNotify'
import { actionText } from '@/lib/momFields'
import { ensureMomColumns } from '@/lib/momColumns'

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (isLimitedProjectViewer(session.user)) return NextResponse.json({ error: 'Akses lihat saja' }, { status: 403 })

  await ensureMomColumns()
  const item = await prisma.meetingActionItem.findUnique({
    where: { id: params.itemId },
    include: { meetingNote: true },
  })
  if (!item || item.meetingNote.projectId !== params.id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (item.taskId) return NextResponse.json({ error: 'Sudah dikonversi ke Task' }, { status: 400 })

  const task = await prisma.task.create({
    data: {
      projectId: params.id,
      title: item.picName ? `${actionText(item)} (PIC: ${item.picName})` : actionText(item),
      assigneeId: item.assigneeId || null,
      assignedAt: item.assigneeId ? new Date() : null,
      dueDate: item.dueDate || null,
      priority: 'MEDIUM',
    },
  })

  if (task.assigneeId) {
    const [assignee, project] = await Promise.all([
      prisma.user.findUnique({ where: { id: task.assigneeId }, select: { id: true, name: true, divisi: true } }),
      prisma.project.findUnique({ where: { id: params.id }, select: { id: true, name: true, client: { select: { name: true } } } }),
    ])
    await notifyCreativeTaskAssigned({ taskTitle: task.title, assignee, actor: session.user, project }).catch(() => {})
  }

  await prisma.meetingActionItem.update({
    where: { id: params.itemId },
    data: { taskId: task.id },
  })

  return NextResponse.json({ task })
}
