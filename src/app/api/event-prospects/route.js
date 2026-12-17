import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { logAudit } from '@/lib/audit'
import { canEditProspects } from '@/lib/eventCalendar'
import { parseProspectInput, PROSPECT_SELECT } from '@/lib/eventProspects'

export const dynamic = 'force-dynamic'

/** POST /api/event-prospects — tambah potensi event (Owner, Direktur, PM/Produser). */
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditProspects(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  const { data, error } = await parseProspectInput(body)
  if (error) return NextResponse.json({ error }, { status: 400 })
  const p = await prisma.eventProspect.create({ data: { ...data, createdById: session.user.id }, select: PROSPECT_SELECT })
  await logAudit({
    userId: session.user.id, action: 'PROSPECT_CREATE', entity: 'EventProspect', entityId: p.id,
    summary: `${session.user.name} menambah potensi event "${p.name}"`,
  }).catch(() => {})
  return NextResponse.json(p, { status: 201 })
}
