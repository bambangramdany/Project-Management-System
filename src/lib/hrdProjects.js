/**
 * Cermin data project & budget dari aplikasi HRD (nomor quotation, penawaran, HPP, pemakaian, Opex).
 *
 * HRD mengirim potret lengkap tiap 10 menit ke /api/integrations/hrd-projects
 * (supabase/add-project-push-to-pm.sql di repo HRD). Di sini hanya disimpan dan ditampilkan;
 * di tabel Project milik PM hanya nomor quotation dan nilai project yang diisi dari sini.
 */
import { WON_STATUSES } from '@/lib/constants'
import { HRD_PROJECTS_FROM, HRD_EXTRA_QUOTATIONS } from '@/lib/hrdInput'
import { prisma } from '@/lib/prisma'
import { figuresFromRows } from '@/lib/hrdFigures'

export const SYNCED_AT_KEY = 'hrdProjectsSyncedAt'

let tableReady = false
/** Tabel dibuat otomatis supaya tidak perlu prisma db push manual. */
export async function ensureHrdProjectTables() {
  if (tableReady) return
  const [row] = await prisma.$queryRawUnsafe(`SELECT to_regclass('"HrdProject"')::text AS a, to_regclass('"HrdOpex"')::text AS b`)
  if (!row?.a || !row?.b) {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HrdProject" (
      "id" TEXT PRIMARY KEY,
      "quotationNumber" TEXT NOT NULL,
      "clientName" TEXT NOT NULL,
      "projectName" TEXT NOT NULL,
      "parentId" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "dealStatus" TEXT,
      "offerValue" DOUBLE PRECISION,
      "hppValue" DOUBLE PRECISION,
      "locked" BOOLEAN NOT NULL DEFAULT false,
      "used" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "approved" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "paid" DOUBLE PRECISION NOT NULL DEFAULT 0)`)
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HrdOpex" (
      "month" TEXT PRIMARY KEY,
      "used" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "paid" DOUBLE PRECISION NOT NULL DEFAULT 0)`)
    await prisma.$executeRawUnsafe('ALTER TABLE "HrdProject" ENABLE ROW LEVEL SECURITY')
    await prisma.$executeRawUnsafe('ALTER TABLE "HrdOpex" ENABLE ROW LEVEL SECURITY')
  }
  // Kolom susulan untuk tabel yang sudah terlanjur dibuat
  await prisma.$executeRawUnsafe('ALTER TABLE "HrdProject" ADD COLUMN IF NOT EXISTS "pmProjectId" TEXT')
  await prisma.$executeRawUnsafe('ALTER TABLE "HrdOpex" ADD COLUMN IF NOT EXISTS "approved" DOUBLE PRECISION NOT NULL DEFAULT 0')
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HrdProjectCost" (
    "projectId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    PRIMARY KEY ("projectId", "month"))`)
  await prisma.$executeRawUnsafe('ALTER TABLE "HrdProjectCost" ENABLE ROW LEVEL SECURITY')
  tableReady = true
}

/**
 * Project tahap brief yang dikirim balik ke HRD agar bisa dibuatkan nomor quotation di sana.
 * Hanya Event & PH (yang punya nomor) dan hanya yang dibuat atau berjalan sejak HRD_PROJECTS_FROM,
 * supaya data lama/dummy tidak ikut masuk ke HRD. Kecualinya: HRD_EXTRA_QUOTATIONS.
 */

// Status menang/kalah di HRD mengikuti PM. null = Hold, status di HRD tidak diubah.
function dealStatus(p) {
  if (['FAILED', 'CANCELED'].includes(p.status) || p.pitchResult === 'LOSE' || p.pitchStatus === 'CANCEL_PROJECT') return 'lost'
  if (p.status === 'HOLD') return null
  if (p.pitchResult === 'WIN' || p.pitchStatus === 'AUTO_WIN' || WON_STATUSES.includes(p.status)) return 'win'
  return 'pitching'
}

export async function pmProjectsForHrd() {
  const rows = await prisma.project.findMany({
    where: {
      division: { in: ['EVENT', 'PH'] },
      clientId: { not: null },
      OR: [
        { createdAt: { gte: HRD_PROJECTS_FROM } },
        { startDate: { gte: HRD_PROJECTS_FROM } },
        { quotationNumber: { in: HRD_EXTRA_QUOTATIONS, mode: 'insensitive' } },
      ],
    },
    select: {
      id: true, name: true, division: true, status: true, pitchStatus: true, pitchResult: true, quotationNumber: true,
      client: { select: { name: true } },
    },
  })
  return rows.map(p => ({
    id: p.id,
    clientName: p.client.name,
    projectName: p.name,
    division: p.division,
    open: dealStatus(p) !== 'lost',
    dealStatus: dealStatus(p),
    quotationNumber: p.quotationNumber || '',
  }))
}

/** Isi nomor quotation project PM dari nomor yang dibuat di HRD. */
async function linkQuotationNumbers(projects) {
  const numbers = new Map(projects.filter(p => p.pmProjectId).map(p => [p.pmProjectId, p.quotationNumber]))
  if (!numbers.size) return
  const rows = await prisma.project.findMany({
    where: { id: { in: [...numbers.keys()] } },
    select: { id: true, quotationNumber: true },
  })
  for (const p of rows) {
    if (p.quotationNumber !== numbers.get(p.id)) {
      await prisma.project.update({ where: { id: p.id }, data: { quotationNumber: numbers.get(p.id) } })
    }
  }
}

/** Nilai project PM mengikuti penawaran HRD (sebelum PPN) begitu penawarannya terisi. */
async function applyProjectValues(projects) {
  const values = [...figuresFromRows(projects)].filter(([, f]) => f.value > 0)
  if (!values.length) return
  const rows = await prisma.project.findMany({
    where: { id: { in: values.map(([id]) => id) } },
    select: { id: true, projectValue: true },
  })
  const current = new Map(rows.map(p => [p.id, p.projectValue]))
  for (const [id, f] of values) {
    if (current.has(id) && current.get(id) !== f.value) {
      await prisma.project.update({ where: { id }, data: { projectValue: f.value } })
    }
  }
}

/** Ganti seluruh cermin dengan potret terbaru. */
export async function replaceHrdProjects({ projects, opex, costs = [] }) {
  await ensureHrdProjectTables()
  const syncedAt = new Date().toISOString()
  await prisma.$transaction([
    prisma.hrdProject.deleteMany(),
    prisma.hrdProject.createMany({
      data: projects.map(p => ({
        id: p.id, quotationNumber: p.quotationNumber, clientName: p.clientName, projectName: p.projectName,
        parentId: p.parentId ?? null, pmProjectId: p.pmProjectId ?? null, isActive: p.isActive !== false, dealStatus: p.dealStatus ?? null,
        offerValue: p.offerValue ?? null, hppValue: p.hppValue ?? null, locked: !!p.locked,
        used: p.used, approved: p.approved, paid: p.paid,
      })),
    }),
    prisma.hrdOpex.deleteMany(),
    prisma.hrdOpex.createMany({ data: opex.map(({ month, used, paid, approved }) => ({ month, used, paid, approved: approved ?? 0 })) }),
    prisma.hrdProjectCost.deleteMany(),
    prisma.hrdProjectCost.createMany({ data: costs.map(({ projectId, month, amount }) => ({ projectId, month, amount })) }),
    prisma.appSetting.upsert({
      where: { key: SYNCED_AT_KEY },
      update: { value: syncedAt },
      create: { key: SYNCED_AT_KEY, value: syncedAt },
    }),
  ])
  await linkQuotationNumbers(projects)
  await applyProjectValues(projects)
  return { projects: projects.length, opexMonths: opex.length }
}
