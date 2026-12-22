import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { rankVendorContributors, startOfMonthWIB, VENDOR_KPI_ROLES } from '@/lib/vendorScore'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Peringkat pengisi data vendor, bulan ini dan sepanjang waktu. Semua karyawan bisa melihat.
// Peserta: Project Officer dan Production aktif, termasuk yang belum mengisi.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [users, vendors, ratings] = await Promise.all([
    prisma.user.findMany({
      where: { employeeStatus: 'ACTIVE', role: { in: VENDOR_KPI_ROLES } },
      select: { id: true, name: true, role: true },
    }),
    prisma.vendor.findMany({
      select: {
        name: true, city: true, subCategory: true, qualityTier: true, picContact: true, phone: true,
        priceMin: true, priceMax: true, priceNote: true, photos: true, enteredById: true, createdAt: true,
      },
    }),
    prisma.vendorRating.findMany({ select: { vendorId: true, createdById: true, createdAt: true } }),
  ])

  return NextResponse.json({
    me: session.user.id,
    month: rankVendorContributors({ users, vendors, ratings, since: startOfMonthWIB() }),
    all: rankVendorContributors({ users, vendors, ratings }),
  })
}
