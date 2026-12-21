export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { isFinanceDirector } from '@/lib/rbac'
import { wibDate, workDaysAfter } from '@/lib/workHistory'
import { INVOICE_TASK_MARKER } from '@/lib/taskCategories'
import { projectLabel } from '@/lib/projectLabel'

/**
 * Siklus invoice otomatis, per quotation WON:
 *   event selesai → draft invoice dibuat → invoice terbit → lunas
 * Semua dari tanggal yang sudah tercatat di sistem; tidak perlu input tambahan.
 * Alasan tertunda diambil dari update terakhir tugas invoice otomatis milik Finance.
 *
 * Akses: Owner, Direktur Finance & HRGA, Finance/Finance Staff (semua divisi);
 *        Direktur divisi lain (divisinya sendiri).
 */
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const u = session.user
  const seeAll = u.role === 'OWNER' || isFinanceDirector(u) || ['FINANCE', 'FINANCE_STAFF'].includes(u.role)
  if (!seeAll && u.role !== 'DIRECTOR') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(req.url)
  const days = Math.min(Math.max(parseInt(searchParams.get('days') || '180', 10) || 180, 30), 730)
  const today = wibDate(new Date())
  const from = new Date(Date.now() - days * 86400000)

  const quotations = await prisma.quotation.findMany({
    where: {
      status: 'WON',
      ...(seeAll ? {} : { division: u.divisi || '__none__' }),
      project: { OR: [{ endDate: { gte: from } }, { endDate: null, startDate: { gte: from } }] },
    },
    select: {
      id: true, quotationNumber: true, eventName: true, clientName: true, division: true, isAddCost: true,
      project: { select: { id: true, name: true, startDate: true, endDate: true, client: { select: { name: true } } } },
      invoices: {
        where: { status: { not: 'CANCELLED' } },
        select: { id: true, status: true, createdAt: true, issueDate: true, receivables: { select: { status: true, paidAt: true } } },
      },
    },
  })

  // Tugas invoice otomatis (dibuat cron untuk Finance Staff) → alasan & catatan terakhir
  const markers = quotations.map(q => `${INVOICE_TASK_MARKER}${q.id}]`)
  const invTasks = markers.length ? await prisma.personalTask.findMany({
    where: { OR: markers.map(m => ({ description: { contains: m } })) },
    select: {
      description: true,
      progressUpdates: { orderBy: { date: 'desc' }, take: 5, select: { date: true, status: true, note: true, reason: true } },
    },
  }) : []
  const lastBlocker = {}
  for (const t of invTasks) {
    const qid = t.description.split(INVOICE_TASK_MARKER)[1]?.split(']')[0]
    const upd = t.progressUpdates.find(p => ['DELAYED', 'HOLD', 'PROBLEM'].includes(p.status))
    if (qid && upd && (!lastBlocker[qid] || upd.date > lastBlocker[qid].date)) lastBlocker[qid] = upd
  }

  const rows = quotations.map(q => {
    const eventEnd = wibDate(q.project?.endDate || q.project?.startDate)
    const inv = q.invoices
    const draftAt = inv.length ? wibDate(new Date(Math.min(...inv.map(i => +new Date(i.createdAt))))) : null
    const issuedList = inv.filter(i => ['ISSUED', 'PAID'].includes(i.status)).map(i => wibDate(i.issueDate || i.createdAt))
    const issuedAt = issuedList.length ? issuedList.sort()[0] : null
    const allPaid = inv.length > 0 && inv.every(i => i.status === 'PAID' || (i.receivables.length && i.receivables.every(r => r.status === 'PAID')))
    const paidDates = inv.flatMap(i => i.receivables.map(r => r.paidAt).filter(Boolean)).map(wibDate).sort()
    const paidAt = allPaid ? (paidDates[paidDates.length - 1] || null) : null
    const issueEnd = issuedAt || today
    const b = lastBlocker[q.id]
    return {
      quotationId: q.id,
      quotationNumber: q.quotationNumber,
      project: q.project ? projectLabel(q.project, q.clientName) : q.eventName,
      projectId: q.project?.id || null,
      clientName: q.clientName,
      division: q.division,
      isAddCost: q.isAddCost,
      eventEnd, draftAt, issuedAt, paidAt,
      // hari kerja: proses internal; hari kalender: pembayaran klien (mengikuti termin)
      workDaysToIssue: eventEnd ? workDaysAfter(eventEnd, issueEnd) : null,
      issuePending: !issuedAt,
      calendarDaysToPaid: issuedAt && paidAt ? Math.round((new Date(paidAt) - new Date(issuedAt)) / 86400000) : null,
      reason: !paidAt && b ? (b.reason || null) : null,
      reasonNote: !paidAt && b ? (b.note || null) : null,
    }
  }).filter(r => r.eventEnd && r.eventEnd <= today)
    .sort((a, b) => (b.issuePending - a.issuePending) || (b.workDaysToIssue || 0) - (a.workDaysToIssue || 0))

  const issued = rows.filter(r => !r.issuePending).map(r => r.workDaysToIssue).sort((a, b) => a - b)
  const paid = rows.filter(r => r.calendarDaysToPaid !== null).map(r => r.calendarDaysToPaid).sort((a, b) => a - b)
  const med = arr => arr.length ? (arr.length % 2 ? arr[(arr.length - 1) / 2] : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2) : null
  const reasons = {}
  rows.forEach(r => { if (r.reason) reasons[r.reason] = (reasons[r.reason] || 0) + 1 })

  return NextResponse.json({
    period: { days, today },
    summary: {
      total: rows.length,
      pendingIssue: rows.filter(r => r.issuePending).length,
      unpaid: rows.filter(r => !r.issuePending && !r.paidAt).length,
      medianWorkDaysToIssue: med(issued),
      medianCalendarDaysToPaid: med(paid),
      reasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    },
    rows,
  })
}
