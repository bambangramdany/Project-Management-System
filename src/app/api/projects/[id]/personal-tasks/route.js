import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { checkProjectRead } from '@/lib/projectAccessServer'

export const dynamic = 'force-dynamic'

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const tasks = await prisma.personalTask.findMany({
    // Tugas terbuka + tahapan invoicing Finance yang sudah selesai (agar PIC melihat progres invoicing)
    where: { projectId: params.id, OR: [{ status: { not: 'DONE' } }, { description: { contains: '[inv-queue:' } }] },
    include: { user: { select: { id: true, name: true } } },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
  })
  return NextResponse.json(tasks)
}
