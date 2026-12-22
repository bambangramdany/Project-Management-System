/**
 * Hitungan Rekap Bulanan (tab di halaman Workload Tim). Semua tanggal dalam WIB.
 *
 *   - Hari kerja: Senin–Jumat dan bukan hari libur, dari awal bulan sampai hari ini
 *     (atau sampai akhir bulan untuk bulan yang sudah lewat). Sama dengan Laporan Kinerja.
 *   - Tanggal selesai: completedAt → update terakhir berstatus Selesai → tanggal terakhir diubah.
 *     Dua yang terakhir hanya untuk data lama; completedAt dicatat sejak Des 2026.
 *   - Belum selesai & terlambat: posisi di akhir periode, bukan posisi saat rekap dibuka.
 *     Tugas yang deadline-nya hari ini belum dihitung terlambat.
 */
import { isWorkDay, todayWIBStr } from './holidays'

const STATUS_KEYS = { ON_TRACK: 'onTrack', DELAYED: 'delayed', HOLD: 'hold', PROBLEM: 'problem', DONE: 'doneUpdates' }

export const ATTENTION = {
  lateTasks: 3,       // terlambat ≥3 tugas
  updateRate: 20,     // kepatuhan update <20%
  minWorkDays: 5,     // aturan update dan "belum ada yang selesai" baru dinilai setelah 5 hari kerja
}

const wibDate = dt => (dt ? new Date(new Date(dt).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
/** ProgressUpdate.date disimpan sebagai tengah malam UTC, jadi tanggal UTC-nya yang dipakai. */
const updateDate = dt => new Date(dt).toISOString().slice(0, 10)

function workDays(from, to) {
  const out = []
  for (const d = new Date(from + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const ymd = d.toISOString().slice(0, 10)
    if (isWorkDay(ymd)) out.push(ymd)
  }
  return out
}

export const isValidMonth = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')

/** Batas periode untuk bulan YYYY-MM. */
export function recapPeriod(month, today = todayWIBStr()) {
  const [y, m] = month.split('-').map(Number)
  const first = `${month}-01`
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
  const asOf = today < last ? today : last
  return {
    month, first, last, next, asOf,
    // Bulan yang sudah lewat: deadline di hari terakhir pun sudah habis.
    lateBefore: today > last ? next : today,
    workDays: workDays(first, asOf),
    totalWorkDays: workDays(first, last).length,
  }
}

export function doneDate(task) {
  if (task.status !== 'DONE') return null
  if (task.completedAt) return wibDate(task.completedAt)
  const u = task.progressUpdates?.[0] // update Selesai terbaru
  return u ? updateDate(u.date) : wibDate(task.updatedAt)
}

/** Rekap satu orang. `tasks` = tugas project + pribadi miliknya, `updates` = ProgressUpdate-nya di bulan itu,
 *  `absences` = tanggal cuti/ganti hari (Set), tidak dihitung sebagai hari kerja. */
export function recapUser({ tasks, updates, period, absences }) {
  let selesai = 0, belumSelesai = 0, terlambat = 0
  for (const t of tasks) {
    const done = doneDate(t)
    if (done && done >= period.first && done <= period.asOf) { selesai++; continue }
    const wasOpen = !done || done > period.asOf
    if (!wasOpen || wibDate(t.assignedAt || t.createdAt) > period.asOf) continue
    belumSelesai++
    if (t.dueDate && wibDate(t.dueDate) < period.lateBefore) terlambat++
  }
  const total = selesai + belumSelesai

  const status = { onTrack: 0, delayed: 0, hold: 0, problem: 0, doneUpdates: 0 }
  const days = new Set()
  for (const u of updates) {
    if (STATUS_KEYS[u.status]) status[STATUS_KEYS[u.status]]++
    days.add(updateDate(u.date))
  }
  const myDays = period.workDays.filter(d => !absences?.has(d))
  const hariKerja = myDays.length
  const hariUpdate = myDays.filter(d => days.has(d)).length

  return {
    totalTugas: total, selesai, belumSelesai, terlambat,
    completionRate: total ? Math.round((selesai / total) * 100) : null, // null = tidak ada tugas
    hariUpdate, hariKerja,
    updateCompliance: hariKerja ? Math.round((hariUpdate / hariKerja) * 100) : null,
    ...status,
  }
}

/** Alasan seseorang perlu perhatian; array kosong bila tidak ada. */
export function attentionReasons(r) {
  const out = []
  const enoughDays = r.hariKerja >= ATTENTION.minWorkDays
  if (enoughDays && r.totalTugas > 0 && r.selesai === 0) out.push(`belum ada yang selesai dari ${r.totalTugas} tugas`)
  if (r.terlambat >= ATTENTION.lateTasks) out.push(`${r.terlambat} tugas terlambat`)
  if (enoughDays && r.updateCompliance < ATTENTION.updateRate) out.push(`update ${r.hariUpdate} dari ${r.hariKerja} hari`)
  return out
}
