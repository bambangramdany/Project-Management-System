import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isFinanceDirector } from '@/lib/rbac'
import { loadInvoiceTracking, syncInvoiceStages } from '@/lib/invoiceStages'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Tracking Invoice: dilihat seluruh direksi + Finance; diisi Finance (Bima, Antoni) & Direktur Finance (Anung).
function canEditInvoiceTracking(user) {
  return !!user && (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role) || isFinanceDirector(user))
}
function canViewInvoiceTracking(user) {
  return !!user && (canEditInvoiceTracking(user) || user.role === 'DIRECTOR')
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const data = await loadInvoiceTracking()
  return NextResponse.json({ ...data, canEdit: canEditInvoiceTracking(session.user) })
}

// Tandai project "sudah ditagih di luar aplikasi" (action: 'skip') atau batalkan tanda itu ('unskip').
// Tidak membuat piutang / kas — hanya mengeluarkan project dari daftar & menutup to-do tahap 1.
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  if (!body.projectId) return NextResponse.json({ error: 'projectId wajib' }, { status: 400 })
  const project = await prisma.project.findUnique({ where: { id: body.projectId }, select: { id: true } })
  if (!project) return NextResponse.json({ error: 'Project tidak ditemukan' }, { status: 404 })

  if (body.action === 'skip') {
    const note = (body.note || '').toString().trim().slice(0, 500) || null
    await prisma.invoiceSkip.upsert({
      where: { projectId: project.id },
      create: { projectId: project.id, note, skippedById: session.user.id, skippedByName: session.user.name || null },
      update: { note, skippedById: session.user.id, skippedByName: session.user.name || null },
    })
  } else if (body.action === 'unskip') {
    await prisma.invoiceSkip.deleteMany({ where: { projectId: project.id } })
  } else {
    return NextResponse.json({ error: 'action tidak dikenal' }, { status: 400 })
  }
  await syncInvoiceStages().catch(e => console.error('[invoice-stages] sync gagal', e))
  return NextResponse.json({ ok: true })
}
