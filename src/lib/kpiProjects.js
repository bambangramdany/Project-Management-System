// Keterlibatan project per periode KPI (logika murni, tanpa database).
//
// Setiap project masuk tepat satu kelompok, dinilai pada akhir periode (atau hari ini bila periode masih berjalan):
//   LOST        kalah/batal di dalam periode
//   EVENT_DAY   tanggal event jatuh di dalam periode dan sudah berjalan
//   PREPARATION dikerjakan sebagai Preparation di dalam periode
//   PITCHING    dikerjakan sebagai Pitching / Waiting Result di dalam periode
// Project yang event-nya sudah selesai sebelum periode, atau hanya Hold, tidak ditampilkan.
//
// Semua tanggal dibandingkan sebagai 'YYYY-MM-DD' WIB, karena server berjalan di UTC.
import { wibDate } from './workHistory'

export const KPI_PROJECT_PHASES = [
  { key: 'PITCHING', label: 'Pitching' },
  { key: 'PREPARATION', label: 'Preparation' },
  { key: 'EVENT_DAY', label: 'Event Day' },
  { key: 'LOST', label: 'Lost' },
]

const LOST = ['FAILED', 'CANCELED']
const PITCHING = ['PITCHING', 'WAITING_PITCH_RESULT']
const RUNNING = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']

export const INVOLVEMENT_ROLES = [
  { key: 'MAIN', label: 'Main PIC' },
  { key: 'SUPPORT', label: 'Support' },
  { key: 'MEMBER', label: 'Anggota' },
  { key: 'NO_PIC', label: 'PIC belum diisi' },
]

// Hanya PM/Producer yang disebut Support saat bukan PIC; jabatan lain adalah anggota tim.
const SUPPORT_ROLES = ['PROJECT_MANAGER', 'PRODUCER']

/** Peran satu orang di project yang melibatkannya. */
export function involvementRole(project, user) {
  if (!project.picId) return 'NO_PIC'
  if (project.picId === user.id) return 'MAIN'
  return SUPPORT_ROLES.includes(user.role) ? 'SUPPORT' : 'MEMBER'
}

export const isPeriod = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '')

/** Batas periode; `cutoff` = akhir bulan atau hari ini, mana yang lebih dulu. */
export function periodBounds(period, now = new Date()) {
  const [y, m] = period.split('-').map(Number)
  const start = `${period}-01`
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  const today = wibDate(now)
  return { start, end, cutoff: today < end ? today : end, started: start <= today }
}

/** Riwayat status: [{ status, from }] urut waktu. `from` null = sejak awal. */
function statusHistory(project, changes) {
  const sorted = [...changes].sort((a, b) => new Date(a.at) - new Date(b.at))
  const first = sorted.length ? sorted[0].from : project.status
  return [{ status: first, from: null }, ...sorted.map(c => ({ status: c.to, from: wibDate(c.at) }))]
}

function eventRanges(project) {
  const rows = project.projectDates?.length ? project.projectDates : [project]
  return rows
    .map(d => ({ start: wibDate(d.startDate || d.endDate), end: wibDate(d.endDate || d.startDate) }))
    .filter(r => r.start)
    .sort((a, b) => a.start.localeCompare(b.start))
}

/**
 * @param {object} project  { status, createdAt, briefDate, submitDate, submitDate2, startDate, endDate, projectDates }
 * @param {{ from: string, to: string, at: Date|string }[]} changes  perubahan status dari audit log
 * @returns {{ phase, status, eventStart, eventEnd, lostDate } | null}
 */
export function classifyForPeriod(project, changes, { start, cutoff, started }) {
  if (!started) return null

  // Project hasil impor dibuat belakangan, jadi tanggal brief/submit ikut menentukan awal pengerjaan.
  const begun = [project.createdAt, project.briefDate, project.submitDate].filter(Boolean).map(wibDate).sort()[0]
  const history = statusHistory(project, changes)
  const upToCutoff = history.filter(h => !h.from || h.from <= cutoff)
  const last = upToCutoff[upToCutoff.length - 1]
  const ranges = eventRanges(project)
  const span = (list) => ({ eventStart: list[0]?.start || null, eventEnd: list.map(r => r.end).sort().pop() || null })

  if (LOST.includes(last.status)) {
    // Data lama tanpa riwayat: pakai tanggal terdekat yang ada sebagai perkiraan.
    const lostDate = last.from || wibDate(project.submitDate2 || project.submitDate || project.startDate || project.briefDate || project.createdAt)
    if (lostDate < start || lostDate > cutoff) return null
    return { phase: 'LOST', status: last.status, ...span(ranges), lostDate: last.from }
  }

  const inPeriod = ranges.filter(r => r.start <= cutoff && r.end >= start)
  if (RUNNING.includes(last.status) && inPeriod.length) {
    return { phase: 'EVENT_DAY', status: last.status, ...span(inPeriod), lostDate: null }
  }

  if (begun > cutoff) return null
  if (ranges.length && ranges.every(r => r.end < start)) return null

  const held = upToCutoff
    .filter((h, i) => i === upToCutoff.length - 1 || upToCutoff[i + 1].from >= start)
    .map(h => h.status)
  const upcoming = ranges.filter(r => r.end >= start)
  const result = (phase) => ({ phase, status: last.status, ...span(upcoming), lostDate: null })

  if (held.includes('EVENT_DAY') && !ranges.length) return result('EVENT_DAY')
  // Kembali ke pitching setelah sempat Preparation: ikuti status terakhir.
  if (PITCHING.includes(last.status)) return result('PITCHING')
  if (held.includes('PREPARATION') || held.includes('EVENT_DAY')) return result('PREPARATION')
  if (held.some(s => PITCHING.includes(s))) return result('PITCHING')
  return null
}
