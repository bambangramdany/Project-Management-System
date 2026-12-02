/**
 * Analisis riwayat kerja per orang, dari data yang sudah tercatat:
 *   - Task / PersonalTask (tanggal dibuat, mulai, deadline, status)
 *   - ProgressUpdate harian (status + catatan + tanda telat)
 *
 * Semua hitungan "hari" = HARI KERJA (Senin–Jumat).
 *
 * Keterbatasan (ditampilkan juga di UI):
 *   - "Tanggal diberikan" = tanggal tugas dibuat (tidak ada riwayat pemindahan tugas).
 *   - "Tanggal selesai" = update pertama berstatus Selesai. Jika tugas ditandai selesai
 *     di halaman project (tanpa update), dipakai tanggal terakhir tugas diubah → perkiraan.
 */

const BLOCKER_STATUSES = ['DELAYED', 'HOLD', 'PROBLEM']

export const STATUS_LABEL = {
  ON_TRACK: 'Berjalan',
  DELAYED: 'Terlambat',
  HOLD: 'Hold',
  PROBLEM: 'Bermasalah',
  DONE: 'Selesai',
}

// Ambang indikasi "kurang tanggap" — sengaja sederhana dan bisa dijelaskan.
export const THRESHOLDS = {
  slowResponseDays: 3,   // ≥3 hari kerja dari tugas dibuat sampai update pertama
  gapRatio: 0.4,         // ≥40% hari kerja tanpa update
  minTrackedDays: 3,     // gapRatio baru dinilai jika tugas berjalan ≥3 hari kerja
  onTrackOverdue: 2,     // ≥2 kali lapor "Berjalan" padahal sudah lewat deadline
}

// ── Tanggal ────────────────────────────────────────────────────────────────

/** DateTime → 'YYYY-MM-DD' dalam WIB */
export function wibDate(dt) {
  if (!dt) return null
  return new Date(new Date(dt).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

/** ProgressUpdate.date disimpan sebagai tengah malam UTC → ambil tanggal UTC-nya */
function updateDate(dt) {
  return new Date(dt).toISOString().slice(0, 10)
}

function isWorkDay(ymd) {
  const dow = new Date(ymd + 'T00:00:00Z').getUTCDay()
  return dow >= 1 && dow <= 5
}

function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Daftar hari kerja dari a s/d b (inklusif). Kosong jika a > b. */
export function workDaysBetween(a, b) {
  const out = []
  if (!a || !b || a > b) return out
  for (let d = a; d <= b; d = addDays(d, 1)) if (isWorkDay(d)) out.push(d)
  return out
}

/** Jumlah hari kerja SETELAH a sampai b (a tidak dihitung). */
export function workDaysAfter(a, b) {
  if (!a || !b || a >= b) return 0
  return workDaysBetween(addDays(a, 1), b).length
}

// ── Analisis satu tugas ────────────────────────────────────────────────────

/**
 * @param {object} item  { id, kind: 'task'|'personal', title, projectName, createdAt,
 *                         startDate?, dueDate?, status, updatedAt, progressUpdates[] }
 *                        progressUpdates sudah difilter milik user yang dianalisis.
 * @param {string} today    'YYYY-MM-DD' (WIB)
 * @param {string} [fromDate] awal periode analisis; hari tanpa update & waktu respons
 *                            hanya dihitung di dalam periode (tugas lama tidak membengkak)
 */
export function analyzeItem(item, today, fromDate = null) {
  const updates = [...(item.progressUpdates || [])]
    .map(u => ({ date: updateDate(u.date), status: u.status, note: u.note || null, late: !!u.late }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const assignedDate = wibDate(item.createdAt)
  const plannedStart = wibDate(item.startDate)
  // Mulai dihitung dari tanggal mulai rencana, tapi tidak sebelum tugas dibuat
  const startDate = plannedStart && plannedStart > assignedDate ? plannedStart : assignedDate
  const dueDate = wibDate(item.dueDate)

  const doneUpdate = updates.find(u => u.status === 'DONE')
  const isDone = item.status === 'DONE' || !!doneUpdate
  const doneDate = doneUpdate?.date || (isDone ? wibDate(item.updatedAt) : null)
  const doneApprox = isDone && !doneUpdate
  const endDate = doneDate || today

  const firstUpdate = updates[0]?.date || null
  // Respons: hari kerja dari tugas dibuat sampai update pertama.
  // Belum pernah update & masih berjalan → hitung sampai hari ini.
  const assignedInPeriod = !fromDate || assignedDate >= fromDate
  const responseDays = !assignedInPeriod ? null
    : firstUpdate ? workDaysAfter(assignedDate, firstUpdate)
    : (!isDone ? workDaysAfter(assignedDate, today) : null)

  const actualDays = workDaysBetween(startDate, endDate).length
  const plannedDays = dueDate ? Math.max(1, workDaysBetween(startDate, dueDate).length) : null
  const overdueDays = dueDate ? workDaysAfter(dueDate, endDate) : null

  // Hari kerja yang seharusnya ada update: dari mulai sampai selesai (atau kemarin
  // jika masih berjalan — hari ini belum lewat batas 21:00).
  const trackEnd = doneDate || addDays(today, -1)
  const trackStart = fromDate && fromDate > startDate ? fromDate : startDate
  const trackedDays = workDaysBetween(trackStart, trackEnd)
  const updateDays = new Set(updates.map(u => u.date))
  const updatesInWindow = updates.filter(u => u.date >= trackStart)
  const gapDays = trackedDays.filter(d => !updateDays.has(d)).length
  const gapRatio = trackedDays.length ? gapDays / trackedDays.length : 0

  const blockers = updates.filter(u => BLOCKER_STATUSES.includes(u.status))
  const lateUpdates = updates.filter(u => u.late).length
  const onTrackOverdue = dueDate ? updates.filter(u => u.status === 'ON_TRACK' && u.date > dueDate).length : 0

  // ── Klasifikasi + alasan yang bisa dibaca ──
  const unresponsive = []
  if (!updatesInWindow.length && trackedDays.length >= 2) {
    unresponsive.push(`Tidak ada update selama ${trackedDays.length} hari kerja`)
  } else if (responseDays !== null && responseDays >= THRESHOLDS.slowResponseDays) {
    unresponsive.push(`Update pertama baru ${responseDays} hari kerja setelah tugas dibuat`)
  }
  if (updatesInWindow.length && trackedDays.length >= THRESHOLDS.minTrackedDays && gapRatio >= THRESHOLDS.gapRatio) {
    unresponsive.push(`${gapDays} dari ${trackedDays.length} hari kerja tanpa update`)
  }
  if (onTrackOverdue >= THRESHOLDS.onTrackOverdue) {
    unresponsive.push(`${onTrackOverdue}× lapor "Berjalan" padahal sudah lewat deadline`)
  }

  const external = []
  if (blockers.length) {
    const byStatus = {}
    blockers.forEach(b => { byStatus[b.status] = (byStatus[b.status] || 0) + 1 })
    external.push('Melaporkan kendala: ' + Object.entries(byStatus).map(([s, n]) => `${STATUS_LABEL[s]} ${n} hari`).join(', '))
  }

  let flag
  if (unresponsive.length && external.length) flag = 'mixed'
  else if (unresponsive.length) flag = 'unresponsive'
  else if (external.length) flag = 'blocked'
  else if (overdueDays > 0) flag = 'overdue'
  else flag = 'smooth'

  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    projectName: item.projectName || null,
    status: isDone ? 'DONE' : item.status,
    isDone,
    assignedDate, startDate, dueDate, doneDate, doneApprox,
    responseDays, actualDays, plannedDays, overdueDays,
    trackedDays: trackedDays.length, gapDays, gapRatio: Math.round(gapRatio * 100),
    lateUpdates, onTrackOverdue,
    blockerCount: blockers.length,
    flag,
    reasons: [...unresponsive, ...external],
    timeline: updates,
  }
}

// ── Ringkasan per orang ────────────────────────────────────────────────────

function avg(arr) {
  return arr.length ? Math.round((arr.reduce((s, x) => s + x, 0) / arr.length) * 10) / 10 : null
}

function median(arr) {
  if (!arr.length) return null
  const s = [...arr].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10
}

/** Rasio aktual/rencana; tanpa deadline pakai lama aktual saja (dibandingkan terpisah). */
function speedRatio(a) {
  return a.plannedDays ? a.actualDays / a.plannedDays : null
}

export function summarize(analyzed) {
  const done = analyzed.filter(a => a.isDone)
  const doneWithDue = done.filter(a => a.dueDate)
  const onTime = doneWithDue.filter(a => a.doneDate <= a.dueDate).length

  const flags = { smooth: 0, overdue: 0, blocked: 0, unresponsive: 0, mixed: 0 }
  analyzed.forEach(a => { flags[a.flag]++ })

  const ranked = done.filter(a => a.plannedDays).sort((a, b) => speedRatio(a) - speedRatio(b))
  const pick = a => ({ id: a.id, title: a.title, projectName: a.projectName, actualDays: a.actualDays, plannedDays: a.plannedDays })

  const byProject = {}
  analyzed.forEach(a => {
    const key = a.projectName || (a.kind === 'personal' ? 'Tugas pribadi' : 'Tanpa project')
    if (!byProject[key]) byProject[key] = { name: key, total: 0, done: 0, overdue: 0, blocked: 0, unresponsive: 0, days: [] }
    const p = byProject[key]
    p.total++
    if (a.isDone) { p.done++; p.days.push(a.actualDays) }
    if (a.overdueDays > 0) p.overdue++
    if (a.flag === 'blocked' || a.flag === 'mixed') p.blocked++
    if (a.flag === 'unresponsive' || a.flag === 'mixed') p.unresponsive++
  })

  return {
    total: analyzed.length,
    done: done.length,
    open: analyzed.length - done.length,
    onTimeRate: doneWithDue.length ? Math.round((onTime / doneWithDue.length) * 100) : null,
    onTimeBase: doneWithDue.length,
    avgActualDays: avg(done.map(a => a.actualDays)),
    medianResponseDays: median(analyzed.filter(a => a.responseDays !== null).map(a => a.responseDays)),
    totalGapDays: analyzed.reduce((s, a) => s + a.gapDays, 0),
    totalLateUpdates: analyzed.reduce((s, a) => s + a.lateUpdates, 0),
    flags,
    fastest: ranked.filter(a => speedRatio(a) <= 1).slice(0, 3).map(pick),
    slowest: ranked.slice(-3).reverse().filter(a => speedRatio(a) > 1).map(pick),
    byProject: Object.values(byProject)
      .map(({ days, ...p }) => ({ ...p, avgDays: avg(days) }))
      .sort((a, b) => b.total - a.total),
  }
}

// Urutan tampilan: yang paling perlu perhatian di atas
const FLAG_ORDER = { mixed: 0, unresponsive: 1, blocked: 2, overdue: 3, smooth: 4 }
export function sortForReview(analyzed) {
  return [...analyzed].sort((a, b) =>
    FLAG_ORDER[a.flag] - FLAG_ORDER[b.flag] ||
    (b.overdueDays || 0) - (a.overdueDays || 0) ||
    b.actualDays - a.actualDays)
}
