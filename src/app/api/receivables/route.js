import { getServerSession } from 'next-auth'
import { getHrdFigures, billableValue } from '@/lib/hrdFigures'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isFinanceDirector } from '@/lib/rbac'
import { logAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'
import { validateCoverage } from '@/lib/quotationBilling'
import { resolveClientForReceivable } from '@/lib/clientResolve'
import { syncInvoiceStages } from '@/lib/invoiceStages'

function canManageReceivables(user) {
  return user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF' || isFinanceDirector(user)
}

function canViewReceivables(user) {
  return canManageReceivables(user) || user.role === 'DIRECTOR'
}

// Status project yang dianggap aktif / layak ditagih
const BILLABLE_STATUSES = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewReceivables(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status') // UNPAID | PAID | all

  // ?summary=1 → hanya total (kartu ringkasan halaman Invoice) — hitungan sama dengan halaman Piutang
  if (searchParams.get('summary') === '1') {
    const rows = await prisma.receivable.findMany({ select: { status: true, amount: true } })
    const unpaid = rows.filter(r => r.status === 'UNPAID'), paid = rows.filter(r => r.status === 'PAID')
    return NextResponse.json({
      totalUnpaid: unpaid.reduce((s, r) => s + r.amount, 0), unpaidCount: unpaid.length,
      totalPaid: paid.reduce((s, r) => s + r.amount, 0), paidCount: paid.length,
    })
  }

  // Ambil receivables yang sudah ada (manual + confirmed draft)
  const where = {}
  if (status && status !== 'all') where.status = status

  const existing = await prisma.receivable.findMany({
    where,
    include: {
      project: { select: { id: true, name: true, client: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  })

  // Cari project yang punya projectValue tapi belum ada receivable
  const linkedProjectIds = new Set(existing.filter(r => r.projectId).map(r => r.projectId))

  const autoProjects = await prisma.project.findMany({
    where: {
      projectValue: { gt: 0 },
      status: { in: BILLABLE_STATUSES },
      id: { notIn: [...linkedProjectIds] },
    },
    select: {
      id: true, name: true,
      projectValue: true,
      client: { select: { name: true } },
    },
  })

  const hrd = await getHrdFigures()

  // Jadikan sebagai draft receivable virtual (belum tersimpan di DB)
  // Finance bisa klik "Buat Invoice" untuk confirm → save ke DB
  const drafts = autoProjects.map(p => ({
    id:                `__draft_${p.id}`,
    projectId:         p.id,
    isDraft:           true,
    isVirtual:         true,              // hanya tampil di UI, belum di DB
    clientName:        p.client?.name || '',
    financeProjectName: null,
    invoiceNumber:     null,
    poNumber:          null,
    taxInvoiceNumber:  null,
    amount:            billableValue(p, hrd),
    issueDate:         null,
    dueDate:           null,
    status:            'UNPAID',
    paidAt:            null,
    paidAmount:        null,
    pphAmount:         0,
    notes:             null,
    project: { id: p.id, name: p.name, client: p.client },
    createdAt:         null,
  }))

  const all = [...drafts, ...existing]
  const totalUnpaid = existing.filter(r => r.status === 'UNPAID').reduce((s, r) => s + r.amount, 0)
  // Nilai invoice (sama dengan financeData.getReceivables) → belum dibayar + sudah dibayar = total ditagih
  const totalPaid   = existing.filter(r => r.status === 'PAID').reduce((s, r) => s + r.amount, 0)

  return NextResponse.json({ receivables: all, totalUnpaid, totalPaid })
  } catch (e) {
    console.error('GET /api/receivables error:', e)
    return NextResponse.json({ error: 'Gagal memuat piutang' }, { status: 500 })
  }
}

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageReceivables(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const amount = parseFloat(body.amount)

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'Nominal invoice tidak valid' }, { status: 400 })
  }
  // Form piutang memilih klien dari master Klien (clientId) → nama resmi, tanpa salah ketik.
  // Tanpa clientId (mis. konfirmasi draft dari project) tetap memakai clientName yang dikirim.
  if (body.clientId) {
    const rc = await resolveClientForReceivable({ clientId: body.clientId, projectId: body.projectId || null, user: session.user })
    if (rc.error) return NextResponse.json({ error: rc.error }, { status: rc.status })
    body.clientName = rc.client.name
  }
  if (!body.clientName || !String(body.clientName).trim()) {
    return NextResponse.json({ error: 'Nama klien wajib diisi' }, { status: 400 })
  }

  // Quotation (utama / Add Cost) yang tercakup piutang ini → tidak muncul lagi sebagai belum ditagih
  let coverIds = []
  if (body.projectId && body.quotationIds) {
    const cov = await validateCoverage(body.projectId, body.quotationIds)
    if (cov.error) return NextResponse.json({ error: cov.error }, { status: 409 })
    coverIds = cov.ids
  }

  try {
  const receivable = await prisma.receivable.create({
    data: {
      projectId:         body.projectId || null,
      invoiceNumber:     body.invoiceNumber || null,
      poNumber:          body.poNumber || null,
      taxInvoiceNumber:  body.taxInvoiceNumber || null,
      clientName:        body.clientName.trim(),
      financeProjectName: body.financeProjectName || null,
      amount,
      issueDate: body.issueDate ? new Date(body.issueDate) : null,
      dueDate:   body.dueDate   ? new Date(body.dueDate)   : null,
      sentAt:    body.sentAt    ? new Date(body.sentAt)    : null,
      receivedAt: body.receivedAt ? new Date(body.receivedAt) : null,
      expectedPaymentDate: body.expectedPaymentDate ? new Date(body.expectedPaymentDate) : null,
      notes:     body.notes     || null,
      isDraft:   false,
    },
    include: { project: { select: { id: true, name: true, client: { select: { name: true } } } } },
  })

  if (coverIds.length) {
    await prisma.quotation.updateMany({ where: { id: { in: coverIds } }, data: { billedReceivableId: receivable.id } })
  }

  await logAudit({
    userId: session.user.id, action: 'RECEIVABLE_CREATE', entity: 'Receivable', entityId: receivable.id,
    summary: `${session.user.name} menambahkan piutang dari ${receivable.clientName} sebesar Rp ${Math.round(amount).toLocaleString('id-ID')}`,
  })

  await syncInvoiceStages().catch(e => console.error('[invoice-stages] sync gagal', e))
  return NextResponse.json(receivable, { status: 201 })
  } catch (e) {
    console.error('POST /api/receivables error:', e)
    return NextResponse.json({ error: 'Gagal menyimpan piutang' }, { status: 500 })
  }
}
