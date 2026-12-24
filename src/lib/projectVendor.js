import { prisma } from '@/lib/prisma'
import { WON_STATUSES } from '@/lib/constants'

// Tabel dibuat otomatis (IF NOT EXISTS) supaya tidak perlu prisma db push manual.
const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "ProjectVendor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "addedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "ProjectVendor_projectId_vendorId_key" ON "ProjectVendor"("projectId", "vendorId")',
  'CREATE INDEX IF NOT EXISTS "ProjectVendor_vendorId_idx" ON "ProjectVendor"("vendorId")',
  // Tertutup untuk Data API Supabase; aplikasi (pemilik tabel) tidak terpengaruh
  'ALTER TABLE "ProjectVendor" ENABLE ROW LEVEL SECURITY',
]

let tableReady = false
export async function ensureProjectVendorTable() {
  if (tableReady) return
  for (const sql of TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

/**
 * Vendor yang terlibat di satu project: yang ditambahkan di tab Vendor, plus yang
 * sudah menempel di budget item (dari quotation). Riwayat kerja sama = project
 * deal (WON_STATUSES) yang mencatat vendor itu di daftar, budget, atau penilaian.
 */
export async function listProjectVendors(projectId, { showPrices }) {
  await ensureProjectVendorTable()
  const [added, budget] = await Promise.all([
    prisma.projectVendor.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } }),
    prisma.projectBudgetItem.findMany({
      where: { projectId, vendorId: { not: null } },
      orderBy: { order: 'asc' },
      select: { vendorId: true, label: true },
    }),
  ])
  const addedIds = new Set(added.map(a => a.vendorId))
  const ids = [...new Set([...addedIds, ...budget.map(b => b.vendorId)])]
  if (!ids.length) return []

  const where = { vendorId: { in: ids } }
  const [vendors, inList, inBudget, inRating] = await Promise.all([
    prisma.vendor.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, name: true, vendorType: true, subCategory: true, city: true,
        qualityTier: true, scorecardAvg: true, priceMin: true, priceMax: true, priceNote: true,
      },
    }),
    prisma.projectVendor.findMany({ where, select: { vendorId: true, projectId: true } }),
    prisma.projectBudgetItem.findMany({ where, select: { vendorId: true, projectId: true } }),
    prisma.vendorRating.findMany({ where: { ...where, projectId: { not: null } }, select: { vendorId: true, projectId: true } }),
  ])
  const history = [...inList, ...inBudget, ...inRating]
  const won = await prisma.project.findMany({
    where: { id: { in: [...new Set(history.map(h => h.projectId))] }, status: { in: WON_STATUSES } },
    select: { id: true, name: true, startDate: true },
    orderBy: { startDate: { sort: 'desc', nulls: 'last' } },
  })

  const byId = new Map(vendors.map(v => [v.id, v]))
  return ids.filter(id => byId.has(id)).map(id => {
    const { priceMin, priceMax, priceNote, ...v } = byId.get(id)
    const projectIds = new Set(history.filter(h => h.vendorId === id).map(h => h.projectId))
    const projects = won.filter(p => projectIds.has(p.id))
    return {
      ...v,
      ...(showPrices ? { priceMin, priceMax, priceNote } : {}),
      projectCount: projects.length,
      projectNames: projects.map(p => p.name),
      budgetLabels: budget.filter(b => b.vendorId === id).map(b => b.label),
      removable: addedIds.has(id),
    }
  })
}
