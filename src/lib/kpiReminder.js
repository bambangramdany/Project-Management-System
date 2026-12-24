import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { sendToDailyGroup } from '@/lib/waGroup'
import { canScoreKpi } from '@/lib/rbac'
import { isWorkDay, todayWIBStr } from '@/lib/holidays'
import { KPI_BY_ROLE, DEADLINE_RULE_FROM, kpiDeadlineYmd } from '@/lib/constants'
import { getMessageConfig } from '@/lib/waConfig'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Pengingat Penilaian Diri & KPI bulanan: 5 hari sebelum batas pengisian (bila akhir pekan/tanggal
// merah, hari kerja sebelumnya). WA pribadi hanya ke yang belum lengkap, ditambah satu pesan ke grup WA terpilih.

const REMINDER_DAYS_BEFORE = 5
const MAX_NAMES = 8
const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']
const SCORES_LINK = '/scores?tab=kpi'
const SCORES_URL = `https://team.watermark.co.id${SCORES_LINK}`

const fmt = (ymd, opts) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { ...opts, timeZone: 'UTC' })
const monthName = period => fmt(`${period}-01`, { month: 'long' })
const deadlineLine = period => `Batas pengisian ${fmt(kpiDeadlineYmd(period), { weekday: 'long' })}, ${fmt(kpiDeadlineYmd(period), { day: 'numeric', month: 'long' })}, pukul 23.59 WIB.`

function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Tanggal kirim untuk periode YYYY-MM. */
export function kpiReminderDate(period) {
  // Sebelum aturan batas baru, pengingat tetap tanggal 18
  let day = period < DEADLINE_RULE_FROM ? `${period}-18` : addDays(kpiDeadlineYmd(period), -REMINDER_DAYS_BEFORE)
  while (!isWorkDay(day)) day = addDays(day, -1)
  return day
}

export function kpiGroupMessage(period, today, { opening, closing }) {
  const left = Math.round((new Date(`${kpiDeadlineYmd(period)}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000)
  const fill = s => s.replaceAll('{bulan}', monthName(period))
  return [
    `*Penilaian bulan ${monthName(period)}: ${left} hari lagi*`,
    fill(opening),
    `${deadlineLine(period)} Penilaian Project bulan ini juga dilengkapi.`,
    fill(closing),
    `Buka Penilaian:\n${SCORES_URL}`,
  ].join('\n\n')
}

/** `self`: Penilaian Diri belum lengkap. `targets`: nama anggota yang KPI-nya belum lengkap dinilai. */
export function kpiPersonalMessage({ name, self, targets, period }) {
  const month = monthName(period)
  if (!targets.length) {
    return `Halo ${name}, Penilaian Diri kamu untuk bulan ${month} belum lengkap. ${deadlineLine(period)} Terlambat mengisi berarti Rapor Merah.\n\n` +
      'Caranya: buka Penilaian › Penilaian Performa, lalu isi bagian Penilaian Diri.'
  }
  const more = targets.length - MAX_NAMES
  const names = targets.slice(0, MAX_NAMES).join(', ') + (more > 0 ? `, dan ${more} orang lagi` : '')
  return [
    `Halo ${name}, ada penilaian bulan ${month} yang belum lengkap:\n${self ? '- Penilaian Diri\n' : ''}- KPI tim: ${names}`,
    `${deadlineLine(period)} Isi di Penilaian › Penilaian Performa. Terlambat mengisi berarti Rapor Merah.`,
  ].join('\n\n')
}

/** Kriteria yang diisi manual per (role, divisi). Aturannya sama dengan GET /api/kpi/criteria. */
export function criteriaKeysResolver(rows) {
  return ({ role, divisi }) => {
    const mine = rows.filter(r => r.role === role && (r.division === (divisi || null) || r.division === null))
    if (!mine.length) return (KPI_BY_ROLE[role] || []).filter(k => !k.auto).map(k => k.key)
    const specific = mine.filter(r => r.division === (divisi || null))
    return (specific.length ? specific : mine).map(r => r.key)
  }
}

/** Yang belum lengkap: [{ user, self, targets }]. */
export function findIncomplete({ users, criteriaRows, assessments }) {
  const keysOf = criteriaKeysResolver(criteriaRows)
  const filled = new Set(assessments.map(a => `${a.evaluatorId}:${a.userId}:${a.kpiKey}`))
  const incomplete = (evaluator, target) => keysOf(target).some(k => !filled.has(`${evaluator.id}:${target.id}:${k}`))
  return users.map(user => ({
    user,
    self: user.role !== 'OWNER' && incomplete(user, user),
    targets: users.filter(t => t.id !== user.id && canScoreKpi(user, t) && incomplete(user, t)).map(t => t.name),
  })).filter(r => r.self || r.targets.length)
}

export async function runKpiReminder({ now = Date.now(), dryRun = false } = {}) {
  await loadHrdCalendar()
  const date = todayWIBStr(now)
  const period = date.slice(0, 7)
  const sendDate = kpiReminderDate(period)
  if (!dryRun && date !== sendDate) return { date, period, sendDate, skipped: 'bukan tanggal pengingat' }

  const [users, criteriaRows, assessments] = await Promise.all([
    prisma.user.findMany({
      where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS } },
      select: { id: true, name: true, email: true, role: true, divisi: true }, orderBy: { name: 'asc' },
    }),
    prisma.kpiCriterion.findMany({ where: { active: true }, select: { role: true, division: true, key: true } }),
    prisma.kpiAssessment.findMany({ where: { period }, select: { userId: true, evaluatorId: true, kpiKey: true } }),
  ])
  const title = `Pengingat penilaian bulan ${monthName(period)}`
  const personal = findIncomplete({ users, criteriaRows, assessments })
    .map(r => ({ userId: r.user.id, name: r.user.name, message: kpiPersonalMessage({ name: r.user.name, self: r.self, targets: r.targets, period }) }))
  const config = await getMessageConfig('kpi')
  const groupMessage = kpiGroupMessage(period, dryRun ? sendDate : date, config)
  if (dryRun) return { date, period, sendDate, dryRun: true, count: personal.length, groupMessage, personal: personal.map(({ name, message }) => ({ name, message })) }

  // Sekali per periode walau cron terpanggil dua kali
  try {
    await prisma.appSetting.create({ data: { key: `kpi_reminder_sent_${period}`, value: new Date(now).toISOString() } })
  } catch (e) {
    if (e?.code === 'P2002') return { date, period, skipped: 'sudah terkirim bulan ini' }
    throw e
  }
  const group = config.enabled
    ? await sendToDailyGroup({ type: 'WA_GROUP_KPI_REMINDER', title, message: groupMessage }).catch(e => ({ ok: false, detail: String(e?.message || e) }))
    : { skipped: 'dimatikan di Notifikasi WA' }
  let notified = 0
  for (const p of personal) {
    const sent = await notifyUser({ userId: p.userId, type: 'KPI_REMINDER', title, waTitle: `*${title.toUpperCase()}*`, message: p.message, link: SCORES_LINK })
    if (sent) notified++
  }
  return { date, period, group, pending: personal.length, notified }
}
