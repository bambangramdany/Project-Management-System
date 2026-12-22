/**
 * Hari cuti / izin / sakit / ganti hari yang sudah disetujui di aplikasi HRD.
 *
 * Dikirim aplikasi HRD ke /api/integrations/hrd-absence saat pengajuan disetujui, berubah, atau
 * dibatalkan, ditambah pencocokan otomatis tiap pagi. Hanya tanggalnya yang disimpan; jenis izin
 * sengaja tidak dikirim. Orangnya tidak ditagih, dan harinya tidak dihitung dalam skor.
 */
import { prisma } from '@/lib/prisma'

export const ABSENCE_LABEL = 'Cuti/ganti hari'

let tableReady = false
/** Tabel dibuat otomatis supaya tidak perlu prisma db push manual. */
async function ensureAbsenceTable() {
  if (tableReady) return
  const [row] = await prisma.$queryRawUnsafe(`SELECT to_regclass('"EmployeeAbsence"')::text AS t`)
  if (!row?.t) {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "EmployeeAbsence" (
      "userId" TEXT NOT NULL,
      "date" TEXT NOT NULL,
      "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY ("userId", "date"))`)
    await prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "EmployeeAbsence_date_idx" ON "EmployeeAbsence"("date")')
    await prisma.$executeRawUnsafe('ALTER TABLE "EmployeeAbsence" ENABLE ROW LEVEL SECURITY')
  }
  tableReady = true
}

/**
 * @param {{ from: string, to?: string, userIds?: string[] }} q  tanggal YYYY-MM-DD (WIB), inklusif
 * @returns {Promise<Map<string, Set<string>>>} userId → tanggal tidak masuk.
 *   Bila gagal dibaca, hasilnya kosong: laporan dan pengingat tetap berjalan seperti tanpa data cuti.
 */
export async function loadAbsences({ from, to = from, userIds }) {
  const out = new Map()
  try {
    await ensureAbsenceTable()
    const rows = await prisma.employeeAbsence.findMany({
      where: { date: { gte: from, lte: to }, ...(userIds ? { userId: { in: userIds } } : {}) },
      select: { userId: true, date: true },
    })
    for (const r of rows) {
      if (!out.has(r.userId)) out.set(r.userId, new Set())
      out.get(r.userId).add(r.date)
    }
  } catch (e) {
    console.error('[absence] gagal membaca data cuti', e)
  }
  return out
}

/** Tandai orang yang tidak masuk hari itu: tiap orang mendapat `away: boolean`. */
export async function markAway(people, date) {
  if (!people.length) return people
  const absences = await loadAbsences({ from: date, userIds: people.map(p => p.id) })
  return people.map(p => ({ ...p, away: absences.has(p.id) }))
}

/**
 * Ganti data cuti di rentang [from, to] untuk karyawan yang dikirim. Karyawan dengan `dates`
 * kosong berarti tidak punya cuti, sehingga tanggal lamanya (mis. yang dibatalkan) dihapus.
 * @param {{ from: string, to: string, employees: { email: string, dates: string[] }[] }} data
 */
export async function replaceAbsences({ from, to, employees }) {
  await ensureAbsenceTable()
  const users = await prisma.user.findMany({ select: { id: true, email: true } })
  const idOf = new Map(users.map(u => [(u.email || '').trim().toLowerCase(), u.id]))
  const datesOf = new Map()
  const unmatched = []
  for (const e of employees) {
    const id = idOf.get(e.email.trim().toLowerCase())
    if (!id) { unmatched.push(e.email); continue }
    datesOf.set(id, new Set([...(datesOf.get(id) || []), ...e.dates]))
  }
  const rows = [...datesOf].flatMap(([userId, dates]) => [...dates].map(date => ({ userId, date })))
  await prisma.$transaction([
    prisma.employeeAbsence.deleteMany({ where: { userId: { in: [...datesOf.keys()] }, date: { gte: from, lte: to } } }),
    prisma.employeeAbsence.createMany({ data: rows, skipDuplicates: true }),
  ])
  return { matched: datesOf.size, dates: rows.length, unmatched }
}
