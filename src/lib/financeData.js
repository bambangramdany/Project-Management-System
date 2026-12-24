import { prisma } from '@/lib/prisma'
import { WON_STATUSES } from '@/lib/constants'
import { isFinanceDirector } from '@/lib/rbac'
import { getHrdFigures } from '@/lib/hrdFigures'

// Shared data-fetching helpers used by both the individual Finance API routes
// (/api/finance/cashflow, /api/finance/margin-report, /api/finance/profitability,
// /api/receivables) and the combined /api/finance/summary endpoint, so the
// Finance page can load everything in one request instead of several.

// Aggregated vendor-payment cashflow forecast across projects, grouped by month.
export async function getCashflowForecast(user) {
  const where = {}
  if (user.role === 'DIRECTOR') {
    where.project = { division: user.divisi }
  }

  const items = await prisma.projectBudgetItem.findMany({
    where: {
      ...where,
      neededDate: { not: null },
    },
    select: {
      id: true, label: true, quotedAmount: true, actualAmount: true, neededDate: true,
      project: { select: { id: true, name: true, division: true, status: true, client: { select: { name: true } } } },
    },
    orderBy: { neededDate: 'asc' },
  })

  const months = {}
  for (const item of items) {
    const d = new Date(item.neededDate)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    if (!months[key]) months[key] = { month: key, total: 0, items: [] }
    const amount = item.actualAmount ?? item.quotedAmount
    months[key].total += amount
    months[key].items.push({
      id: item.id,
      label: item.label,
      amount,
      isActual: item.actualAmount !== null,
      neededDate: item.neededDate,
      project: item.project,
    })
  }

  const result = Object.values(months).sort((a, b) => a.month.localeCompare(b.month))
  const grandTotal = result.reduce((sum, m) => sum + m.total, 0)

  return { months: result, grandTotal }
}

// Margin summary across won/active projects, grouped by division.
export async function getMarginReport(user) {
  const hrd = await getHrdFigures()
  const spentInHrd = [...hrd].filter(([, f]) => f.actual > 0).map(([id]) => id)
  // Sertakan CANCELED jika punya pengeluaran aktual (directExpenses)
  // Catatan: { pitchResult: { not: 'LOSE' } } di Prisma/PostgreSQL tidak include NULL,
  // jadi project tanpa pitching (pitchResult=null) harus ditambahkan eksplisit
  const where = {
    OR: [
      { status: { in: WON_STATUSES }, projectValue: { not: null }, pitchResult: null },
      { status: { in: WON_STATUSES }, projectValue: { not: null }, pitchResult: { not: 'LOSE' } },
      { status: 'CANCELED', directExpenses: { some: {} }, projectValue: { not: null } },
      { status: 'CANCELED', id: { in: spentInHrd }, projectValue: { not: null } },
    ],
  }
  // Semua DIRECTOR (David/Guna/Fakhril/Anung) bisa lihat semua divisi

  const projects = await prisma.project.findMany({
    where,
    select: {
      id: true, name: true, division: true, status: true, projectValue: true,
      client: { select: { name: true } },
      budgetItems: { select: { id: true, quotedAmount: true, actualAmount: true, isTitipan: true } },
      directExpenses: { select: { amount: true } },
    },
    orderBy: { code: 'asc' },
  })

  const rows = projects.map(p => {
    // Pisahkan budget murni vs titipan klien (pass-through)
    const murni = p.budgetItems.filter(b => !b.isTitipan)
    const titipan = p.budgetItems.filter(b => b.isTitipan)
    const titipanTotal = titipan.reduce((sum, b) => sum + (b.quotedAmount || 0), 0)
    // Revenue riil = project value - dana titipan klien
    const revenueRiil = (p.projectValue || 0) - titipanTotal
    const h = hrd.get(p.id)
    const forecastCost = h?.hpp || murni.reduce((sum, b) => sum + (b.quotedAmount || 0), 0)

    // Actual cost: budget items actualAmount + direct expenses
    const budgetActual = murni.reduce((s, b) => s + (b.actualAmount ?? 0), 0)
    const directTotal = p.directExpenses.reduce((s, e) => s + e.amount, 0)
    const actualCost = h ? h.actual : budgetActual + directTotal
    return {
      id: p.id, name: p.name, clientName: p.client?.name || null, division: p.division, status: p.status,
      projectValue: p.projectValue,
      revenueRiil,
      titipanTotal,
      forecastCost,
      actualCost,
      directExpenseTotal: h ? 0 : directTotal,
      marginForecast: revenueRiil - forecastCost,
      marginActual: revenueRiil - actualCost,
    }
  })

  const divisions = {}
  for (const r of rows) {
    if (!divisions[r.division]) divisions[r.division] = { division: r.division, projects: [], totalValue: 0, totalForecastCost: 0, totalActualCost: 0, totalMarginForecast: 0, totalMarginActual: 0 }
    const d = divisions[r.division]
    d.projects.push(r)
    d.totalValue += r.projectValue
    d.totalRevenueRiil = (d.totalRevenueRiil || 0) + r.revenueRiil
    d.totalTitipan = (d.totalTitipan || 0) + r.titipanTotal
    d.totalForecastCost += r.forecastCost
    d.totalActualCost += r.actualCost
    d.totalMarginForecast += r.marginForecast
    d.totalMarginActual += r.marginActual
  }

  return { divisions: Object.values(divisions) }
}

/**
 * Biaya aktual satu project tanpa hitung ganda. Kalau project sudah terhubung ke HRD (`h`), hanya angka HRD.
 * `payments` = PaymentRequest berstatus PAID.
 */
export function projectActualCost({ budgetItems, payments, directExpenses }, h) {
  if (h) return { actualCost: h.actual, paidPRTotal: 0, manualActualTotal: 0, directTotal: 0 }
  const paidPRTotal = payments.reduce((s, pr) => s + pr.amount, 0)
  // Item yang sudah punya PR terbayar tidak dihitung lagi dari actualAmount-nya
  const itemsWithPR = new Set(payments.filter(pr => pr.budgetItemId).map(pr => pr.budgetItemId))
  const manualActualTotal = budgetItems
    .filter(b => !b.isTitipan && !itemsWithPR.has(b.id) && b.actualAmount != null)
    .reduce((s, b) => s + b.actualAmount, 0)
  const directTotal = directExpenses.reduce((s, e) => s + e.amount, 0)
  return { actualCost: paidPRTotal + manualActualTotal + directTotal, paidPRTotal, manualActualTotal, directTotal }
}

// Profitability analysis grouped by client and by category.
export async function getProfitability() {
  const hrd = await getHrdFigures()
  const spentInHrd = [...hrd].filter(([, f]) => f.actual > 0).map(([id]) => id)
  // Sertakan CANCELED jika punya pengeluaran aktual (directExpenses)
  const where = {
    OR: [
      { status: { in: WON_STATUSES }, projectValue: { not: null }, pitchResult: null },
      { status: { in: WON_STATUSES }, projectValue: { not: null }, pitchResult: { not: 'LOSE' } },
      { status: 'CANCELED', directExpenses: { some: {} }, projectValue: { not: null } },
      { status: 'CANCELED', id: { in: spentInHrd }, projectValue: { not: null } },
    ],
  }

  const projects = await prisma.project.findMany({
    where,
    select: {
      id: true, name: true, category: true, projectValue: true, division: true,
      client: { select: { id: true, name: true } },
      // Budget items: used for forecast + fallback actual if no real payments
      budgetItems: {
        select: { id: true, quotedAmount: true, actualAmount: true, isTitipan: true,
          payments: { where: { status: 'PAID' }, select: { amount: true } } }
      },
      // Confirmed paid payment requests → actual confirmed spend
      payments: {
        where: { status: 'PAID' },
        select: { amount: true, category: true, budgetItemId: true },
      },
      // Direct expenses (petty cash, historical, reimburse, etc.)
      directExpenses: {
        select: { amount: true, category: true },
      },
    },
  })

  const rows = projects.map(p => {
    const murni = p.budgetItems.filter(b => !b.isTitipan)
    const titipanTotal = p.budgetItems.filter(b => b.isTitipan).reduce((s, b) => s + (b.quotedAmount || 0), 0)
    const revenueRiil = (p.projectValue || 0) - titipanTotal

    const h = hrd.get(p.id)
    const { actualCost, paidPRTotal, manualActualTotal, directTotal } = projectActualCost(p, h)

    // Forecast cost (from budget quotedAmount, for forecast margin)
    const forecastCost = h?.hpp || murni.reduce((s, b) => s + (b.quotedAmount || 0), 0)

    const margin = revenueRiil - actualCost
    const marginPct = revenueRiil ? (margin / revenueRiil) * 100 : 0
    const forecastMargin = revenueRiil - forecastCost
    const forecastMarginPct = revenueRiil ? (forecastMargin / revenueRiil) * 100 : 0

    // Cost breakdown by source (for insight)
    const costByCategory = h?.actual ? { HRD: h.actual } : {}
    for (const pr of h ? [] : p.payments) {
      costByCategory[pr.category] = (costByCategory[pr.category] || 0) + pr.amount
    }
    for (const de of h ? [] : p.directExpenses) {
      costByCategory[de.category] = (costByCategory[de.category] || 0) + de.amount
    }

    return {
      projectId: p.id,
      projectName: p.name,
      clientId: p.client?.id || 'unknown',
      clientName: p.client?.name || 'Tanpa Klien',
      category: p.category,
      division: p.division,
      projectValue: p.projectValue || 0,
      revenueRiil,
      forecastCost,
      actualCost,
      // Sources breakdown
      paidPRTotal,
      manualActualTotal,
      directTotal,
      costByCategory,
      margin,
      marginPct,
      forecastMargin,
      forecastMarginPct,
    }
  })

  function groupBy(keyFn) {
    const groups = {}
    for (const r of rows) {
      const key = keyFn(r)
      if (!groups[key.id]) groups[key.id] = { ...key, count: 0, totalValue: 0, totalCost: 0, totalMargin: 0 }
      const g = groups[key.id]
      g.count += 1
      g.totalValue += r.projectValue
      g.totalCost += r.actualCost
      g.totalMargin += r.margin
    }
    return Object.values(groups)
      .map(g => ({ ...g, marginPct: g.totalValue ? (g.totalMargin / g.totalValue) * 100 : 0 }))
      .sort((a, b) => b.totalMargin - a.totalMargin)
  }

  const byClient = groupBy(r => ({ id: r.clientId, label: r.clientName }))
  const byClientDivision = groupBy(r => ({ id: `${r.division}|${r.clientId}`, label: r.clientName, division: r.division }))
  const byCategory = groupBy(r => ({ id: r.category, label: r.category }))
  const byProject = [...rows].sort((a, b) => b.margin - a.margin)

  return { byClient, byClientDivision, byCategory, byProject }
}

// Receivables (piutang) list + totals.
export async function getReceivables(status) {
  const where = status && ['UNPAID', 'PAID'].includes(status) ? { status } : {}

  const receivables = await prisma.receivable.findMany({
    where,
    include: { project: { select: { id: true, name: true, client: { select: { name: true } } } } },
    orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
  })

  const totalUnpaid = receivables.filter(r => r.status === 'UNPAID').reduce((s, r) => s + r.amount, 0)
  const totalPaid = receivables.filter(r => r.status === 'PAID').reduce((s, r) => s + r.amount, 0)

  return { receivables, totalUnpaid, totalPaid }
}
