import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { sendToDailyGroup } from '@/lib/waGroup'
import { canScoreKpi } from '@/lib/rbac'
import { isWorkDay, todayWIBStr } from '@/lib/holidays'
import { KPI_BY_ROLE, DEADLINE_RULE_FROM, kpiDeadlineYmd } from '@/lib/constants'
import { getMessageConfig } from '@/lib/waConfig'
import { waAllowed } from '@/lib/waPersonalDefs'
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
export function kpiPersonalMessage({ name, self, targets, period, opening = '', closing = '' }) {
  const month = monthName(period)
  const wrap = parts => [opening, ...parts, closing].filter(Boolean).join('\n\n')
  if (!targets.length) {
    return wrap([
      `Halo ${name}, Penilaian Diri kamu untuk bulan ${month} belum lengkap. ${deadlineLine(period)} Terlambat mengisi berarti Rapor Merah.`,
      'Caranya: buka Penilaian › Penilaian Performa, lalu isi bagian Penilaian Diri.',
    ])
  }
  const more = targets.length - MAX_NAMES
  const names = targets.slice(0, MAX_NAMES).join(', ') + (more > 0 ? `, dan ${more} orang lagi` : '')
  return wrap([
    `Halo ${name}, ada penilaian bulan ${month} yang belum lengkap:\n${self ? '- Penilaian Diri\n' : ''}- KPI tim: ${names}`,
    `${deadlineLine(period)} Isi di Penilaian › Penilaian Performa. Terlambat mengisi berarti Rapor Merah.`,
  ])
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

/** WA pribadi ke yang belum lengkap. `personal`: pengaturan 'kpi' dari getPersonalConfigs. */
async function loadPersonal(period, personal) {
  const [users, criteriaRows, assessments] = await Promise.all([
    prisma.user.findMany({
      where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS } },
      select: { id: true, name: true, email: true, role: true, divisi: true }, orderBy: { name: 'asc' },
    }),
    prisma.kpiCriterion.findMany({ where: { active: true }, select: { role: true, division: true, key: true } }),
    prisma.kpiAssessment.findMany({ where: { period }, select: { userId: true, evaluatorId: true, kpiKey: true } }),
  ])
  return findIncomplete({ users, criteriaRows, assessments }).map(r => ({
    userId: r.user.id, name: r.user.name, whatsapp: waAllowed(personal, 'all', r.user.id),
    message: kpiPersonalMessage({ name: r.user.name, self: r.self, targets: r.targets, period, ...personal.text }),
  }))
}

const reminderTitle = period => `Pengingat penilaian bulan ${monthName(period)}`

/** Dipanggil hanya di tanggal pengingat, sekali per hari (lihat runPersonal di waPersonal.js). */
export async function sendKpiPersonal(date, personal) {
  const period = date.slice(0, 7)
  const title = reminderTitle(period)
  const list = await loadPersonal(period, personal)
  let notified = 0
  for (const p of list) {
    const sent = await notifyUser({ userId: p.userId, type: 'KPI_REMINDER', title, waTitle: `*${title.toUpperCase()}*`, message: p.message, link: SCORES_LINK, whatsapp: p.whatsapp })
    if (sent) notified++
  }
  return { period, pending: list.length, notified }
}

/** Pesan ke grup WA, sekali per periode. */
export async function runKpiGroupReminder({ now = Date.now() } = {}) {
  await loadHrdCalendar()
  const date = todayWIBStr(now)
  const period = date.slice(0, 7)
  const sendDate = kpiReminderDate(period)
  if (date !== sendDate) return { date, period, sendDate, skipped: 'bukan tanggal pengingat' }
  const config = await getMessageConfig('kpi')
  if (!config.enabled) return { date, period, group: { skipped: 'dimatikan di Notifikasi WA' } }
  // Sekali per periode walau cron terpanggil dua kali
  try {
    await prisma.appSetting.create({ data: { key: `kpi_reminder_sent_${period}`, value: new Date(now).toISOString() } })
  } catch (e) {
    if (e?.code === 'P2002') return { date, period, skipped: 'sudah terkirim bulan ini' }
    throw e
  }
  const group = await sendToDailyGroup({ type: 'WA_GROUP_KPI_REMINDER', title: reminderTitle(period), message: kpiGroupMessage(period, date, config) })
    .catch(e => ({ ok: false, detail: String(e?.message || e) }))
  return { date, period, group }
}

/** Teks dan penerima bulan ini tanpa mengirim (?dry=1). */
export async function kpiReminderDryRun({ now = Date.now(), personal }) {
  await loadHrdCalendar()
  const date = todayWIBStr(now)
  const period = date.slice(0, 7)
  const sendDate = kpiReminderDate(period)
  const list = await loadPersonal(period, personal)
  return {
    date, period, sendDate, dryRun: true, count: list.length,
    groupMessage: kpiGroupMessage(period, sendDate, await getMessageConfig('kpi')),
    personal: list.map(({ name, message, whatsapp }) => ({ name, message, whatsapp })),
  }
}
