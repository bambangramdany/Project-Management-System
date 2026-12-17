import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { logAudit } from '@/lib/audit'
import { canEditProspects } from '@/lib/eventCalendar'
import { parseProspectInput, PROSPECT_SELECT } from '@/lib/eventProspects'

export const dynamic = 'force-dynamic'

async function guard() {
  const session = await getServerSession(authOptions)
  if (!session) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!canEditProspects(session.user)) return { res: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { session }
}

/** GET — untuk mengisi form "Jadikan project". */
export async function GET(_req, { params }) {
  const { session, res } = await guard(); if (res) return res
  const p = await prisma.eventProspect.findUnique({ where: { id: params.id }, select: PROSPECT_SELECT })
  if (!p) return NextResponse.json({ error: 'Potensi tidak ditemukan' }, { status: 404 })
  return NextResponse.json(p)
}

/** PATCH — ubah isian, atau { status: 'CANCELLED' | 'OPEN' }. */
export async function PATCH(req, { params }) {
  const { session, res } = await guard(); if (res) return res
  const cur = await prisma.eventProspect.findUnique({ where: { id: params.id }, select: { id: true, name: true, status: true } })
  if (!cur) return NextResponse.json({ error: 'Potensi tidak ditemukan' }, { status: 404 })
  if (cur.status === 'CONVERTED') return NextResponse.json({ error: 'Potensi ini sudah dijadikan project' }, { status: 409 })
  const body = await req.json().catch(() => ({}))
  let data
  if (body.status !== undefined) {
    if (!['CANCELLED', 'OPEN'].includes(body.status)) return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 })
    data = { status: body.status }
  } else {
    const r = await parseProspectInput(body)
    if (r.error) return NextResponse.json({ error: r.error }, { status: 400 })
    data = r.data
  }
  const p = await prisma.eventProspect.update({ where: { id: cur.id }, data, select: PROSPECT_SELECT })
  await logAudit({
    userId: session.user.id, action: 'PROSPECT_UPDATE', entity: 'EventProspect', entityId: p.id,
    summary: `${session.user.name} ${data.status === 'CANCELLED' ? 'membatalkan' : 'mengubah'} potensi event "${p.name}"`,
  }).catch(() => {})
  return NextResponse.json(p)
}

export async function DELETE(_req, { params }) {
  const { session, res } = await guard(); if (res) return res
  const cur = await prisma.eventProspect.findUnique({ where: { id: params.id }, select: { id: true, name: true } })
  if (!cur) return NextResponse.json({ error: 'Potensi tidak ditemukan' }, { status: 404 })
  await prisma.eventProspect.delete({ where: { id: cur.id } })
  await logAudit({
    userId: session.user.id, action: 'PROSPECT_DELETE', entity: 'EventProspect', entityId: cur.id,
    summary: `${session.user.name} menghapus potensi event "${cur.name}"`,
  }).catch(() => {})
  return NextResponse.json({ ok: true })
}
