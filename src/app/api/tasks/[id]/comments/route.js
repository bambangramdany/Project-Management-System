import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { sendPushToUsers } from '@/lib/push'
import { NextResponse } from 'next/server'
import { checkProjectRead } from '@/lib/projectAccessServer'
import { taskCommentLink, personalCommentLink } from '@/lib/commentLink'
import { personalTaskAccess, listPersonalTaskComments, addPersonalTaskComment, commentAuthorIds } from '@/lib/personalTaskComments'

// Tugas personal (Tugas Saya) memakai rute yang sama dengan ?kind=personal.
// Tanpa kind, id yang bukan task project dicoba sebagai tugas personal.
async function isPersonal(req, id) {
  if (new URL(req.url).searchParams.get('kind') === 'personal') return true
  const t = await prisma.task.findUnique({ where: { id }, select: { id: true } })
  return !t
}

async function taskReadAccess(user, taskId) {
  const t = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } })
  if (!t) return { ok: false, status: 404, error: 'Task tidak ditemukan' }
  return checkProjectRead(user, t.projectId)
}

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (await isPersonal(req, params.id)) {
    const pa = await personalTaskAccess(session.user, params.id)
    if (!pa.ok) return NextResponse.json({ error: pa.error }, { status: pa.status })
    return NextResponse.json(await listPersonalTaskComments(params.id))
  }

  const access = await taskReadAccess(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const comments = await prisma.taskComment.findMany({
    where: { taskId: params.id },
    include: { author: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json(comments)
}

// WA hanya untuk komentar dari direksi dan manajemen; balasan staf tidak perlu dikirim ke WA.
const WA_AUTHOR_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']

// Kirim ke lonceng dan push HP (+ WA bila penulisnya direksi/manajemen dan penerima punya nomor).
// Link membuka panel komentar tepat di komentarnya, di Tugas Saya atau halaman project (lib/commentLink).
async function notifyComment(targets, author, content) {
  const message = `${author.name}: ${content.slice(0, 200)}`
  const whatsapp = WA_AUTHOR_ROLES.includes(author.role)
  for (const [userId, t] of targets) {
    await notifyUser({ userId, type: t.type, title: t.title, message, link: t.link, whatsapp })
    try {
      await sendPushToUsers([userId], { title: t.title, body: message, url: t.link, tag: t.tag })
    } catch (e) {
      console.error('[komentar] push gagal', e?.message || e)
    }
  }
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const me = session.user.id

  const { content: raw } = await req.json().catch(() => ({}))
  const content = raw?.trim()
  if (!content) return NextResponse.json({ error: 'Komentar tidak boleh kosong' }, { status: 400 })

  // ── Tugas personal ──
  if (await isPersonal(req, params.id)) {
    const pa = await personalTaskAccess(session.user, params.id)
    if (!pa.ok) return NextResponse.json({ error: pa.error }, { status: pa.status })
    const earlier = await commentAuthorIds('personal', params.id)
    const comment = await addPersonalTaskComment(params.id, me, content)

    const link = personalCommentLink(params.id, comment.id)
    const tag = `komentar-personal-${params.id}`
    const targets = new Map()
    if (pa.task.userId !== me) {
      targets.set(pa.task.userId, { type: 'TASK_COMMENT', title: `Komentar baru di tugas "${pa.task.title}"`, link, tag })
    }
    // Balasan: yang sebelumnya ikut berkomentar juga diberi tahu
    for (const uid of earlier) {
      if (uid === me || targets.has(uid)) continue
      targets.set(uid, { type: 'TASK_COMMENT_REPLY', title: `Balasan di tugas "${pa.task.title}"`, link, tag })
    }
    await notifyComment(targets, session.user, content)
    return NextResponse.json(comment)
  }

  // ── Task project ──
  const access = await taskReadAccess(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const task = await prisma.task.findUnique({
    where: { id: params.id },
    include: {
      assignee: { select: { id: true, name: true } },
      project: { select: { id: true, name: true, picId: true, members: { include: { user: { select: { id: true, name: true } } } } } },
    },
  })
  if (!task) return NextResponse.json({ error: 'Task tidak ditemukan' }, { status: 404 })

  const earlier = await commentAuthorIds('task', params.id)
  const comment = await prisma.taskComment.create({
    data: { taskId: params.id, authorId: me, content },
    include: { author: { select: { id: true, name: true } } },
  })

  // Kandidat @mention: PIC + anggota project
  const candidates = [
    ...(task.project.picId ? [{ id: task.project.picId, name: (await prisma.user.findUnique({ where: { id: task.project.picId }, select: { name: true } }))?.name }] : []),
    ...task.project.members.map(m => m.user),
  ].filter(c => c.name)

  const tag = `komentar-task-${task.id}`
  const linkFor = userId => taskCommentLink({ task, userId, commentId: comment.id })
  const targets = new Map()

  for (const c of candidates) {
    const t = c.name.replace(/\s+/g, '_').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`@${t}\\b`, 'i').test(content) && c.id !== me && !targets.has(c.id)) {
      targets.set(c.id, { type: 'TASK_COMMENT_MENTION', title: `Anda disebut di task "${task.title}"`, link: linkFor(c.id), tag })
    }
  }
  if (task.assigneeId && task.assigneeId !== me && !targets.has(task.assigneeId)) {
    targets.set(task.assigneeId, { type: 'TASK_COMMENT', title: `Komentar baru di task "${task.title}"`, link: linkFor(task.assigneeId), tag })
  }
  for (const uid of earlier) {
    if (uid === me || targets.has(uid)) continue
    targets.set(uid, { type: 'TASK_COMMENT_REPLY', title: `Balasan di task "${task.title}"`, link: linkFor(uid), tag })
  }
  await notifyComment(targets, session.user, content)

  return NextResponse.json(comment)
}
