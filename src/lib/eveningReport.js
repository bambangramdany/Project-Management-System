/**
 * Laporan malam tim (cron 21:00 WIB, setelah batas laporan sore) untuk penerima
 * ringkasan pagi versi tim: Direktur & PM Event (dipecah per tim), Koordinator Creative,
 * Direktur Finance & HRGA, Direktur PH. Daftar pekerjaan = daftar ringkasan pagi (aktif + yang selesai hari ini),
 * disertai update progress hari ini. Ringkasan semua divisi dikirim ke grup WA.
 *
 * Agar tetap ringkas: satu baris angka per orang; rincian hanya untuk yang selesai,
 * tertahan, dan yang deadline-nya lewat/hari ini tetapi belum diupdate. Update lancar
 * (on track) cukup dihitung.
 */
import { prisma } from '@/lib/prisma'
import { paced, waText } from '@/lib/notify'
import { sendToDailyGroup } from '@/lib/waGroup'
import { getMessageConfig } from '@/lib/waConfig'
import {
  BLOCKED_LABEL, EVENT_GROUPS, EVENT_TEAMS, DIVISION_DIGESTS, EXCLUDED_ROLES, HIDDEN_EMAILS,
  ZERO_NOTE, IDLE_CHECK_NOTE, AWAY_TAG, listByPerson, activeUsers, groupByRole, groupByName, waBold, ymdWIB, addedUsers,
} from '@/lib/teamDigest'
import { CREATIVE_GROUPS, creativeCoordinatorIds } from '@/lib/creativeNotify'
import { loadEventDays } from '@/lib/eventDay'
import { ABSENCE_LABEL, markAway } from '@/lib/absence'
import { EVENT_GRACE_HOUR_WIB, EVENING_DEADLINE_HOUR_WIB, hourWIBOf } from '@/lib/checkinTime'
import { formatMissingSection, hhmmWIB, missingBySuperior } from '@/lib/checkinRecap'
import { isBriefingExempt } from '@/lib/briefing'
import { todayWIBStr } from '@/lib/holidays'

const fmtShort = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
/** Batas laporan sore 21.00 WIB sudah lewat? */
export const isPastEveningDeadline = () => hourWIBOf(new Date()) >= EVENING_DEADLINE_HOUR_WIB
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()

/** Pekerjaan hari ini: masih aktif, atau selesai sejak 00:00 WIB. `upd` = update progress hari ini. */
export async function loadDayItems(userIds, todayWIB) {
  if (!userIds.length) return []
  const startWIB = new Date(new Date(todayWIB + 'T00:00:00Z').getTime() - 7 * 3600000)
  // Update progress disimpan dengan tanggal UTC 00:00 (sama dengan tanggal WIB pada jam kerja)
  const updates = { where: { date: new Date(todayWIB + 'T00:00:00Z') }, take: 1, select: { status: true, note: true } }
  const openOrDoneToday = [{ status: { not: 'DONE' } }, { completedAt: { gte: startWIB } }]
  const [tasks, personal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: { in: userIds }, OR: openOrDoneToday },
      select: { title: true, dueDate: true, status: true, assigneeId: true, project: { select: { name: true } }, progressUpdates: updates },
    }),
    prisma.personalTask.findMany({
      where: {
        userId: { in: userIds },
        AND: [{ OR: openOrDoneToday }, { OR: [{ timing: null }, { timing: 'daily', categoryGroup: { not: null } }] }],
      },
      select: { title: true, dueDate: true, status: true, userId: true, projectName: true, project: { select: { name: true } }, progressUpdates: updates },
    }),
  ])
  const withProject = (title, projectName) => (projectName ? `${title} (${projectName})` : title)
  const item = (who, t, projectName) => {
    const upd = t.progressUpdates[0] || null
    return { who, title: withProject(t.title, projectName), due: t.dueDate, upd, done: t.status === 'DONE' || upd?.status === 'DONE' }
  }
  return [
    ...tasks.map(t => item(t.assigneeId, t, t.project?.name)),
    ...personal.map(t => item(t.userId, t, t.project?.name || t.projectName)),
  ]
}

const isBlocked = i => !i.done && i.upd && BLOCKED_LABEL[i.upd.status]
const isUpdated = i => !i.done && i.upd && !BLOCKED_LABEL[i.upd.status]
const isStale = i => !i.done && !i.upd

export function eveningStats(items, userId) {
  const mine = items.filter(i => i.who === userId)
  return {
    total: mine.length,
    done: mine.filter(i => i.done).length,
    updated: mine.filter(isUpdated).length,
    blocked: mine.filter(isBlocked).length,
    stale: mine.filter(isStale).length,
  }
}

const byDue = (a, b) => (ymdWIB(a.due) || '9999').localeCompare(ymdWIB(b.due) || '9999')
const capList = (arr, f, n = 10) => arr.slice(0, n).map(f).join('\n') + (arr.length > n ? `\n…dan ${arr.length - n} lagi` : '')

export function formatEveningReport({ groups, items, todayWIB, nameOf, zeroNote = null, idleNote = null, selfId = null, byPerson = false, hide = [] }) {
  const people = groups.flatMap(g => g.people).filter(p => !p.away) // yang cuti hanya disebut namanya
  const perGroup = groups.map(g => `*${g.label}*\n` + g.people.map(p => {
    if (p.away) return `- ${p.name}${AWAY_TAG}`
    const s = eveningStats(items, p.id)
    const parts = [s.done && `${s.done} selesai`, s.updated && `${s.updated} diupdate`, s.blocked && `${s.blocked} tertahan`, s.stale && `${s.stale} belum diupdate`].filter(Boolean)
    return `- ${p.name} ${s.total}${parts.length ? `: ${parts.join(', ')}` : !s.total && zeroNote ? ` (${zeroNote})` : ''}`
  }).join('\n')).join('\n\n')
  // Bagian "tidak ada pekerjaan" hanya bila diminta (pesan per tim); penerima tidak mengecek dirinya
  const idle = idleNote ? people.filter(p => p.id !== selfId && !eveningStats(items, p.id).total).map(p => `- ${p.name}`) : []

  // Urutan mengikuti kelompok → orang → deadline terdekat
  const all = people.flatMap(p => items.filter(i => i.who === p.id).sort(byDue))
  const line = i => `• ${nameOf[i.who]}: ${i.title}`
  // byPerson: nama ditulis sekali per orang (pesan per tim Event)
  const list = (arr, suffix = () => '') => byPerson
    ? listByPerson(arr, nameOf, i => `${i.title}${suffix(i)}`)
    : capList(arr, i => `${line(i)}${suffix(i)}`)
  const done = all.filter(i => i.done)
  const blocked = all.filter(isBlocked)
  const dueStale = all.filter(i => isStale(i) && i.due && ymdWIB(i.due) <= todayWIB)
  const show = k => !hide.includes(k) // bagian yang dihilangkan di halaman Notifikasi WA
  return [
    `Update hari ini per orang:\n${perGroup}`,
    show('done') && done.length ? `✅ *Selesai hari ini (${done.length}):*\n${list(done)}` : null,
    show('blocked') && blocked.length ? `⛔ *Tertahan (${blocked.length}):*\n${list(blocked, i => ` — ${BLOCKED_LABEL[i.upd.status]}${i.upd.note ? `: ${i.upd.note}` : ''}`)}` : null,
    show('stale') && dueStale.length ? `⚠️ *Deadline lewat/hari ini, belum diupdate (${dueStale.length}):*\n${list(dueStale, i => ` — ${ymdWIB(i.due) === todayWIB ? 'hari ini' : fmtShort(ymdWIB(i.due))}`)}` : null,
    show('idle') && idle.length ? `💤 *Tidak ada pekerjaan hari ini:*\n${idle.join('\n')}\n${idleNote}` : null,
  ].filter(Boolean).join('\n\n')
}

/**
 * Pengingat pribadi pukul 20:00 untuk staf yang belum laporan sore: rincian pekerjaannya
 * hari ini + permintaan update sebelum batas, karena ringkasannya dibagikan ke atasan.
 */
export function formatPersonalReminder({ items, todayWIB, deadlineHour, eventDay = null, text, closing }) {
  const mine = [...items].sort(byDue)
  const done = mine.filter(i => i.done)
  const blocked = mine.filter(isBlocked)
  const updated = mine.filter(isUpdated)
  const stale = mine.filter(isStale)
  const dueTag = i => {
    const d = ymdWIB(i.due)
    if (!d) return ''
    return d < todayWIB ? ` — telat, deadline ${fmtShort(d)}` : d === todayWIB ? ' — deadline hari ini' : ` — deadline ${fmtShort(d)}`
  }
  const intro = eventDay
    ? `Kamu tercatat sedang ${eventDay === 'SHOOTING' ? 'syuting' : 'event'} hari ini, jadi batas ${deadlineHour}:00 WIB tidak berlaku. Update progress dan kirim laporan setelah selesai, *paling lambat besok pukul 0${EVENT_GRACE_HOUR_WIB}:00 WIB*.`
    : text.replaceAll('{batas}', `${deadlineHour}:00`)
  if (!mine.length) return [intro, closing].filter(Boolean).join('\n\n')
  const parts = [
    done.length && `✅ *Selesai (${done.length}):*\n${capList(done, i => `• ${i.title}`, 8)}`,
    blocked.length && `⛔ *Tertahan / tertunda (${blocked.length}):*\n${capList(blocked, i => `• ${i.title} — ${BLOCKED_LABEL[i.upd.status]}${i.upd.note ? `: ${i.upd.note}` : ''}`, 8)}`,
    updated.length && `📝 *Sudah diupdate, on track (${updated.length}):*\n${capList(updated, i => `• ${i.title}`, 5)}`,
    stale.length && `⏳ *Belum diupdate (${stale.length}):*\n${capList(stale, i => `• ${i.title}${dueTag(i)}`, 8)}`,
  ].filter(Boolean)
  return [intro, `👤 *Pekerjaan kamu hari ini: ${mine.length}*`, ...parts, closing].filter(Boolean).join('\n\n')
}

function message({ title, key, groups, items }, recipients, todayWIB, hide) {
  const nameOf = Object.fromEntries(groups.flatMap(g => g.people).map(m => [m.id, m.name]))
  const body = formatEveningReport({ groups, items, todayWIB, nameOf, hide })
  return recipients.map(userId => ({ userId, type: 'TEAM_EVENING_REPORT', title, waTitle: waBold(title), message: body, link: '/workload', group: key }))
}

/** Semua tim beserta pekerjaan hari ini: [{ key, division, title, recipients, groups, items, split }]. */
export async function loadEveningTeams(todayWIB) {
  const loaders = [
    async () => {
      const [dirs, pms, members] = await Promise.all([
        activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
        activeUsers({ role: 'PROJECT_MANAGER', divisi: 'EVENT' }),
        activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
      ])
      // Direktur Event + PM Event: dipecah per tim (pesan pembuka + satu pesan per tim)
      return { key: 'event', division: 'Event', title: 'Laporan malam tim Event', recipients: [...dirs, ...pms].map(d => d.id), groups: groupByRole(members, EVENT_GROUPS), split: true }
    },
    async () => {
      const [coords, members] = await Promise.all([
        creativeCoordinatorIds(),
        prisma.user.findMany({
          where: { divisi: 'CREATIVE', employeeStatus: 'ACTIVE', role: { notIn: EXCLUDED_ROLES }, email: { notIn: HIDDEN_EMAILS } },
          select: { id: true, name: true, role: true }, orderBy: { name: 'asc' },
        }).then(users => markAway(users, todayWIB)),
      ])
      return { key: 'creative', division: 'Creative', title: 'Laporan malam tim Creative', recipients: coords, groups: groupByName(members, CREATIVE_GROUPS) }
    },
    ...[['ph', 'PH', DIVISION_DIGESTS.ph], ['finance', 'Finance & HRGA', DIVISION_DIGESTS.finance]].map(([key, division, cfg]) => async () => {
      const [dirs, all] = await Promise.all([
        activeUsers({ role: 'DIRECTOR', divisi: cfg.divisi }),
        activeUsers({ divisi: cfg.divisi, role: { notIn: EXCLUDED_ROLES } }),
      ])
      const members = all.filter(m => !cfg.skip.some(n => same(n, m.name)))
      return { key, division, title: cfg.title.replace('Ringkasan pagi', 'Laporan malam'), recipients: dirs.map(d => d.id), groups: groupByName(members, cfg.groups, { skip: cfg.skip }) }
    }),
  ]
  const teams = []
  for (const load of loaders) {
    const t = await load()
    const people = t.groups.flatMap(g => g.people)
    if (people.length) teams.push({ ...t, items: await loadDayItems(people.map(p => p.id), todayWIB) })
  }
  return teams
}

/** Susun semua pesan laporan malam untuk WA pribadi atasan (tanpa mengirim). `add`: penerima tambahan per kelompok. */
export async function buildEveningMessages(todayWIB, teams, { add = {}, hide = [] } = {}) {
  const out = []
  for (const t of teams || await loadEveningTeams(todayWIB)) {
    const recipients = [...t.recipients, ...(await addedUsers(add[t.key] || [], t.recipients.map(id => ({ id })))).map(u => u.id)]
    if (!recipients.length) continue
    if (t.split) {
      const nameOf = Object.fromEntries(t.groups.flatMap(g => g.people).map(m => [m.id, m.name]))
      for (const userId of recipients) {
        buildEventEveningSplit({ groups: t.groups, items: t.items, todayWIB, nameOf, selfId: userId, hide })
          .forEach(m => out.push({ userId, type: 'TEAM_EVENING_REPORT', group: t.key, ...m }))
      }
    } else out.push(...message(t, recipients, todayWIB, hide))
  }
  out.push(...await buildLeaderEveningMessages(todayWIB, { hide }))
  return out
}

/**
 * Leader tim informal Event (Putra → Project Officer, Doddi → Production; lihat EVENT_TEAMS):
 * laporan malam timnya sendiri, didahului daftar anggota yang belum laporan sore.
 */
export async function buildLeaderEveningMessages(todayWIB, { hide = [] } = {}) {
  const members = await activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } })
  const teams = EVENT_TEAMS.map(team => ({
    team,
    leader: members.find(m => same(m.name, team.leader)),
    people: team.members.map(n => members.find(m => same(m.name, n))).filter(Boolean),
  })).filter(t => t.leader && t.people.length)
  if (!teams.length) return []
  const ids = [...new Set(teams.flatMap(t => t.people.map(p => p.id)))]
  const [items, reported, eventDays] = await Promise.all([
    loadDayItems(ids, todayWIB),
    prisma.dailyCheckIn.findMany({
      where: { date: todayWIB, userId: { in: ids }, OR: [{ eveningAt: { not: null } }, { eveningReasonStatus: 'APPROVED' }] },
      select: { userId: true },
    }),
    loadEventDays({ from: todayWIB, userIds: ids }),
  ])
  // Yang sedang event/syuting tidak didaftar "belum laporan sore"
  const done = new Set([...reported.map(r => r.userId), ...eventDays.keys()])
  return teams.map(({ team, leader, people }) => {
    const title = `Laporan malam tim ${team.title}`
    const nameOf = Object.fromEntries(people.map(p => [p.id, p.name]))
    const body = formatEveningReport({ groups: [{ label: team.title, people }], items, todayWIB, nameOf, hide })
      .replace(/^Update hari ini per orang:\n\*[^*\n]+\*\n/, 'Update hari ini per orang:\n')
    // Sebelum batas laporan sore, daftarnya belum tentu benar
    const missing = hide.includes('missing') || !isPastEveningDeadline() ? [] : people.filter(p => p.id !== leader.id && !p.away && !done.has(p.id))
    return {
      userId: leader.id, type: 'TEAM_EVENING_REPORT', title, waTitle: waBold(title), link: '/workload', group: 'leaders',
      message: [missing.length ? formatMissingSection('evening', missing, hhmmWIB()) : null, body].filter(Boolean).join('\n\n'),
    }
  })
}

const sumStats = (people, items) => people.reduce((a, p) => {
  const s = eveningStats(items, p.id)
  return { total: a.total + s.total, done: a.done + s.done, updated: a.updated + s.updated, blocked: a.blocked + s.blocked, stale: a.stale + s.stale }
}, { total: 0, done: 0, updated: 0, blocked: 0, stale: 0 })

/** Mis. "6 (3 selesai, 1 diupdate, 2 belum diupdate)". */
function statsText(everyone, items) {
  const people = everyone.filter(p => !p.away)
  if (!people.length) return ABSENCE_LABEL.toLowerCase()
  const s = sumStats(people, items)
  const parts = [s.done && `${s.done} selesai`, s.updated && `${s.updated} diupdate`, s.blocked && `${s.blocked} tertahan`, s.stale && `${s.stale} belum diupdate`].filter(Boolean)
  return `${s.total}${parts.length ? ` (${parts.join(', ')})` : ` (${ZERO_NOTE})`}`
}

/**
 * Ringkasan untuk grup WA: semua divisi dalam satu pesan. `missing`: yang belum laporan sore
 * di semua divisi (null = datanya tidak ada). `away`: yang cuti/ganti hari, nama saja. Akun sistem dan yang tidak wajib lapor tidak didaftar.
 */
export function buildGroupEveningSummary({ teams, missing, away = [], hhmm, opening, closing }) {
  const title = 'Laporan malam semua divisi'
  const people = missing?.filter(p => !isBriefingExempt(p) && !HIDDEN_EMAILS.includes(p.email))
  const awayNames = away.filter(p => !HIDDEN_EMAILS.includes(p.email)).map(p => p.name).sort((a, b) => a.localeCompare(b))
  const perDivision = teams.map(t => (t.groups.length === 1
    ? `*${t.division}:* ${statsText(t.groups[0].people, t.items)}`
    : `*${t.division}*\n${t.groups.map(g => `- ${g.label}: ${statsText(g.people, t.items)}`).join('\n')}`))
  return {
    title, waTitle: waBold(title), link: '/workload',
    message: [
      opening,
      people && (people.length ? formatMissingSection('evening', people, hhmm, { showDivision: true }) : '✅ *Semua yang wajib lapor sudah laporan sore.*'),
      awayNames.length && `🌴 *${ABSENCE_LABEL}:* ${awayNames.join(', ')}`,
      `Update hari ini per divisi:\n\n${perDivision.join('\n\n')}`,
      closing,
    ].filter(Boolean).join('\n\n'),
  }
}

/** Kirim ringkasan ke grup WA terpilih (Pengaturan › Grup WA). Tidak melempar error. */
async function sendSummaryToGroup(summary) {
  try {
    return await paced(() => sendToDailyGroup({ type: 'WA_GROUP_EVENING_SUMMARY', title: summary.title, message: waText(summary) }))
  } catch (e) {
    console.error('[evening-report] ringkasan ke grup WA gagal', e)
    return { ok: false, detail: String(e?.message || e) }
  }
}

/** Ringkasan grup dengan data saat ini, untuk kirim manual dan pratinjau. `send` false = teksnya saja. `config`: teks yang belum disimpan. */
export async function groupSummaryNow({ send = false, config } = {}) {
  const today = todayWIBStr()
  const [teams, { people, away }, { opening, closing }] = await Promise.all([
    loadEveningTeams(today), missingBySuperior('evening', today), config || getMessageConfig('eveningSummary'),
  ])
  const summary = buildGroupEveningSummary({ teams, missing: people, away, hhmm: hhmmWIB(), opening, closing })
  return send ? sendSummaryToGroup(summary) : { text: waText(summary) }
}

/** Kirim ringkasan semua divisi ke grup WA (selalu 21.00). Tidak melempar error. */
export async function sendEveningGroupSummary({ teams, missing, away }) {
  if (!teams.length) return { skipped: 'tidak ada ringkasan' }
  try {
    const { enabled, opening, closing } = await getMessageConfig('eveningSummary')
    return enabled
      ? await sendSummaryToGroup(buildGroupEveningSummary({ teams, missing, away, hhmm: hhmmWIB(), opening, closing }))
      : { skipped: 'dimatikan di Notifikasi WA' }
  } catch (e) {
    console.error('[evening-report] pengaturan grup WA gagal dibaca', e)
    return { ok: false, detail: String(e?.message || e) }
  }
}

/** Laporan malam tim Event dipecah per tim (David, Wulan, Irham; lihat buildEventMorningSplit). */
export function buildEventEveningSplit({ groups, items, todayWIB, nameOf, topSection = null, selfId = null, hide = [] }) {
  const lines = groups.map(g => `- ${g.label}: ${statsText(g.people, items)}`)
  const title = 'Laporan malam tim Event'
  const detailLine = `Rincian ${groups.map(g => g.label).join(', ')} menyusul di pesan berikutnya.`
  const overview = {
    title, waTitle: waBold(title), link: '/workload',
    message: [topSection, `Update hari ini per tim:\n${lines.join('\n')}`, detailLine].filter(Boolean).join('\n\n'),
    groupSummary: true, // isinya tercakup di ringkasan grup WA (lihat runEvening di waPersonal)
  }
  const sections = groups.map(g => {
    const t = `Laporan malam Event — ${g.label}`
    const body = formatEveningReport({ groups: [g], items, todayWIB, nameOf, zeroNote: ZERO_NOTE, idleNote: IDLE_CHECK_NOTE, selfId, byPerson: true, hide })
      .replace(/^Update hari ini per orang:\n\*[^*\n]+\*\n/, 'Update hari ini per orang:\n')
    return { title: t, waTitle: waBold(t), link: '/workload', message: body }
  })
  return [overview, ...sections]
}
