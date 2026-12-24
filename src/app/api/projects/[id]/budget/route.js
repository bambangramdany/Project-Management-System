import { getHrdFigures, getHrdLink } from '@/lib/hrdFigures'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canViewBudget, canEditBudget, canViewMargin, canEditProjectValue, canLockBudget } from '@/lib/rbac'
import { logAudit } from '@/lib/audit'
import { EXPENSE_CATEGORIES } from '@/lib/constants'
import { NextResponse } from 'next/server'
import { INPUT_VIA_HRD } from '@/lib/hrdInput'
import { projectActualCost } from '@/lib/financeData'

// Replace semua titipan entries untuk satu budget item
async function upsertTitipanEntries(budgetItemId, entries) {
  const keepIds = entries.filter(e => e.id).map(e => e.id)
  await prisma.projectBudgetItemTitipanEntry.deleteMany({
    where: { budgetItemId, id: { notIn: keepIds.length ? keepIds : ['__none__'] } },
  })
  await Promise.all(entries.map(e => {
    const data = {
      vendorName: e.vendorName || '',
      amount: parseFloat(e.amount) || 0,
      note: e.note || null,
      isPaid: !!e.isPaid,
      paidAt: e.isPaid && e.paidAt ? new Date(e.paidAt) : (e.isPaid ? new Date() : null),
    }
    if (e.id) return prisma.projectBudgetItemTitipanEntry.update({ where: { id: e.id }, data })
    return prisma.projectBudgetItemTitipanEntry.create({ data: { ...data, budgetItemId } })
  }))
}

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const project = await prisma.project.findUnique({
    where: { id: params.id },
    include: { budgetLockedBy: { select: { id: true, name: true } } },
  })
  if (!project) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })

  if (!canViewBudget(session.user, project)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const items = await prisma.projectBudgetItem.findMany({
    where: { projectId: params.id },
    orderBy: { order: 'asc' },
    include: {
      payments: { select: { id: true, amount: true, status: true, vendor: true, createdAt: true } },
      titipanEntries: { orderBy: { createdAt: 'asc' } },
      vendor: { select: { id: true, name: true, bankName: true, bankAccountNumber: true, accountHolder: true, npwp: true, phone: true } },
    },
  })
  // Status of each forecast item is derived from its linked payment requests
  const budgetItems = items.map(item => {
    const active = item.payments.filter(p => p.status !== 'REJECTED')
    const requested = active.reduce((sum, p) => sum + p.amount, 0)
    const paid = active.filter(p => p.status === 'PAID').reduce((sum, p) => sum + p.amount, 0)
    let paymentStatus = 'BELUM_DIAJUKAN'
    if (active.length > 0) {
      if (active.every(p => p.status === 'PAID')) paymentStatus = 'LUNAS'
      else if (active.some(p => p.status === 'PAID')) paymentStatus = 'SEBAGIAN'
      else if (active.some(p => p.status === 'APPROVED_BY_DIRECTOR')) paymentStatus = 'DISETUJUI'
      else paymentStatus = 'DIAJUKAN'
    }
    const base = item.actualAmount ?? item.quotedAmount
    return { ...item, requestedTotal: requested, paidTotal: paid, remaining: base - paid, paymentStatus }
  })
  const canNote = ['OWNER', 'FINANCE', 'FINANCE_STAFF', 'DIRECTOR'].includes(session.user.role)
  // Titipan hanya visible untuk Owner/Director/Finance/PM
  const canSeeTitipan = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF', 'PROJECT_MANAGER', 'PRODUCER'].includes(session.user.role)

  // Sembunyikan flag titipan dari role lain
  const budgetItemsFinal = budgetItems.map(item => {
    if (!canSeeTitipan) {
      const { isTitipan, titipanNote, titipanEntries, ...rest } = item
      return rest
    }
    return item
  })

  const [hrdLink, figures, paidRequests, directExpenses] = await Promise.all([
    getHrdLink(project).catch(() => null),
    getHrdFigures().catch(() => new Map()),
    prisma.paymentRequest.findMany({ where: { projectId: params.id, status: 'PAID' }, select: { amount: true, budgetItemId: true } }),
    prisma.directExpense.findMany({ where: { projectId: params.id }, select: { amount: true } }),
  ])
  // HPP dan biaya aktual memakai hitungan yang sama dengan tab Laporan di halaman Finance
  const hrdFigures = figures.get(params.id)
  const itemsForecast = items.filter(i => !i.isTitipan).reduce((s, i) => s + (i.quotedAmount || 0), 0)

  return NextResponse.json({
    forecastCost: hrdFigures?.hpp || itemsForecast,
    actualCost: projectActualCost({ budgetItems: items, payments: paidRequests, directExpenses }, hrdFigures).actualCost,
    costFromHrd: !!hrdFigures,
    budgetItems: budgetItemsFinal,
    projectValue: project.projectValue,
    // Belum diisi manual → ikut HPP dari HRD
    estimasiBudget: project.estimasiBudget ?? hrdLink?.hpp ?? null,
    estimasiFromHrd: project.estimasiBudget == null && hrdLink?.hpp != null,
    hrdLink,
    includesPpn: project.includesPpn,
    quotationNumber: project.quotationNumber,
    quotationFileUrl: project.quotationFileUrl,
    quotationFileName: project.quotationFileName,
    canViewMargin: canViewMargin(session.user, project),
    canEditProjectValue: canEditProjectValue(session.user, project),
    canEditBudget: canEditBudget(session.user, project),
    canNote,
    canSeeTitipan,
    canLockBudget: canLockBudget(session.user, project),
    budgetLockedAt: project.budgetLockedAt,
    budgetLockedBy: project.budgetLockedBy,
  })
}

export async function PUT(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const project = await prisma.project.findUnique({ where: { id: params.id } })
  if (!project) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })

  const canEdit = canEditBudget(session.user, project)
  const canNote = ['OWNER', 'FINANCE', 'FINANCE_STAFF', 'DIRECTOR'].includes(session.user.role)
  const canSeeTitipan = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF', 'PROJECT_MANAGER', 'PRODUCER'].includes(session.user.role)
  if (!canEdit && !canNote) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json() // { items: [{ id?, label, quotedAmount, actualAmount, neededDate, note }], projectValue, lockAction }

  // Lock/unlock the baseline forecast
  if (body.lockAction === 'lock' || body.lockAction === 'unlock') {
    if (!canLockBudget(session.user, project)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    await prisma.project.update({
      where: { id: params.id },
      data: body.lockAction === 'lock'
        ? { budgetLockedAt: new Date(), budgetLockedById: session.user.id }
        : { budgetLockedAt: null, budgetLockedById: null },
    })
    await logAudit({
      userId: session.user.id,
      action: body.lockAction === 'lock' ? 'BUDGET_LOCK' : 'BUDGET_UNLOCK',
      entity: 'Project', entityId: project.id,
      summary: `${session.user.name} ${body.lockAction === 'lock' ? 'mengunci' : 'membuka kunci'} forecast budget project ${project.name}`,
    })
  }

  const isLocked = !!project.budgetLockedAt && body.lockAction !== 'unlock'

  if (canEdit && !isLocked) {
    const items = Array.isArray(body.items) ? body.items : []

    // Replace-all: delete removed rows, upsert the rest
    const keepIds = items.filter(i => i.id).map(i => i.id)
    await prisma.projectBudgetItem.deleteMany({
      where: { projectId: params.id, id: { notIn: keepIds.length ? keepIds : ['__none__'] } },
    })

    await Promise.all(items.map(async (item, idx) => {
      const data = {
        label: item.label || '',
        category: EXPENSE_CATEGORIES.includes(item.category) ? item.category : 'OPERATIONAL_OTHER',
        quotedAmount: parseFloat(item.quotedAmount) || 0,
        qty: item.qty === '' || item.qty === null || item.qty === undefined ? null : (parseFloat(item.qty) || 0),
        unitPrice: item.unitPrice === '' || item.unitPrice === null || item.unitPrice === undefined ? null : (parseFloat(item.unitPrice) || 0),
        needsUpfrontFunding: !!item.needsUpfrontFunding,
        actualAmount: item.actualAmount === '' || item.actualAmount === null || item.actualAmount === undefined ? null : (parseFloat(item.actualAmount) || 0),
        neededDate: item.neededDate ? new Date(item.neededDate) : null,
        order: idx,
      }
      if (canNote) data.note = item.note || null
      // Vendor linking — siapapun yang canEdit boleh set vendor
      if ('vendorId' in item) {
        data.vendorId   = item.vendorId   || null
        data.vendorName = item.vendorName || null
      }
      // Titipan fields — hanya bisa diubah oleh role yang berhak
      if (canSeeTitipan) {
        data.isTitipan = !!item.isTitipan
        data.titipanNote = item.titipanNote || null
      }
      // Reset reminder flag whenever the row is edited so date changes get a fresh reminder
      data.reminderSentAt = null

      // Upsert titipan entries setelah item disimpan
      const titipanEntries = canSeeTitipan && Array.isArray(item.titipanEntries) ? item.titipanEntries : null

      if (item.id) {
        const saved = await prisma.projectBudgetItem.update({ where: { id: item.id }, data })
        if (titipanEntries !== null) await upsertTitipanEntries(saved.id, titipanEntries)
        return saved
      }
      const created = await prisma.projectBudgetItem.create({ data: { ...data, projectId: params.id } })
      if (titipanEntries !== null) await upsertTitipanEntries(created.id, titipanEntries)
      return created
    }))

    const valueFromHrd = body.projectValue !== undefined && !!(await getHrdFigures()).get(params.id)?.value
    if (body.projectValue !== undefined && !valueFromHrd && canEditProjectValue(session.user, project)) {
      const newValue = body.projectValue === '' || body.projectValue === null ? null : parseFloat(body.projectValue) || 0
      if (newValue !== project.projectValue) {
        await prisma.project.update({
          where: { id: params.id },
          data: { projectValue: newValue },
        })
        await logAudit({
          userId: session.user.id, action: 'PROJECT_VALUE_CHANGE', entity: 'Project', entityId: project.id,
          summary: `${session.user.name} mengubah nilai project ${project.name} dari ${project.projectValue ?? '-'} ke ${newValue ?? '-'}`,
          meta: { from: project.projectValue, to: newValue },
        })
      }
    }
    if (body.includesPpn !== undefined && canEditProjectValue(session.user, project)) {
      const newIncludesPpn = !!body.includesPpn
      if (newIncludesPpn !== project.includesPpn) {
        await prisma.project.update({
          where: { id: params.id },
          data: { includesPpn: newIncludesPpn },
        })
      }
    }
    if (!INPUT_VIA_HRD && body.quotationNumber !== undefined && canEditProjectValue(session.user, project)) {
      const newQuotation = body.quotationNumber === '' ? null : body.quotationNumber
      if (newQuotation !== project.quotationNumber) {
        await prisma.project.update({
          where: { id: params.id },
          data: { quotationNumber: newQuotation },
        })
      }
    }
    await logAudit({
      userId: session.user.id, action: 'BUDGET_FORECAST_UPDATE', entity: 'Project', entityId: project.id,
      summary: `${session.user.name} memperbarui forecast budget project ${project.name} (${items.length} item)`,
    })
  } else if (canEdit && isLocked && Array.isArray(body.items)) {
    // Forecast is locked: only actualAmount and note can still be updated on existing rows
    await Promise.all(body.items.filter(i => i.id).map(item => {
      const data = {
        actualAmount: item.actualAmount === '' || item.actualAmount === null || item.actualAmount === undefined ? null : (parseFloat(item.actualAmount) || 0),
      }
      if (canNote) data.note = item.note || null
      return prisma.projectBudgetItem.update({ where: { id: item.id }, data })
    }))
  } else if (canNote && Array.isArray(body.items)) {
    // Finance/Director-only: update notes without touching amounts
    await Promise.all(body.items.filter(i => i.id).map(item =>
      prisma.projectBudgetItem.update({ where: { id: item.id }, data: { note: item.note || null } })
    ))
  }

  const budgetItems = await prisma.projectBudgetItem.findMany({ where: { projectId: params.id }, orderBy: { order: 'asc' } })
  return NextResponse.json({ budgetItems })
}
