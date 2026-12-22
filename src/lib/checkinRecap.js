/**
 * Rekap "belum check-in pagi" / "belum laporan sore" untuk atasan.
 *
 * Penerima yang juga mendapat ringkasan tim (David, Wulan, Irham, Fakhril, Anung, Guna)
 * menerima daftarnya sebagai bagian di ATAS ringkasan tersebut — satu pesan saja.
 * Atasan lain (mis. Owner) tetap menerima pesan rekap terpisah seperti biasa.
 */
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { getSuperiorIds } from '@/lib/checkinNotify'
import { loadEventDays } from '@/lib/eventDay'
import { loadAbsences } from '@/lib/absence'
import { EVENING_DEADLINE_HOUR_WIB, MORNING_DEADLINE_LABEL } from '@/lib/checkinTime'

const DIV_LABEL = { EVENT: 'Event', CREATIVE: 'Creative', PH: 'PH', FINANCE_HRGA: 'Finance & HRGA', MARKETING: 'Marketing' }
const DIV_ORDER = ['EVENT', 'CREATIVE', 'PH', 'FINANCE_HRGA', 'MARKETING']

const KINDS = {
  morning: {
    done: { OR: [{ morningAckAt: { not: null } }, { morningReasonStatus: 'APPROVED' }] },
    emoji: '🕗', label: 'Belum check-in',
    type: 'CHECKIN_MORNING_MISSING',
    title: n => `${n} orang belum check-in pagi`,
    intro: hhmm => `Belum check-in pagi (batas ${MORNING_DEADLINE_LABEL} WIB) per pukul ${hhmm} WIB hari ini:`,
  },
  evening: {
    done: { OR: [{ eveningAt: { not: null } }, { eveningReasonStatus: 'APPROVED' }] },
    emoji: '📭', label: 'Belum laporan sore',
    type: 'CHECKIN_EVENING_MISSING',
    title: n => `${n} orang belum laporan progress`,
    intro: hhmm => `Belum submit laporan progress sore (batas ${EVENING_DEADLINE_HOUR_WIB}:00 WIB) per pukul ${hhmm} WIB:`,
  },
}

const isDireksi = u => u.role === 'OWNER' || u.role === 'DIRECTOR'

/** Map superiorId → [{ name, divisi }] untuk yang belum check-in / laporan; `people` = daftarnya di semua divisi. Direksi (Owner, Director) tidak wajib.
 *  Laporan sore: yang sedang event/syuting tidak didaftar karena batas 21:00 tidak berlaku.
 *  Yang cuti/ganti hari (data HRD) tidak didaftar; namanya ada di `away`. */
export async function missingBySuperior(kind, todayWIB) {
  const [allUsers, done, absences] = await Promise.all([
    prisma.user.findMany({ where: { employeeStatus: 'ACTIVE' }, select: { id: true, name: true, email: true, role: true, divisi: true } }),
    prisma.dailyCheckIn.findMany({ where: { date: todayWIB, ...KINDS[kind].done }, select: { userId: true } }),
    loadAbsences({ from: todayWIB }),
  ])
  const doneSet = new Set(done.map(c => c.userId))
  if (kind === 'evening') for (const id of (await loadEventDays({ from: todayWIB })).keys()) doneSet.add(id)
  for (const id of absences.keys()) doneSet.add(id)
  const people = allUsers.filter(u => !isDireksi(u) && !doneSet.has(u.id))
  const map = new Map()
  for (const u of allUsers) {
    if (isDireksi(u) || doneSet.has(u.id)) continue
    for (const supId of getSuperiorIds(u, allUsers)) {
      if (!map.has(supId)) map.set(supId, [])
      if (!map.get(supId).some(x => x.name === u.name)) map.get(supId).push({ name: u.name, divisi: u.divisi })
    }
  }
  return { map, total: allUsers.filter(u => !isDireksi(u)).length, missing: people.length, people, away: allUsers.filter(u => !isDireksi(u) && absences.has(u.id)) }
}

const sortPeople = people => [...people].sort((a, b) =>
  (DIV_ORDER.indexOf(a.divisi) - DIV_ORDER.indexOf(b.divisi)) || a.name.localeCompare(b.name))

/** Bagian ringkas di atas ringkasan tim. Divisi ditampilkan bila daftar lintas divisi. */
export function formatMissingSection(kind, people, hhmm, { showDivision = false } = {}) {
  const k = KINDS[kind]
  const multi = showDivision || new Set(people.map(p => p.divisi)).size > 1
  const lines = sortPeople(people).map(p => `- ${p.name}${multi && DIV_LABEL[p.divisi] ? ` (${DIV_LABEL[p.divisi]})` : ''}`)
  return `${k.emoji} *${k.label} (per ${hhmm}):*\n${lines.join('\n')}`
}

/**
 * Penggabung: `decorate(msg)` menyisipkan bagian rekap ke pesan ringkasan bila penerimanya
 * punya daftar; `sendLeftovers()` mengirim rekap terpisah ke atasan yang belum kebagian.
 */
export function createRecapMerger(kind, map, hhmm) {
  const used = new Set()
  return {
    decorate(msg) {
      const people = map.get(msg.userId)
      if (!people?.length || used.has(msg.userId)) return msg
      used.add(msg.userId)
      return { ...msg, message: `${formatMissingSection(kind, people, hhmm)}\n\n${msg.message}` }
    },
    async sendLeftovers() {
      const k = KINDS[kind]
      let sent = 0
      for (const [userId, people] of map) {
        if (used.has(userId) || !people.length) continue
        await notifyUser({
          userId, type: k.type, title: k.title(people.length), link: '/my-tasks',
          message: `${k.intro(hhmm)}\n${sortPeople(people).map(p => `• ${p.name}`).join('\n')}`,
        })
        sent++
      }
      return { merged: used.size, separate: sent }
    },
  }
}

export const hhmmWIB = (d = new Date()) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(11, 16)
