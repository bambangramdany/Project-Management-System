/**
 * Cermin data project & budget dari aplikasi HRD (nomor quotation, penawaran, HPP, pemakaian, Opex).
 *
 * HRD mengirim potret lengkap tiap 10 menit ke /api/integrations/hrd-projects
 * (supabase/add-project-push-to-pm.sql di repo HRD). Di sini hanya disimpan dan ditampilkan;
 * tabel Project milik PM tidak diubah. Keduanya dihubungkan lewat nomor quotation saat dibaca.
 */
import { prisma } from '@/lib/prisma'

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
  tableReady = true
}

/** Ganti seluruh cermin dengan potret terbaru. */
export async function replaceHrdProjects({ projects, opex }) {
  await ensureHrdProjectTables()
  const syncedAt = new Date().toISOString()
  await prisma.$transaction([
    prisma.hrdProject.deleteMany(),
    prisma.hrdProject.createMany({
      data: projects.map(p => ({
        id: p.id, quotationNumber: p.quotationNumber, clientName: p.clientName, projectName: p.projectName,
        parentId: p.parentId ?? null, isActive: p.isActive !== false, dealStatus: p.dealStatus ?? null,
        offerValue: p.offerValue ?? null, hppValue: p.hppValue ?? null, locked: !!p.locked,
        used: p.used, approved: p.approved, paid: p.paid,
      })),
    }),
    prisma.hrdOpex.deleteMany(),
    prisma.hrdOpex.createMany({ data: opex.map(({ month, used, paid }) => ({ month, used, paid })) }),
    prisma.appSetting.upsert({
      where: { key: SYNCED_AT_KEY },
      update: { value: syncedAt },
      create: { key: SYNCED_AT_KEY, value: syncedAt },
    }),
  ])
  return { projects: projects.length, opexMonths: opex.length }
}
