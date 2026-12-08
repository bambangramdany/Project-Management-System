export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { canSeeVendorPrices } from '@/lib/projectAccess'
import { checkProjectRead } from '@/lib/projectAccessServer'

/**
 * Daftar vendor project versi lihat-saja (tab Vendor untuk akses terbatas).
 * Tanpa data pembayaran/rekening; harga hanya untuk yang boleh (bukan Creative).
 */
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const showPrices = canSeeVendorPrices(session.user)
  const items = await prisma.projectBudgetItem.findMany({
    where: { projectId: params.id },
    orderBy: { order: 'asc' },
    select: {
      id: true, label: true, category: true, vendorId: true, vendorName: true, quotedAmount: true,
      vendor: { select: { id: true, name: true, qualityTier: true, scorecardAvg: true } },
    },
  })
  return NextResponse.json({
    showPrices,
    items: items.map(({ quotedAmount, ...it }) => (showPrices ? { ...it, quotedAmount } : it)),
  })
}
