/**
 * Laporan malam tim (cron 21:00 WIB, setelah batas laporan sore) untuk penerima
 * ringkasan pagi versi tim: Direktur Event, Koordinator Creative, Direktur Finance & HRGA,
 * Direktur PH. Daftar pekerjaan = daftar ringkasan pagi (aktif + yang selesai hari ini),
 * disertai update progress hari ini.
 *
 * Agar tetap ringkas: satu baris angka per orang; rincian hanya untuk yang selesai,
 * tertahan, dan yang deadline-nya lewat/hari ini tetapi belum diupdate. Update lancar
 * (on track) cukup dihitung.
 */
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import {
  BLOCKED_LABEL, EVENT_GROUPS, DIVISION_DIGESTS, EXCLUDED_ROLES, HIDDEN_EMAILS,
  activeUsers, groupByRole, groupByName, waBold, ymdWIB,
} from '@/lib/teamDigest'
import { CREATIVE_GROUPS, creativeCoordinatorIds } from '@/lib/creativeNotify'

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

export function formatEveningReport({ groups, items, todayWIB, nameOf }) {
  const people = groups.flatMap(g => g.people)
  const perGroup = groups.map(g => `*${g.label}*\n` + g.people.map(p => {
    const s = eveningStats(items, p.id)
    const parts = [s.done && `${s.done} selesai`, s.updated && `${s.updated} diupdate`, s.blocked && `${s.blocked} tertahan`, s.stale && `${s.stale} belum diupdate`].filter(Boolean)
    return `- ${p.name} ${s.total}${parts.length ? `: ${parts.join(', ')}` : ''}`
  }).join('\n')).join('\n\n')

  // Urutan mengikuti kelompok → orang → deadline terdekat
  const all = people.flatMap(p => items.filter(i => i.who === p.id).sort(byDue))
  const line = i => `• ${nameOf[i.who]}: ${i.title}`
  const done = all.filter(i => i.done)
  const blocked = all.filter(isBlocked)
  const dueStale = all.filter(i => isStale(i) && i.due && ymdWIB(i.due) <= todayWIB)
  return [
    `Update hari ini per orang:\n${perGroup}`,
    done.length ? `✅ *Selesai hari ini (${done.length}):*\n${capList(done, line)}` : null,
    blocked.length ? `⛔ *Tertahan (${blocked.length}):*\n${capList(blocked, i => `${line(i)} — ${BLOCKED_LABEL[i.upd.status]}${i.upd.note ? `: ${i.upd.note}` : ''}`)}` : null,
    dueStale.length ? `⚠️ *Deadline lewat/hari ini, belum diupdate (${dueStale.length}):*\n${capList(dueStale, i => `${line(i)} — ${ymdWIB(i.due) === todayWIB ? 'hari ini' : fmtShort(ymdWIB(i.due))}`)}` : null,
  ].filter(Boolean).join('\n\n')
}

/**
 * Pengingat pribadi pukul 20:00 untuk staf yang belum laporan sore: rincian pekerjaannya
 * hari ini + permintaan update sebelum batas, karena ringkasannya dibagikan ke atasan.
 */
export function formatPersonalReminder({ items, todayWIB, deadlineHour }) {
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
  const intro = `Kamu belum mengirim laporan progress sore hari ini. Mohon update progress pekerjaanmu dan kirim laporan *sebelum pukul ${deadlineHour}:00 WIB*, karena ringkasan pekerjaanmu akan dibagikan ke atasanmu.`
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
      const [dirs, members] = await Promise.all([
        activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
        activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
      ])
      return { title: 'Laporan malam tim Event', recipients: dirs.map(d => d.id), groups: groupByRole(members, EVENT_GROUPS) }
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
    out.push(...message(t.title, t.recipients, t.groups, items, todayWIB))
  }
  return out
}

export async function sendEveningReports(todayWIB, { decorate = m => m } = {}) {
  const messages = await buildEveningMessages(todayWIB)
  await Promise.all(messages.map(m => notifyUser(decorate(m))))
  return { sent: messages.length }
}

/** Laporan malam Direktur Event dipecah per tim (lihat buildEventMorningSplit). */
export function buildEventEveningSplit({ groups, items, todayWIB, nameOf, topSection = null }) {
  const stats = g => g.people.reduce((a, p) => {
    const s = eveningStats(items, p.id)
    return { total: a.total + s.total, done: a.done + s.done, updated: a.updated + s.updated, blocked: a.blocked + s.blocked, stale: a.stale + s.stale }
  }, { total: 0, done: 0, updated: 0, blocked: 0, stale: 0 })
  const lines = groups.map(g => {
    const s = stats(g)
    const parts = [s.done && `${s.done} selesai`, s.updated && `${s.updated} diupdate`, s.blocked && `${s.blocked} tertahan`, s.stale && `${s.stale} belum diupdate`].filter(Boolean)
    return `- ${g.label}: ${s.total}${parts.length ? ` (${parts.join(', ')})` : ''}`
  })
  const withWork = groups.filter(g => stats(g).total > 0)
  const title = 'Laporan malam tim Event'
  const overview = {
    title, waTitle: waBold(title), link: '/workload',
    message: [topSection, `Update hari ini per tim:\n${lines.join('\n')}`,
      withWork.length ? `Rincian ${withWork.map(g => g.label).join(', ')} menyusul di pesan berikutnya.` : null].filter(Boolean).join('\n\n'),
  }
  const sections = withWork.map(g => {
    const t = `Laporan malam Event — ${g.label}`
    const body = formatEveningReport({ groups: [g], items, todayWIB, nameOf })
      .replace(/^Update hari ini per orang:\n\*[^*\n]+\*\n/, 'Update hari ini per orang:\n')
    return { title: t, waTitle: waBold(t), link: '/workload', message: body }
  })
  return [overview, ...sections]
}
