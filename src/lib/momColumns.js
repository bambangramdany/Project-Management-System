import { prisma } from '@/lib/prisma'

// Kolom MoM tambahan (Des 2026). Dibuat otomatis, jadi deploy tidak butuh SQL manual.
const MOM_COLUMN_SQL = [
  'ALTER TABLE "MeetingNote" ADD COLUMN IF NOT EXISTS "location" TEXT',
  'ALTER TABLE "MeetingNote" ADD COLUMN IF NOT EXISTS "clientAttendees" TEXT',
  'ALTER TABLE "MeetingNote" ADD COLUMN IF NOT EXISTS "files" JSONB',
  'ALTER TABLE "MeetingActionItem" ADD COLUMN IF NOT EXISTS "detail" TEXT',
  'ALTER TABLE "MeetingActionItem" ADD COLUMN IF NOT EXISTS "followUp" TEXT',
  'ALTER TABLE "MeetingActionItem" ADD COLUMN IF NOT EXISTS "picName" TEXT',
  'ALTER TABLE "MeetingActionItem" ADD COLUMN IF NOT EXISTS "order" INTEGER NOT NULL DEFAULT 0',
]

let ready = false
export async function ensureMomColumns() {
  if (ready) return
  for (const sql of MOM_COLUMN_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  ready = true
}

export const MOM_INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  actionItems: {
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    include: {
      assignee: { select: { id: true, name: true } },
      task: { select: { id: true, status: true } },
    },
  },
}
