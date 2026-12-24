import { prisma } from '@/lib/prisma'
import { buildBriefingRekap, isDireksi, todayWIB } from '@/lib/briefing'
import { isWorkDay } from '@/lib/holidays'
import { sendToDailyGroup } from '@/lib/waGroup'
import { getMessageConfig } from '@/lib/waConfig'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Pengingat grup WA 13.00: nama yang statusnya masih Mangkir di Rekap Briefing hari ini, supaya
// yang sebenarnya sedang event/shooting minta HRD mengubah statusnya sebelum batas laporan sore.

const DIV_LABEL = { EVENT: 'Event', CREATIVE: 'Creative', PH: 'PH', FINANCE_HRGA: 'Finance & HRGA', MARKETING: 'Marketing' }

export function mangkirMessage(people, { opening, closing }) {
  const byDiv = new Map()
  for (const p of people) {
    const label = DIV_LABEL[p.divisi] || 'Lainnya'
    if (!byDiv.has(label)) byDiv.set(label, [])
    byDiv.get(label).push(p.name)
  }
  const lists = [...byDiv].map(([label, names]) => `*${label}*\n${names.map(n => `- ${n}`).join('\n')}`)
  return [
    `*Status briefing hari ini masih Mangkir (${people.length} orang)*`,
    opening,
    ...lists,
    closing,
  ].filter(Boolean).join('\n\n')
}

/** Direksi tidak didaftar (tidak wajib briefing). Hari tanpa briefing di app tidak punya rekap, jadi dilewati. */
export async function runMangkirReminder({ dryRun = false } = {}) {
  await loadHrdCalendar()
  const date = todayWIB()
  if (!isWorkDay(date)) return { date, skipped: 'bukan hari kerja' }
  const { days } = await buildBriefingRekap(date, date)
  if (!days.length) return { date, skipped: 'tidak ada briefing hari ini' }
  const people = days[0].tidakHadir.filter(r => !r.excuse && !isDireksi(r))
  if (!people.length) return { date, skipped: 'tidak ada yang Mangkir' }
  const config = await getMessageConfig('mangkir')
  if (!config.enabled) return { date, skipped: 'dimatikan di Notifikasi WA' }
  const message = mangkirMessage(people, config)
  if (dryRun) return { date, dryRun: true, count: people.length, message }

  // Sekali per hari walau cron terpanggil dua kali; bila gagal kirim, boleh dicoba lagi
  const key = `wa_mangkir_sent_${date}`
  try {
    await prisma.appSetting.create({ data: { key, value: new Date().toISOString() } })
  } catch (e) {
    if (e?.code === 'P2002') return { date, skipped: 'sudah terkirim hari ini' }
    throw e
  }
  let group
  try {
    group = await sendToDailyGroup({ type: 'WA_GROUP_BRIEFING_MANGKIR', title: 'Status briefing masih Mangkir', message })
  } catch (e) {
    group = { ok: false, detail: String(e?.message || e) }
  }
  if (!group.ok) await prisma.appSetting.deleteMany({ where: { key } })
  return { date, count: people.length, group }
}
