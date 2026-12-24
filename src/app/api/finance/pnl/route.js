/**
 * GET /api/finance/pnl?from=YYYY-MM&to=YYYY-MM
 *
 * P&L (Profit & Loss) per periode:
 *   Revenue         = Receivables (invoice) per tanggal terbit, SEBELUM PPN (revenueIncl = dengan PPN)
 *   HPP             = sebelum 2027: Paid PaymentRequests + DirectExpenses; mulai 2027: biaya disetujui di HRD
 *   Gross Profit    = Revenue − HPP
 *   Opex            = gaji (data PM) + sebelum 2027: OpexEntry; mulai 2027: Opex disetujui di HRD
 *   Net Profit      = Gross Profit − Opex
 *
 * Hanya untuk OWNER, FINANCE, DIRECTOR.
 */
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { HRD_FROM_MONTH } from '@/lib/hrdFigures'
import { ensureHrdProjectTables } from '@/lib/hrdProjects'
import { salaryByPeriod } from '@/lib/salaryOpex'
import { RECEIVABLE_INVOICE_SELECT, quotationsWithDpExcludingPpn, amountExPpn } from '@/lib/revenue'

const ALLOWED = ['OWNER', 'FINANCE', 'DIRECTOR']

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session || !ALLOWED.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const now = new Date()
  const defaultFrom = `${now.getFullYear()}-01`
  const defaultTo   = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const from = searchParams.get('from') || defaultFrom
  const to   = searchParams.get('to')   || defaultTo

  const [fromYear, fromMonth] = from.split('-').map(Number)
  const [toYear,   toMonth]   = to.split('-').map(Number)
  const startDate = new Date(fromYear, fromMonth - 1, 1)
  const endDate   = new Date(toYear,   toMonth,       0, 23, 59, 59)

  const toPeriod = (date) => {
    const d = new Date(date)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }

  const periods = []
  for (let d = new Date(startDate); d <= endDate; d.setMonth(d.getMonth() + 1)) periods.push(toPeriod(d))
  const fromHrd = periods.filter(p => p >= HRD_FROM_MONTH)

  await ensureHrdProjectTables()
  const [hrdCosts, hrdOpex, salaries] = await Promise.all([
    prisma.hrdProjectCost.findMany({ where: { month: { in: fromHrd } } }),
    prisma.hrdOpex.findMany({ where: { month: { in: fromHrd } } }),
    salaryByPeriod(periods),
  ])

  // All data sources in parallel
  const [receivables, paidPRs, directExpenses, opexEntries] = await Promise.all([
    prisma.receivable.findMany({
      // Pendapatan diakui per tanggal terbit invoice; tanggal input dipakai hanya bila tanggal terbit kosong
      where: {
        OR: [
          { issueDate: { gte: startDate, lte: endDate } },
          { issueDate: null, createdAt: { gte: startDate, lte: endDate } },
        ],
      },
      select: { amount: true, status: true, issueDate: true, createdAt: true, invoice: RECEIVABLE_INVOICE_SELECT },
    }),
    prisma.paymentRequest.findMany({
      where: { status: 'PAID', paidAt: { gte: startDate, lte: endDate } },
      select: { amount: true, paidAt: true, category: true },
    }),
    prisma.directExpense.findMany({
      where: {
        OR: [
          { date: { gte: startDate, lte: endDate } },
          { date: null, createdAt: { gte: startDate, lte: endDate } },
        ],
      },
      select: { amount: true, date: true, createdAt: true, category: true },
    }),
    prisma.opexEntry.findMany({
      where: { period: { gte: from, lte: to } },
      select: { amount: true, period: true, category: true },
    }),
  ])

  // Build monthly buckets
  const months = {}
  const bucket = (period) => {
    if (!months[period]) months[period] = {
      period,
      revenue: 0, revenueIncl: 0, revenueCollected: 0,
      hpp: 0, hppPR: 0, hppDirect: 0, hppHrd: 0,
      opex: 0,
      grossProfit: 0, grossMarginPct: 0,
      netProfit:   0, netMarginPct:   0,
    }
    return months[period]
  }

  const dpExcluded = await quotationsWithDpExcludingPpn(receivables)
  for (const r of receivables) {
    const m = bucket(toPeriod(r.issueDate || r.createdAt))
    const exPpn = amountExPpn(r, dpExcluded)
    m.revenue += exPpn
    m.revenueIncl += r.amount
    if (r.status === 'PAID') m.revenueCollected += exPpn
  }
  // Biaya & Opex: satu sumber per bulan supaya tidak terhitung dobel
  const opexItems = []
  const fromPm = period => period < HRD_FROM_MONTH
  for (const pr of paidPRs) {
    const period = toPeriod(pr.paidAt)
    if (!fromPm(period)) continue
    const m = bucket(period)
    m.hpp   += pr.amount
    m.hppPR += pr.amount
  }
  for (const de of directExpenses) {
    const period = toPeriod(de.date || de.createdAt)
    if (!fromPm(period)) continue
    const m = bucket(period)
    m.hpp       += de.amount
    m.hppDirect += de.amount
  }
  for (const c of hrdCosts) {
    const m = bucket(c.month)
    m.hpp    += c.amount
    m.hppHrd += c.amount
  }
  for (const op of opexEntries) if (fromPm(op.period)) opexItems.push(op)
  for (const o of hrdOpex) if (o.approved) opexItems.push({ period: o.month, category: 'Opex HRD', amount: o.approved })
  for (const [period, amount] of Object.entries(salaries)) opexItems.push({ period, category: 'Gaji', amount })
  for (const op of opexItems) bucket(op.period).opex += op.amount

  const rows = Object.values(months).sort((a, b) => a.period.localeCompare(b.period))
  for (const row of rows) {
    row.grossProfit    = row.revenue - row.hpp
    row.grossMarginPct = row.revenue > 0 ? (row.grossProfit / row.revenue) * 100 : 0
    row.netProfit      = row.grossProfit - row.opex
    row.netMarginPct   = row.revenue > 0 ? (row.netProfit / row.revenue) * 100 : 0
  }

  const totals = rows.reduce((acc, r) => ({
    revenue:          acc.revenue          + r.revenue,
    revenueIncl:      acc.revenueIncl      + r.revenueIncl,
    revenueCollected: acc.revenueCollected + r.revenueCollected,
    hpp:              acc.hpp              + r.hpp,
    hppPR:            acc.hppPR            + r.hppPR,
    hppDirect:        acc.hppDirect        + r.hppDirect,
    hppHrd:           acc.hppHrd           + r.hppHrd,
    grossProfit:      acc.grossProfit      + r.grossProfit,
    opex:             acc.opex             + r.opex,
    netProfit:        acc.netProfit        + r.netProfit,
  }), { revenue: 0, revenueIncl: 0, revenueCollected: 0, hpp: 0, hppPR: 0, hppDirect: 0, hppHrd: 0, grossProfit: 0, opex: 0, netProfit: 0 })

  totals.grossMarginPct = totals.revenue > 0 ? (totals.grossProfit / totals.revenue) * 100 : 0
  totals.netMarginPct   = totals.revenue > 0 ? (totals.netProfit   / totals.revenue) * 100 : 0

  // Opex category breakdown (full period)
  const opexByCategory = {}
  for (const op of opexItems) {
    opexByCategory[op.category] = (opexByCategory[op.category] || 0) + op.amount
  }

  return NextResponse.json({ rows, totals, opexByCategory, from, to })
}
