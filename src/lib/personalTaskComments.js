import { prisma } from '@/lib/prisma'
import { getTeamDivisions } from '@/lib/teamView'

// Tabel dibuat otomatis (IF NOT EXISTS) supaya tidak perlu prisma db push manual.
const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "PersonalTaskComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "personalTaskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE INDEX IF NOT EXISTS "PersonalTaskComment_personalTaskId_idx" ON "PersonalTaskComment"("personalTaskId")',
]

let tableReady = false
export async function ensurePersonalTaskCommentTable() {
  if (tableReady) return
  for (const sql of TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

// Boleh lihat/komentar: pemilik tugas, OWNER, atau atasan yang memantau divisi pemilik tugas.
export async function personalTaskAccess(user, id) {
  const task = await prisma.personalTask.findUnique({
    where: { id },
    select: { id: true, title: true, userId: true, user: { select: { divisi: true } } },
  })
  if (!task) return { ok: false, status: 404, error: 'Tugas tidak ditemukan' }
  if (task.userId === user.id) return { ok: true, task }
  const divs = getTeamDivisions(user)
  if (divs === null || divs.includes(task.user?.divisi || 'EVENT')) return { ok: true, task }
  return { ok: false, status: 403, error: 'Tidak punya akses ke tugas ini' }
}

export async function listPersonalTaskComments(personalTaskId) {
  await ensurePersonalTaskCommentTable()
  const rows = await prisma.personalTaskComment.findMany({ where: { personalTaskId }, orderBy: { createdAt: 'asc' } })
  return withAuthors(rows)
}

export async function addPersonalTaskComment(personalTaskId, authorId, content) {
  await ensurePersonalTaskCommentTable()
  const row = await prisma.personalTaskComment.create({ data: { personalTaskId, authorId, content } })
  return (await withAuthors([row]))[0]
}

export async function deletePersonalTaskComments(where) {
  await ensurePersonalTaskCommentTable()
  await prisma.personalTaskComment.deleteMany({ where })
}

async function withAuthors(rows) {
  const ids = [...new Set(rows.map(r => r.authorId))]
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []
  const byId = Object.fromEntries(users.map(u => [u.id, u]))
  return rows.map(r => ({ ...r, author: byId[r.authorId] || { id: r.authorId, name: '—' } }))
}
