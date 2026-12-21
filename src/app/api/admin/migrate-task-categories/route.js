export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { BRIEFING_TABLE_SQL } from '@/lib/briefing'
import { MEETING_TABLE_SQL } from '@/lib/meeting'
import { JAAS_TABLE_SQL } from '@/lib/jaasUsage'

/**
 * Migrasi database tambahan (kolom baru nullable + tabel baru): Kategori Tugas, tanggal submit
 * round 2, dan tabel log kirim WhatsApp (WaLog).
 * Dilindungi CRON_SECRET.
 *
 * Hanya MENAMBAH kolom nullable / tabel baru — tidak mengubah atau
 * menghapus data. Aman dijalankan berulang kali (IF NOT EXISTS), dan aman untuk
 * kode lama karena kode lama tidak membaca kolom ini.
 *
 * GET  → cek kolom mana yang sudah ada (tidak mengubah apa pun)
 * POST → tambahkan kolom yang belum ada
 */
const COLUMNS = [
  ['Meeting', 'presentasi', 'BOOLEAN NOT NULL DEFAULT false'],
  ['Task', 'categoryGroup', 'TEXT'],
  ['Task', 'categoryDetail', 'TEXT'],
  ['Task', 'categoryOther', 'TEXT'],
  ['Task', 'assignedAt', 'TIMESTAMP(3)'],
  ['Task', 'completedAt', 'TIMESTAMP(3)'],
  ['PersonalTask', 'categoryGroup', 'TEXT'],
  ['PersonalTask', 'categoryDetail', 'TEXT'],
  ['PersonalTask', 'categoryOther', 'TEXT'],
  ['PersonalTask', 'completedAt', 'TIMESTAMP(3)'],
  ['ProgressUpdate', 'reason', 'TEXT'],
  // Tanggal submit proposal round 2 (second round pitching)
  ['Project', 'submitDate2', 'TIMESTAMP(3)'],
  // Tracking invoice: dikirim, diterima klien, asumsi tanggal bayar
  ['Receivable', 'sentAt', 'TIMESTAMP(3)'],
  ['Receivable', 'receivedAt', 'TIMESTAMP(3)'],
  ['Receivable', 'expectedPaymentDate', 'TIMESTAMP(3)'],
  ['Invoice', 'summaryLabel', 'TEXT'],
  // Multi-perusahaan: WATERMARK | AKB
  ['Quotation', 'company', "TEXT NOT NULL DEFAULT 'WATERMARK'"],
  // Invoice yang ditagih di luar aplikasi: lampiran & lunas tanpa kas di aplikasi
  ['Receivable', 'fileUrl', 'TEXT'],
  ['Receivable', 'fileName', 'TEXT'],
  ['Receivable', 'paidWithoutKas', 'BOOLEAN NOT NULL DEFAULT false'],
  // Quotation (mis. Add Cost) yang ditagih lewat invoice gabungan / invoice luar aplikasi
  ['Quotation', 'billedInvoiceId', 'TEXT'],
  ['Quotation', 'billedReceivableId', 'TEXT'],
]

// Tabel baru (tidak dibaca kode lama). Log kirim WhatsApp untuk diagnosa.
const TABLES = [
  ['WaLog', `CREATE TABLE IF NOT EXISTS "WaLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT, "notificationId" TEXT, "type" TEXT, "title" TEXT, "target" TEXT,
    "ok" BOOLEAN NOT NULL, "attempt" INTEGER NOT NULL DEFAULT 1, "response" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
   'CREATE INDEX IF NOT EXISTS "WaLog_createdAt_idx" ON "WaLog"("createdAt")',
   'CREATE INDEX IF NOT EXISTS "WaLog_userId_idx" ON "WaLog"("userId")'],
  ['InvoiceSkip', `CREATE TABLE IF NOT EXISTS "InvoiceSkip" (
    "id" TEXT NOT NULL PRIMARY KEY, "projectId" TEXT NOT NULL, "note" TEXT,
    "skippedById" TEXT, "skippedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
   'CREATE UNIQUE INDEX IF NOT EXISTS "InvoiceSkip_projectId_key" ON "InvoiceSkip"("projectId")'],
  // Potensi event untuk Kalender Event (enum "Divisi" sudah ada)
  ['EventProspect', `CREATE TABLE IF NOT EXISTS "EventProspect" (
    "id" TEXT NOT NULL PRIMARY KEY, "clientId" TEXT NOT NULL, "name" TEXT NOT NULL,
    "division" "Divisi" NOT NULL DEFAULT 'EVENT', "company" TEXT NOT NULL DEFAULT 'WATERMARK',
    "startDate" TIMESTAMP(3), "endDate" TIMESTAMP(3), "monthKey" TEXT, "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN', "projectId" TEXT, "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
   'CREATE INDEX IF NOT EXISTS "EventProspect_status_idx" ON "EventProspect"("status")'],
  // Kehadiran meeting briefing di app (juga dibuat otomatis oleh lib/briefing.js)
  ['BriefingAttendance', ...BRIEFING_TABLE_SQL],
  ['BriefingExcuse'],
  ['Meeting', ...MEETING_TABLE_SQL],
  ['JaasDevice', ...JAAS_TABLE_SQL],
]

function authorized(req) {
  const secret = process.env.CRON_SECRET
  return !!secret && req.headers.get('authorization') === `Bearer ${secret}`
}

async function status() {
  const rows = await prisma.$queryRaw`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name IN ('Task', 'PersonalTask', 'ProgressUpdate', 'Project', 'WaLog', 'Receivable', 'InvoiceSkip', 'Invoice', 'Quotation', 'EventProspect', 'BriefingAttendance', 'BriefingExcuse', 'Meeting', 'JaasDevice')`
  const have = new Set(rows.map(r => `${r.table_name}.${r.column_name}`))
  const haveTable = new Set(rows.map(r => r.table_name))
  return [
    ...COLUMNS.map(([t, c, type]) => ({ column: `${t}.${c}`, type, exists: have.has(`${t}.${c}`) })),
    ...TABLES.map(([t]) => ({ table: t, exists: haveTable.has(t) })),
  ]
}

export async function GET(req) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const cols = await status()
  return NextResponse.json({ ready: cols.every(c => c.exists), columns: cols })
}

export async function POST(req) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const applied = []
  // Tabel dulu, baru kolom tambahan
  for (const [table, ...sqls] of TABLES) {
    for (const sql of sqls) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
    applied.push(table)
  }
  for (const [table, column, type] of COLUMNS) {
    // Nama tabel/kolom/tipe berasal dari daftar konstan di atas, bukan dari input.
    await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${column}" ${type}`)
    applied.push(`${table}.${column}`)
  }
  const cols = await status()
  return NextResponse.json({ ready: cols.every(c => c.exists), applied, columns: cols })
}
