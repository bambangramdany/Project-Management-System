import { prisma } from '@/lib/prisma'
import { getStorageClient } from '@/lib/vendorFileStorage'
import { BRIEF_FILE_BUCKET, BRIEF_FILE_MAX_BYTES } from '@/lib/briefFiles'

// Tabel dibuat otomatis (IF NOT EXISTS) supaya tidak perlu prisma db push manual.
// RLS aktif tanpa policy: tabel hanya bisa dibaca lewat server aplikasi.
const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "ProjectBriefFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectBriefFile_projectId_fkey" FOREIGN KEY ("projectId")
      REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "ProjectBriefFile_path_key" ON "ProjectBriefFile"("path")',
  'CREATE INDEX IF NOT EXISTS "ProjectBriefFile_projectId_idx" ON "ProjectBriefFile"("projectId")',
  'ALTER TABLE "ProjectBriefFile" ENABLE ROW LEVEL SECURITY',
]

let tableReady = false
export async function ensureBriefFileTable() {
  if (tableReady) return
  for (const sql of TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

/** Bucket privat: file hanya bisa dibuka lewat signed URL. Mengembalikan pesan error atau null. */
export async function ensureBriefBucket(supabase) {
  const { data } = await supabase.storage.getBucket(BRIEF_FILE_BUCKET)
  if (data) return null
  const { error } = await supabase.storage.createBucket(BRIEF_FILE_BUCKET, { public: false, fileSizeLimit: BRIEF_FILE_MAX_BYTES })
  return error && !/exist/i.test(error.message) ? error.message : null
}

export async function listBriefFiles(projectId) {
  await ensureBriefFileTable()
  return prisma.projectBriefFile.findMany({
    where: { projectId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, size: true, uploadedByName: true, createdAt: true },
  })
}

/** Hapus file di storage milik satu project (baris tabelnya ikut terhapus lewat cascade). */
export async function removeBriefStorage(paths) {
  const supabase = getStorageClient()
  if (!supabase || !paths.length) return
  const { error } = await supabase.storage.from(BRIEF_FILE_BUCKET).remove(paths)
  if (error) console.error('[brief-file] gagal hapus', error)
}

export async function briefFilePaths(projectId) {
  await ensureBriefFileTable()
  const rows = await prisma.projectBriefFile.findMany({ where: { projectId }, select: { path: true } })
  return rows.map(r => r.path)
}
