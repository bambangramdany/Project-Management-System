/**
 * Pengiriman pesan WA pribadi terjadwal sesuai pengaturan di halaman Notifikasi WA
 * (jam, penerima, isi; lihat waPersonalDefs.js).
 *
 * Jam bawaan dikirim oleh cron aslinya. Jam lain dikirim oleh /api/cron/wa-slot/HHMM.
 * Yang dimatikan atau dikecualikan hanya WA-nya: notifikasi di aplikasi tetap dibuat.
 */
import { prisma } from '@/lib/prisma'
import { notifyUser, startWaPacing, waText } from '@/lib/notify'
import { getPersonalConfigs, getMessageConfig, parsePersonalInput } from '@/lib/waConfig'
import { getDailyGroup } from '@/lib/waGroup'
import { PERSONAL_MESSAGES, MORNING_SLOT, EVENING_SLOT, resolvePersonal, waAllowed } from '@/lib/waPersonalDefs'
import { eventTeamDigests, divisionDigests, buildPeerMessages, sendInOrder, waBold, EVENT_TEAMS, DIVISION_DIGESTS, EXCLUDED_ROLES, HIDDEN_EMAILS } from '@/lib/teamDigest'
import { creativeMorningDigests } from '@/lib/creativeNotify'
import { loadEveningTeams, buildEveningMessages, sendEveningGroupSummary, loadDayItems, formatPersonalReminder, isPastEveningDeadline } from '@/lib/eveningReport'
import { missingBySuperior, createRecapMerger, recapMessage, hhmmWIB } from '@/lib/checkinRecap'
import { getSuperiorIds } from '@/lib/checkinNotify'
import { syncInvoiceStages, formatProjectsDoneMessage } from '@/lib/invoiceStages'
import { sendFinanceReminders, financeReminderMessage } from '@/lib/financeReminder'
import { sendKpiPersonal, kpiPersonalMessage, kpiReminderDate } from '@/lib/kpiReminder'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { holidayName, todayWIBStr } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'
import { EVENING_DEADLINE_HOUR_WIB, MORNING_DEADLINE_HOUR_WIB, hourWIBOf } from '@/lib/checkinTime'

const isPastMorningDeadline = () => hourWIBOf(new Date()) > MORNING_DEADLINE_HOUR_WIB
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()

// ── Penerima ─────────────────────────────────────────────────────────────────

/** Karyawan aktif untuk daftar penerima di halaman. Nomor HP tidak dikirim, hanya ada atau tidak. */
export async function loadPeople() {
  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE' }, orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, role: true, divisi: true, phone: true },
  })
  return users.map(({ phone, ...u }) => ({ ...u, hasPhone: !!phone }))
}

/** Penerima bawaan per kelompok: { [key]: { [group]: [userId] } }. Kelompok dengan `rule` tidak ada di sini. */
export function defaultRecipients(people, configs) {
  const visible = people.filter(u => !HIDDEN_EMAILS.includes(u.email))
  const ids = list => list.map(u => u.id)
  const directors = divisi => visible.filter(u => u.role === 'DIRECTOR' && u.divisi === divisi)
  const staff = divisi => visible.filter(u => u.divisi === divisi && !EXCLUDED_ROLES.includes(u.role))
  const teams = {
    event: ids([...directors('EVENT'), ...visible.filter(u => u.role === 'PROJECT_MANAGER' && u.divisi === 'EVENT')]),
    creative: ids(people.filter(u => u.role === 'DIRECTOR' && u.divisi === 'CREATIVE')),
    ph: ids(directors(DIVISION_DIGESTS.ph.divisi)),
    finance: ids(directors(DIVISION_DIGESTS.finance.divisi)),
    leaders: EVENT_TEAMS.map(t => staff('EVENT').find(u => same(u.name, t.leader))?.id).filter(Boolean),
  }
  const superiors = [...new Set(people.filter(u => !EXCLUDED_ROLES.includes(u.role)).flatMap(u => getSuperiorIds(u, people)))]
  const recap = summaryKey => {
    const covered = coveredBySummary(teams, configs[summaryKey])
    return { all: superiors.filter(id => !covered.has(id)) }
  }
  return {
    digest: { ...teams, peers: buildPeerMessages('ph', { members: staff('PH'), items: [], todayWIB: todayWIBStr() }).map(m => m.userId) },
    eveningReport: teams,
    recapMorning: recap('digest'),
    recapEvening: recap('eveningReport'),
  }
}

/** Penerima ringkasan tim yang sudah mendapat rekap di dalam ringkasannya, jadi tidak perlu rekap terpisah. */
function coveredBySummary(teams, cfg) {
  const deadline = cfg.key === 'digest' ? MORNING_SLOT : EVENING_SLOT
  if (!cfg.enabled || cfg.slot < deadline) return new Set() // sebelum batas, ringkasannya belum memuat rekap
  return new Set(['event', 'creative', 'ph', 'finance'].flatMap(g =>
    [...teams[g], ...cfg.groups[g].add].filter(id => waAllowed(cfg, g, id))))
}

// ── Menyusun pesan ───────────────────────────────────────────────────────────

const addOf = cfg => Object.fromEntries(Object.entries(cfg.groups).map(([g, v]) => [g, v.add]))
const markWa = (messages, cfg) => messages.map(m => (waAllowed(cfg, m.group, m.userId) ? m : { ...m, whatsapp: false }))

/** Kalimat pembuka di pesan WA pertama dan penutup di pesan WA terakhir tiap penerima. */
export function frameMessages(messages, { opening, closing }) {
  const first = new Map(), last = new Map()
  messages.forEach((m, i) => {
    if (m.whatsapp === false) return
    if (!first.has(m.userId)) first.set(m.userId, i)
    last.set(m.userId, i)
  })
  return messages.map((m, i) => {
    const parts = [first.get(m.userId) === i && opening, m.message, last.get(m.userId) === i && closing].filter(Boolean)
    return parts.length > 1 ? { ...m, message: parts.join('\n\n') } : m
  })
}

const DIGEST_TEAMS = {
  creative: (date, o) => creativeMorningDigests(date, o),
  event: (date, o) => eventTeamDigests(date, o),
  finance: (date, o) => divisionDigests('finance', date, o),
  ph: (date, o) => divisionDigests('ph', date, o),
}

/** Ringkasan pagi semua tim. Tim yang gagal disusun dilewati supaya tim lain tetap terkirim. */
export async function buildDigest(date, cfg, merger = null, only = Object.keys(DIGEST_TEAMS)) {
  const out = []
  for (const team of only) {
    try { out.push(...await DIGEST_TEAMS[team](date, { add: cfg.groups[team].add, hide: cfg.hide })) } catch (e) { console.error(`[digest ${team}]`, e) }
  }
  const marked = markWa(out, cfg)
  return frameMessages(merger ? marked.map(merger.decorate) : marked, cfg.text)
}

const emptyMissing = { map: new Map(), people: [], away: [] }

async function leftovers(kind, merger, miss, configs, summaryDue) {
  const [cfg, summary] = kind === 'morning' ? [configs.recapMorning, configs.digest] : [configs.recapEvening, configs.eveningReport]
  const people = await loadPeople()
  // Ringkasan yang jamnya sama sudah dicatat merger; yang jamnya lain dihitung dari pengaturannya
  const covered = summaryDue ? new Set() : coveredBySummary(defaultRecipients(people, configs)[summary.key], summary)
  const active = new Set(people.map(u => u.id))
  return merger.leftovers(cfg, { covered, added: cfg.groups.all.add.filter(id => active.has(id)), all: miss.people })
}

async function runMorning(date, { digest, recap }, configs) {
  // Rekap hanya dibuat setelah batas check-in, agar yang tepat waktu tidak terdaftar belum check-in
  const past = isPastMorningDeadline()
  const miss = past ? await missingBySuperior('morning', date) : emptyMissing
  const merger = createRecapMerger('morning', miss.map, hhmmWIB(), { show: !configs.digest.hide.includes('missing') })
  const messages = digest ? await buildDigest(date, configs.digest, merger) : []
  await sendInOrder(messages)
  const rest = recap ? await leftovers('morning', merger, miss, configs, digest) : []
  await sendInOrder(rest)
  return { missing: past ? miss.missing : 'dilewati: belum lewat batas check-in', digest: messages.length, recap: rest.length }
}

async function runEvening(date, { group, report, recap }, configs) {
  const past = isPastEveningDeadline()
  const miss = past ? await missingBySuperior('evening', date) : emptyMissing
  const cfg = configs.eveningReport
  const merger = createRecapMerger('evening', miss.map, hhmmWIB(), { show: !cfg.hide.includes('missing') })
  let messages = [], groupResult = null
  try {
    const teams = group || report ? await loadEveningTeams(date) : []
    if (report) {
      messages = markWa(await buildEveningMessages(date, teams, { add: addOf(cfg), hide: cfg.hide }), cfg)
      // Rekap dipasang ke pesan pembuka tim Event (tetap tercatat di aplikasi)
      messages = messages.map(m => (m.groupSummary ? merger.decorate(m) : m))
    }
    if (group) {
      groupResult = await sendEveningGroupSummary({ teams, missing: past ? miss.people : null, away: miss.away })
      // Isi pesan pembuka tim Event sudah tercakup di grup, jadi tidak dikirim lagi ke WA pribadi
      if (groupResult.ok) messages = messages.map(m => (m.groupSummary ? { ...m, whatsapp: false } : m))
    }
    messages = frameMessages(messages.map(merger.decorate), cfg.text)
    await sendInOrder(messages)
  } catch (e) {
    console.error('[evening-report]', e) // rekap di bawah tetap dikirim
  }
  const rest = recap ? await leftovers('evening', merger, miss, configs, report) : []
  await sendInOrder(rest)
  return { missing: past ? miss.missing : null, report: messages.length, recap: rest.length, group: groupResult }
}

async function runEveningReminder(date, cfg) {
  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE', role: { notIn: ['OWNER', 'DIRECTOR'] } },
    select: { id: true },
  })
  // Sudah lapor, atau punya keterangan izin yang disetujui
  const submitted = await prisma.dailyCheckIn.findMany({
    where: { date, OR: [{ eveningAt: { not: null } }, { eveningReasonStatus: 'APPROVED' }] },
    select: { userId: true },
  })
  const done = new Set(submitted.map(c => c.userId))
  // Yang cuti/ganti hari (data HRD) tidak diingatkan
  const absences = await loadAbsences({ from: date })
  const pending = users.filter(u => !done.has(u.id) && !absences.has(u.id))
  const eventDays = await loadEventDays({ from: date })
  let items = []
  try { items = await loadDayItems(pending.map(u => u.id), date) } catch (e) { console.error('[evening-reminder items]', e) }
  for (const { id } of pending) {
    await notifyUser({
      userId: id,
      whatsapp: waAllowed(cfg, 'all', id),
      type: 'CHECKIN_EVENING_REMINDER',
      title: 'Pengingat: laporan progress sore belum dikirim',
      waTitle: waBold('Pengingat laporan sore'),
      message: formatPersonalReminder({ items: items.filter(i => i.who === id), todayWIB: date, deadlineHour: EVENING_DEADLINE_HOUR_WIB, eventDay: eventDays.get(id)?.get(date), ...cfg.text }),
      link: '/my-tasks',
    })
  }
  return { totalUsers: users.length, submitted: done.size, reminded: pending.length }
}

// ── Menjalankan ──────────────────────────────────────────────────────────────

const lockKey = (key, date) => `wa_personal_sent_${key}_${date}`

/** Sekali per hari per pesan, walau cron terpanggil dua kali atau jamnya diubah setelah terkirim. */
async function claim(key, date) {
  try {
    await prisma.appSetting.create({ data: { key: lockKey(key, date), value: new Date().toISOString() } })
    return true
  } catch (e) {
    if (e?.code === 'P2002') return false
    throw e
  }
}

function skipReason(key, date) {
  if (key === 'finance') return null
  if (key === 'kpi') return date === kpiReminderDate(date.slice(0, 7)) ? null : 'bukan tanggal pengingat'
  if ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) return 'akhir pekan'
  return key !== 'projectDone' && holidayName(date) ? `libur: ${holidayName(date)}` : null
}

/** Pesan yang jamnya dipindah ke `slot`; yang memakai jam bawaan dikirim cron aslinya. */
export const movedTo = (configs, slot) =>
  Object.keys(PERSONAL_MESSAGES).filter(k => configs[k].slot === slot && slot !== PERSONAL_MESSAGES[k].slot)

/**
 * Kirim pesan `keys` yang jam kirimnya `slot`. `groupSummary`: ikut kirim laporan malam ke grup WA.
 * Hasil: { [bagian]: hasil | { skipped } | { error } }.
 */
export async function runPersonal(keys, slot, { groupSummary = false, budgetMs } = {}) {
  await loadHrdCalendar()
  const date = todayWIBStr()
  const configs = await getPersonalConfigs()
  const result = {}
  const due = new Set()
  for (const key of keys) {
    const reason = configs[key].slot !== slot ? `dijadwalkan ${configs[key].slot}` : skipReason(key, date)
    if (reason) result[key] = { skipped: reason }
    else if (!await claim(key, date)) result[key] = { skipped: 'sudah terkirim hari ini' }
    else due.add(key)
  }
  const group = groupSummary && !skipReason('eveningReport', date)

  const jobs = [
    ['morning', ['digest', 'recapMorning'], () => runMorning(date, { digest: due.has('digest'), recap: due.has('recapMorning') }, configs)],
    ['projectDone', ['projectDone'], () => syncInvoiceStages({ notify: true, config: configs.projectDone })],
    ['finance', ['finance'], () => sendFinanceReminders(configs.finance)],
    ['kpi', ['kpi'], () => sendKpiPersonal(date, configs.kpi)],
    ['eveningReminder', ['eveningReminder'], () => runEveningReminder(date, configs.eveningReminder)],
    ['evening', ['eveningReport', 'recapEvening'], () => runEvening(date, { group, report: due.has('eveningReport'), recap: due.has('recapEvening') }, configs)],
  ]
  const stopPacing = startWaPacing(budgetMs ? { budgetMs } : {}) // WA satu per satu, tidak serentak
  try {
    await Promise.all(jobs.map(async ([name, uses, run]) => {
      const mine = uses.filter(k => due.has(k))
      if (!mine.length && !(name === 'evening' && group)) return
      try {
        result[name] = await run()
      } catch (e) {
        console.error(`[wa-personal] ${name}`, e)
        result[name] = { error: String(e?.message || e) }
        await prisma.appSetting.deleteMany({ where: { key: { in: mine.map(k => lockKey(k, date)) } } }).catch(() => {})
      }
    }))
  } finally { stopPacing() }
  return { date, slot, ...result }
}

export const hasError = result => Object.values(result).some(r => r?.error)

// ── Pratinjau (tidak mengirim) ───────────────────────────────────────────────

const SAMPLE = '(nama karyawan)'

/** Pesan persis seperti yang akan dikirim, dengan isian yang belum disimpan: { to, sample, texts }. */
export async function previewPersonal(key, input, viewerId) {
  const cfg = resolvePersonal(key, parsePersonalInput(key, input))
  await loadHrdCalendar()
  const date = todayWIBStr()
  const people = await loadPeople()
  const sample = message => ({ to: null, sample: true, texts: [waText(message)] })

  if (key === 'digest' || key === 'eveningReport') {
    const morning = key === 'digest'
    const deadline = morning ? MORNING_SLOT : EVENING_SLOT
    const show = cfg.slot >= deadline && !cfg.hide.includes('missing')
    const { map } = show ? await missingBySuperior(morning ? 'morning' : 'evening', date) : emptyMissing
    const merger = createRecapMerger(morning ? 'morning' : 'evening', map, hhmmWIB())
    const on = { ...cfg, enabled: true } // pesan yang sedang dimatikan tetap bisa dilihat
    let messages
    if (morning) messages = await buildDigest(date, on, merger)
    else {
      messages = markWa(await buildEveningMessages(date, null, { add: addOf(on), hide: on.hide }), on).map(merger.decorate)
      // Pada jam yang sama dengan laporan ke grup, pesan pembuka tim Event tidak dikirim ke WA pribadi (lihat runEvening)
      const inGroup = cfg.slot === EVENING_SLOT && await getDailyGroup() && (await getMessageConfig('eveningSummary')).enabled
      messages = frameMessages(inGroup ? messages.filter(m => !m.groupSummary) : messages, on.text)
    }
    messages = messages.filter(m => m.whatsapp !== false)
    const userId = messages.some(m => m.userId === viewerId) ? viewerId : messages[0]?.userId
    return { to: people.find(u => u.id === userId)?.name || null, sample: false, texts: messages.filter(m => m.userId === userId).map(waText) }
  }
  if (key === 'recapMorning' || key === 'recapEvening') {
    return sample(recapMessage(key === 'recapMorning' ? 'morning' : 'evening', [{ name: SAMPLE, divisi: 'EVENT' }], cfg.slot.replace('.', ':'), cfg.text))
  }
  if (key === 'projectDone') {
    return sample(formatProjectsDoneMessage([{ name: '(nama project)', division: 'EVENT', end: date, pic: { name: '(nama PIC)' } }], '(nama staf Finance)', cfg.text))
  }
  if (key === 'finance') return sample(financeReminderMessage(['(nama project)'], cfg.text))
  if (key === 'kpi') {
    const period = date.slice(0, 7)
    return sample({ title: 'Pengingat penilaian', waTitle: waBold('Pengingat penilaian'), link: '/scores?tab=kpi', message: kpiPersonalMessage({ name: SAMPLE, self: true, targets: ['(nama anggota tim)'], period, ...cfg.text }) })
  }
  return sample({
    waTitle: waBold('Pengingat laporan sore'), link: '/my-tasks',
    message: formatPersonalReminder({ items: [{ title: '(judul pekerjaan)', due: new Date(`${date}T00:00:00Z`), done: false, upd: null }], todayWIB: date, deadlineHour: EVENING_DEADLINE_HOUR_WIB, ...cfg.text }),
  })
}
