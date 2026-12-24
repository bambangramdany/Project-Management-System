export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { checkProjectRead } from '@/lib/projectAccessServer'
import { ensureBriefFileTable } from '@/lib/briefFilesServer'
import { ensureProjectVendorTable } from '@/lib/projectVendor'

/** Jumlah data project yang tidak ikut di GET project, untuk kotak "belum lengkap" di Ringkasan. */
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  await Promise.all([ensureBriefFileTable(), ensureProjectVendorTable()])
  const where = { projectId: params.id }
  const [briefFiles, milestones, addedVendors, budgetVendors] = await Promise.all([
    prisma.projectBriefFile.count({ where }),
    prisma.projectMilestone.count({ where }),
    prisma.projectVendor.count({ where }),
    // Sama dengan tab Vendor: vendor di budget item juga dihitung
    prisma.projectBudgetItem.count({ where: { ...where, vendorId: { not: null } } }),
  ])
  return NextResponse.json({ briefFiles, milestones, vendors: addedVendors + budgetVendors })
}
