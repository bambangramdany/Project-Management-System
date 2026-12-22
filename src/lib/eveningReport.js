/**
 * Laporan malam tim (cron 21:00 WIB, setelah batas laporan sore) untuk penerima
 * ringkasan pagi versi tim: Direktur & PM Event (dipecah per tim), Koordinator Creative,
 * Direktur Finance & HRGA, Direktur PH. Daftar pekerjaan = daftar ringkasan pagi (aktif + yang selesai hari ini),
 * disertai update progress hari ini.
 *
 * Agar tetap ringkas: satu baris angka per orang; rincian hanya untuk yang selesai,
 * tertahan, dan yang deadline-nya lewat/hari ini tetapi belum diupdate. Update lancar
 * (on track) cukup dihitung.
 */
import { prisma } from '@/lib/prisma'
import { paced, waText } from '@/lib/notify'
import { sendToDailyGroup } from '@/lib/waGroup'
import {
  BLOCKED_LABEL, EVENT_GROUPS, EVENT_TEAMS, DIVISION_DIGESTS, EXCLUDED_ROLES, HIDDEN_EMAILS,
  ZERO_NOTE, IDLE_CHECK_NOTE, listByPerson, activeUsers, groupByRole, groupByName, waBold, ymdWIB, sendInOrder,
} from '@/lib/teamDigest'
import { CREATIVE_GROUPS, creativeCoordinatorIds } from '@/lib/creativeNotify'
import { loadEventDays } from '@/lib/eventDay'
import { EVENT_GRACE_HOUR_WIB } from '@/lib/checkinTime'
import { formatMissingSection, hhmmWIB } from '@/lib/checkinRecap'

const fmtShort = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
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

export function formatEveningReport({ groups, items, todayWIB, nameOf, zeroNote = null, idleNote = null, selfId = null, byPerson = false }) {
  const people = groups.flatMap(g => g.people)
  const perGroup = groups.map(g => `*${g.label}*\n` + g.people.map(p => {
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
  return [
    `Update hari ini per orang:\n${perGroup}`,
    done.length ? `✅ *Selesai hari ini (${done.length}):*\n${list(done)}` : null,
    blocked.length ? `⛔ *Tertahan (${blocked.length}):*\n${list(blocked, i => ` — ${BLOCKED_LABEL[i.upd.status]}${i.upd.note ? `: ${i.upd.note}` : ''}`)}` : null,
    dueStale.length ? `⚠️ *Deadline lewat/hari ini, belum diupdate (${dueStale.length}):*\n${list(dueStale, i => ` — ${ymdWIB(i.due) === todayWIB ? 'hari ini' : fmtShort(ymdWIB(i.due))}`)}` : null,
    idle.length ? `💤 *Tidak ada pekerjaan hari ini:*\n${idle.join('\n')}\n${idleNote}` : null,
  ].filter(Boolean).join('\n\n')
}

/**
 * Pengingat pribadi pukul 20:00 untuk staf yang belum laporan sore: rincian pekerjaannya
 * hari ini + permintaan update sebelum batas, karena ringkasannya dibagikan ke atasan.
 */
export function formatPersonalReminder({ items, todayWIB, deadlineHour, eventDay = null }) {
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
    : `Kamu belum mengirim laporan progress sore hari ini. Mohon update progress pekerjaanmu dan kirim laporan *sebelum pukul ${deadlineHour}:00 WIB*, karena ringkasan pekerjaanmu akan dibagikan ke atasanmu.`
  if (!mine.length) return intro
  const parts = [
    done.length && `✅ *Selesai (${done.length}):*\n${capList(done, i => `• ${i.title}`, 8)}`,
    blocked.length && `⛔ *Tertahan / tertunda (${blocked.length}):*\n${capList(blocked, i => `• ${i.title} — ${BLOCKED_LABEL[i.upd.status]}${i.upd.note ? `: ${i.upd.note}` : ''}`, 8)}`,
    updated.length && `📝 *Sudah diupdate, on track (${updated.length}):*\n${capList(updated, i => `• ${i.title}`, 5)}`,
    stale.length && `⏳ *Belum diupdate (${stale.length}):*\n${capList(stale, i => `• ${i.title}${dueTag(i)}`, 8)}`,
  ].filter(Boolean)
  return [intro, `👤 *Pekerjaan kamu hari ini: ${mine.length}*`, ...parts].join('\n\n')
}

function message(title, recipients, groups, items, todayWIB) {
  const nameOf = Object.fromEntries(groups.flatMap(g => g.people).map(m => [m.id, m.name]))
  const body = formatEveningReport({ groups, items, todayWIB, nameOf })
  return recipients.map(userId => ({ userId, type: 'TEAM_EVENING_REPORT', title, waTitle: waBold(title), message: body, link: '/workload' }))
}

/** Susun semua pesan laporan malam (tanpa mengirim). */
export async function buildEveningMessages(todayWIB) {
  const out = []
  const teams = [
    async () => {
      const [dirs, pms, members] = await Promise.all([
        activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
        activeUsers({ role: 'PROJECT_MANAGER', divisi: 'EVENT' }),
        activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
      ])
      // Direktur Event + PM Event: dipecah per tim (pesan pembuka + satu pesan per tim)
      // groupUserId: ringkasan milik Direktur (rekap "belum laporan sore" paling lengkap) yang dikirim ke grup WA
      return { title: 'Laporan malam tim Event', recipients: [...dirs, ...pms].map(d => d.id), groups: groupByRole(members, EVENT_GROUPS), split: true, groupUserId: (dirs[0] || pms[0])?.id }
    },
    async () => {
      const [coords, members] = await Promise.all([
        creativeCoordinatorIds(),
        prisma.user.findMany({
          where: { divisi: 'CREATIVE', employeeStatus: 'ACTIVE', role: { notIn: EXCLUDED_ROLES }, email: { notIn: HIDDEN_EMAILS } },
          select: { id: true, name: true, role: true }, orderBy: { name: 'asc' },
        }),
      ])
      return { title: 'Laporan malam tim Creative', recipients: coords, groups: groupByName(members, CREATIVE_GROUPS) }
    },
    ...Object.values(DIVISION_DIGESTS).map(cfg => async () => {
      const [dirs, all] = await Promise.all([
        activeUsers({ role: 'DIRECTOR', divisi: cfg.divisi }),
        activeUsers({ divisi: cfg.divisi, role: { notIn: EXCLUDED_ROLES } }),
      ])
      const members = all.filter(m => !cfg.skip.some(n => same(n, m.name)))
      return { title: cfg.title.replace('Ringkasan pagi', 'Laporan malam'), recipients: dirs.map(d => d.id), groups: groupByName(members, cfg.groups, { skip: cfg.skip }) }
    }),
  ]
  for (const load of teams) {
    const t = await load()
    const people = t.groups.flatMap(g => g.people)
    if (!t.recipients.length || !people.length) continue
    const items = await loadDayItems(people.map(p => p.id), todayWIB)
    if (t.split) {
      const nameOf = Object.fromEntries(people.map(m => [m.id, m.name]))
      for (const userId of t.recipients) {
        buildEventEveningSplit({ groups: t.groups, items, todayWIB, nameOf, selfId: userId })
          .forEach(m => out.push({ userId, type: 'TEAM_EVENING_REPORT', ...m, ...(m.groupSummary && userId === t.groupUserId ? { forGroup: true } : {}) }))
      }
    } else out.push(...message(t.title, t.recipients, t.groups, items, todayWIB))
  }
  out.push(...await buildLeaderEveningMessages(todayWIB))
  return out
}

/**
 * Leader tim informal Event (Putra → Project Officer, Doddi → Production; lihat EVENT_TEAMS):
 * laporan malam timnya sendiri, didahului daftar anggota yang belum laporan sore.
 */
export async function buildLeaderEveningMessages(todayWIB) {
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
    const body = formatEveningReport({ groups: [{ label: team.title, people }], items, todayWIB, nameOf })
      .replace(/^Update hari ini per orang:\n\*[^*\n]+\*\n/, 'Update hari ini per orang:\n')
    const missing = people.filter(p => p.id !== leader.id && !done.has(p.id))
    return {
      userId: leader.id, type: 'TEAM_EVENING_REPORT', title, waTitle: waBold(title), link: '/workload',
      message: [missing.length ? formatMissingSection('evening', missing, hhmmWIB()) : null, body].filter(Boolean).join('\n\n'),
    }
  })
}

const GROUP_DETAIL_LINE = 'Rincian per orang dikirim ke WA pribadi atasan tim.'

/**
 * Kirim ringkasan tim Event (satu pesan) ke grup WA terpilih (Pengaturan › Grup WA).
 * Mengembalikan { ok, ... }; tidak melempar error.
 */
async function sendSummaryToGroup(main) {
  try {
    const message = main.detailLine ? main.message.replace(main.detailLine, () => GROUP_DETAIL_LINE) : main.message
    return await paced(() => sendToDailyGroup({
      type: 'WA_GROUP_EVENING_SUMMARY', title: main.title, message: waText({ ...main, message }),
    }))
  } catch (e) {
    console.error('[evening-report] ringkasan ke grup WA gagal', e)
    return { ok: false, detail: String(e?.message || e) }
  }
}

export async function sendEveningReports(todayWIB, { decorate = m => m } = {}) {
  let messages = await buildEveningMessages(todayWIB)
  // Rekap "belum laporan sore" dipasang ke ringkasan lebih dulu agar ikut terkirim ke grup
  messages = messages.map(m => (m.groupSummary ? decorate(m) : m))

  // Ringkasan tim Event pindah dari WA pribadi ke grup. Rincian per tim tetap WA pribadi.
  // Bila grup belum dipilih atau gagal kirim, ringkasan tetap dikirim ke WA pribadi seperti semula.
  let group = { skipped: 'tidak ada ringkasan' }
  const main = messages.find(m => m.forGroup)
  if (main) {
    group = await sendSummaryToGroup(main)
    if (group.ok) messages = messages.map(m => (m.groupSummary ? { ...m, whatsapp: false } : m)) // tetap tercatat di aplikasi
  }

  await sendInOrder(messages, { decorate })
  return { recipients: new Set(messages.map(m => m.userId)).size, sent: messages.length, group }
}

/** Laporan malam tim Event dipecah per tim (David, Wulan, Irham; lihat buildEventMorningSplit). */
export function buildEventEveningSplit({ groups, items, todayWIB, nameOf, topSection = null, selfId = null }) {
  const stats = g => g.people.reduce((a, p) => {
    const s = eveningStats(items, p.id)
    return { total: a.total + s.total, done: a.done + s.done, updated: a.updated + s.updated, blocked: a.blocked + s.blocked, stale: a.stale + s.stale }
  }, { total: 0, done: 0, updated: 0, blocked: 0, stale: 0 })
  const lines = groups.map(g => {
    const s = stats(g)
    const parts = [s.done && `${s.done} selesai`, s.updated && `${s.updated} diupdate`, s.blocked && `${s.blocked} tertahan`, s.stale && `${s.stale} belum diupdate`].filter(Boolean)
    return `- ${g.label}: ${s.total}${parts.length ? ` (${parts.join(', ')})` : ` (${ZERO_NOTE})`}`
  })
  const title = 'Laporan malam tim Event'
  const detailLine = `Rincian ${groups.map(g => g.label).join(', ')} menyusul di pesan berikutnya.`
  const overview = {
    title, waTitle: waBold(title), link: '/workload',
    message: [topSection, `Update hari ini per tim:\n${lines.join('\n')}`, detailLine].filter(Boolean).join('\n\n'),
    // Pesan ini dikirim ke grup WA (lihat sendEveningReports); detailLine diganti karena
    // anggota grup tidak menerima "pesan berikutnya".
    groupSummary: true, detailLine,
  }
  const sections = groups.map(g => {
    const t = `Laporan malam Event — ${g.label}`
    const body = formatEveningReport({ groups: [g], items, todayWIB, nameOf, zeroNote: ZERO_NOTE, idleNote: IDLE_CHECK_NOTE, selfId, byPerson: true })
      .replace(/^Update hari ini per orang:\n\*[^*\n]+\*\n/, 'Update hari ini per orang:\n')
    return { title: t, waTitle: waBold(t), link: '/workload', message: body }
  })
  return [overview, ...sections]
}
