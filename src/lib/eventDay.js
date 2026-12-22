/**
 * Hari event/syuting: pengecualian batas laporan sore 21:00 WIB.
 *
 * Sumbernya status di Rekap Morning Briefing (BriefingExcuse, diisi HRD): EVENT atau SHOOTING.
 * Yang tercatat hadir briefing tidak dihitung, sama dengan tampilan rekap ("Hadir").
 * Status dibaca saat dinilai, jadi koreksi HRD di hari berikutnya ikut memperbaiki skor.
 *
 * Laporan boleh masuk sampai EVENT_GRACE_HOUR_WIB keesokan paginya dan tetap dicatat untuk hari event.
 */
import { prisma } from '@/lib/prisma'
import { ensureBriefingTable } from '@/lib/briefing'
import { EVENT_GRACE_HOUR_WIB } from '@/lib/checkinTime'

const EVENT_DAY_STATUSES = ['EVENT', 'SHOOTING']

/**
 * @param {{ from: string, to?: string, userIds?: string[] }} q  tanggal YYYY-MM-DD (WIB), inklusif
 * @returns {Promise<Map<string, Map<string, 'EVENT'|'SHOOTING'>>>} userId → (tanggal → status)
 */
export async function loadEventDays({ from, to = from, userIds }) {
  await ensureBriefingTable()
  const where = { date: { gte: from, lte: to }, ...(userIds ? { userId: { in: userIds } } : {}) }
  const rows = await prisma.briefingExcuse.findMany({
    where: { ...where, status: { in: EVENT_DAY_STATUSES } },
    select: { userId: true, date: true, status: true },
  })
  const out = new Map()
  if (!rows.length) return out
  const attended = await prisma.briefingAttendance.findMany({
    where: { ...where, userId: { in: [...new Set(rows.map(r => r.userId))] } },
    select: { userId: true, date: true },
  })
  const attendedKeys = new Set(attended.map(a => `${a.userId}|${a.date}`))
  for (const r of rows) {
    if (attendedKeys.has(`${r.userId}|${r.date}`)) continue
    if (!out.has(r.userId)) out.set(r.userId, new Map())
    out.get(r.userId).set(r.date, r.status)
  }
  return out
}

/**
 * Hari yang dituju laporan sore saat ini.
 * Biasanya hari ini; sebelum EVENT_GRACE_HOUR_WIB pagi, kemarin bila kemarin hari event/syuting.
 * @returns {Promise<{ date: string, eventDay: 'EVENT'|'SHOOTING'|null, afterMidnight: boolean }>}
 */
export async function resolveEveningDay(userId, now = Date.now()) {
  const wib = new Date(now + 7 * 3600000)
  const today = wib.toISOString().slice(0, 10)
  const yesterday = new Date(wib.getTime() - 86400000).toISOString().slice(0, 10)
  const days = (await loadEventDays({ from: yesterday, to: today, userIds: [userId] })).get(userId)
  if (wib.getUTCHours() < EVENT_GRACE_HOUR_WIB && days?.has(yesterday)) {
    return { date: yesterday, eventDay: days.get(yesterday), afterMidnight: true }
  }
  return { date: today, eventDay: days?.get(today) || null, afterMidnight: false }
}
