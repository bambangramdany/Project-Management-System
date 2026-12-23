/**
 * Kalender libur dari aplikasi HRD (menu Hari Libur).
 *
 * HRD mengirim seluruh daftarnya ke /api/integrations/hrd-holidays setiap ada perubahan, ditambah
 * pencocokan tiap pagi. Disimpan di sini, lalu dipasang ke lib/holidays.js. Kode server yang memakai
 * isWorkDay / holidayName wajib `await loadHrdCalendar()` lebih dulu.
 */
import { prisma } from '@/lib/prisma'
import { setHrdCalendar } from '@/lib/holidays'

const TTL_MS = 60 * 1000
let loadedAt = 0
let rows = []

let tableReady = false
/** Tabel dibuat otomatis supaya tidak perlu prisma db push manual. */
async function ensureHolidayTable() {
  if (tableReady) return
  const [row] = await prisma.$queryRawUnsafe(`SELECT to_regclass('"HrdHoliday"')::text AS t`)
  if (!row?.t) {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HrdHoliday" (
      "date" TEXT PRIMARY KEY,
      "name" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`)
    await prisma.$executeRawUnsafe('ALTER TABLE "HrdHoliday" ENABLE ROW LEVEL SECURITY')
  }
  tableReady = true
}

/** Muat dan pasang kalender HRD. Bila gagal dibaca, yang terakhir (atau daftar bawaan) tetap dipakai. */
export async function loadHrdCalendar() {
  if (loadedAt && Date.now() - loadedAt < TTL_MS) return rows
  try {
    await ensureHolidayTable()
    rows = await prisma.hrdHoliday.findMany({ select: { date: true, name: true, type: true }, orderBy: { date: 'asc' } })
    setHrdCalendar(rows)
    loadedAt = Date.now()
  } catch (e) {
    console.error('[hrd-calendar] gagal membaca kalender HRD', e)
  }
  return rows
}

/**
 * Ganti data libur di rentang [from, to].
 * @param {{ from: string, to: string, holidays: { date: string, name: string, type: string }[] }} data
 */
export async function replaceHrdCalendar({ from, to, holidays }) {
  await ensureHolidayTable()
  await prisma.$transaction([
    prisma.hrdHoliday.deleteMany({ where: { date: { gte: from, lte: to } } }),
    prisma.hrdHoliday.createMany({ data: holidays.map(({ date, name, type }) => ({ date, name, type })), skipDuplicates: true }),
  ])
  loadedAt = 0
  await loadHrdCalendar()
  return { saved: holidays.length }
}
