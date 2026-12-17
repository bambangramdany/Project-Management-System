import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isFinanceDirector } from '@/lib/rbac'
import { NextResponse } from 'next/server'
import { combinableAddCosts } from '@/lib/quotationBilling'

export const dynamic = 'force-dynamic'

/**
 * GET /api/quotations/{id}/billing — untuk form Buat Invoice dari quotation utama:
 *  addCosts: quotation Add Cost (project sama) yang belum ditagih → bisa digabung ke invoice ini
 *  carried:  Add Cost yang sudah digabung ke termin sebelumnya → otomatis ikut lagi di termin berikutnya
 */
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const u = session.user
  if (!(['OWNER', 'FINANCE', 'FINANCE_STAFF', 'DIRECTOR'].includes(u.role) || isFinanceDirector(u))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const main = await prisma.quotation.findUnique({
    where: { id: params.id },
    select: { id: true, projectId: true, isAddCost: true, company: true, agencyFeePercent: true, includesPpn: true, ppnPercent: true,
      invoices: { where: { status: { not: 'CANCELLED' } }, select: { id: true } } },
  })
  if (!main) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })
  const pick = q => ({
    id: q.id, quotationNumber: q.quotationNumber, eventName: q.eventName,
    items: q.sections.flatMap(s => s.items).map(it => ({ subtotal: it.subtotal, includeAgencyFee: it.includeAgencyFee })),
  })
  const addCosts = (await combinableAddCosts(main)).map(q => ({ ...pick(q), total: q.total, compatible: q.compatible, reason: q.reason }))
  const liveIds = main.invoices.map(i => i.id)
  const carried = liveIds.length
    ? (await prisma.quotation.findMany({
        where: { billedInvoiceId: { in: liveIds } },
        select: { id: true, quotationNumber: true, eventName: true, sections: { select: { items: { select: { subtotal: true, includeAgencyFee: true } } } } },
        orderBy: { createdAt: 'asc' },
      })).map(pick)
    : []
  return NextResponse.json({ addCosts, carried })
}
