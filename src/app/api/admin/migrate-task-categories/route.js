export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * Migrasi database tambahan (kolom baru nullable): Kategori Tugas & tanggal submit round 2.
 * Dilindungi CRON_SECRET.
 *
 * Hanya MENAMBAH kolom baru yang boleh kosong (nullable) — tidak mengubah atau
 * menghapus data. Aman dijalankan berulang kali (IF NOT EXISTS), dan aman untuk
 * kode lama karena kode lama tidak membaca kolom ini.
 *
 * GET  → cek kolom mana yang sudah ada (tidak mengubah apa pun)
 * POST → tambahkan kolom yang belum ada
 */
const COLUMNS = [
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
]

function authorized(req) {
  const secret = process.env.CRON_SECRET
  return !!secret && req.headers.get('authorization') === `Bearer ${secret}`
}

async function status() {
  const rows = await prisma.$queryRaw`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name IN ('Task', 'PersonalTask', 'ProgressUpdate', 'Project')`
  const have = new Set(rows.map(r => `${r.table_name}.${r.column_name}`))
  return COLUMNS.map(([t, c, type]) => ({ column: `${t}.${c}`, type, exists: have.has(`${t}.${c}`) }))
}

export async function GET(req) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const cols = await status()
  return NextResponse.json({ ready: cols.every(c => c.exists), columns: cols })
}

export async function POST(req) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const applied = []
  for (const [table, column, type] of COLUMNS) {
    // Nama tabel/kolom/tipe berasal dari daftar konstan di atas, bukan dari input.
    await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${column}" ${type}`)
    applied.push(`${table}.${column}`)
  }
  const cols = await status()
  return NextResponse.json({ ready: cols.every(c => c.exists), applied, columns: cols })
}
