/**
 * Ringkasan check-in satu user untuk satu bulan. Dipakai kartu "Disiplin Harian" (KPI)
 * dan "Kinerja saya", supaya keduanya selalu menampilkan angka yang sama.
 */
import { prisma } from '@/lib/prisma'
import { summarizeCheckins } from '@/lib/checkinTime'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { isWorkDay } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

/** @param {string} period  YYYY-MM */
export async function loadCheckinSummary(userId, period) {
  await loadHrdCalendar()
  const [y, m] = period.split('-').map(Number)
  const startDate = `${period}-01`
  const endDate = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10) // tanggal 1 bulan berikutnya
  const today = new Date().toISOString().slice(0, 10)

  // Hari kerja yang sudah lewat dalam periode: Senin–Jumat, bukan libur nasional/cuti bersama
  const workDays = []
  const d = new Date(startDate + 'T00:00:00Z')
  const end = new Date(endDate + 'T00:00:00Z')
  while (d < end) {
    const dateStr = d.toISOString().slice(0, 10)
    if (isWorkDay(dateStr) && dateStr <= today) workDays.push(dateStr)
    d.setUTCDate(d.getUTCDate() + 1)
  }

  const records = await prisma.dailyCheckIn.findMany({
    where: { userId, date: { gte: startDate, lt: endDate } },
  })
  const eventDays = (await loadEventDays({ from: startDate, to: today, userIds: [userId] })).get(userId)
  const absences = (await loadAbsences({ from: startDate, to: today, userIds: [userId] })).get(userId)

  return {
    startDate, endDate, records, eventDays, absences,
    workDays: workDays.filter(wd => !absences?.has(wd)), // cuti/ganti hari (data HRD) tidak dihitung
    summary: summarizeCheckins(workDays, records, eventDays, absences),
  }
}
