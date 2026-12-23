import { prisma } from '@/lib/prisma'
import { taskCommentLink, personalCommentLink } from '@/lib/commentLink'

// Notifikasi lama tidak menyimpan id komentar (bahkan ada yang hanya /projects/<id>),
// jadi komentarnya dicari dari isi pesan: "Nama: isi komentar (200 huruf pertama)".
const WINDOW_MS = 10 * 60 * 1000 // notifikasi dibuat setelah komentar; kirim WA bisa memperlambat

/** Tujuan klik notifikasi komentar. Bila komentarnya tidak ketemu, link tersimpan dipakai apa adanya. */
export async function resolveCommentLink(notif) {
  const { link, message, createdAt, userId, type } = notif
  if (!link || !type?.startsWith('TASK_COMMENT')) return link

  const [path, search = ''] = link.split('?')
  const query = new URLSearchParams(search)
  const [, kind, id] = query.get('komentar')?.match(/^(task|personal)-(.+)$/) || []
  const projectId = path.match(/^\/projects\/([^/]+)$/)?.[1]
  const commentId = query.get('c')
  const around = commentId
    ? { id: commentId }
    : { createdAt: { gte: new Date(createdAt.getTime() - WINDOW_MS), lte: createdAt } }

  if (kind === 'personal') {
    const rows = await prisma.personalTaskComment.findMany({ where: { personalTaskId: id, ...around }, orderBy: { createdAt: 'desc' } })
    const authors = await prisma.user.findMany({ where: { id: { in: rows.map(r => r.authorId) } }, select: { id: true, name: true } })
    const nameOf = Object.fromEntries(authors.map(a => [a.id, a.name]))
    const hit = commentId ? rows[0] : rows.find(r => `${nameOf[r.authorId]}: ${r.content.slice(0, 200)}` === message)
    return personalCommentLink(id, hit?.id)
  }

  if (!id && !projectId) return link
  const rows = await prisma.taskComment.findMany({
    where: { ...around, ...(id ? { taskId: id } : { task: { projectId } }) },
    include: { author: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  })
  const hit = commentId ? rows[0] : rows.find(r => `${r.author?.name}: ${r.content.slice(0, 200)}` === message)
  const taskId = hit?.taskId || id
  if (!taskId) return link
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { id: true, projectId: true, assigneeId: true, status: true } })
  return task ? taskCommentLink({ task, userId, commentId: hit?.id }) : link
}
