// Logika murni untuk tab "Timeline Project" di halaman Workload (tanpa React, mudah diuji).
//
// Progress yang ditampilkan hanya 3 fase: Pitching, Preparation, Project Day.
// Status lain (Hold, Post Production, Reporting, Invoicing) hanya muncul bila diminta;
// Done / Failed / Canceled tidak pernah ditampilkan.

export const DAY_MS = 86400000

export const TIMELINE_PHASES = [
  { key: 'PITCHING', label: 'Pitching' },
  { key: 'PREPARATION', label: 'Preparation' },
  { key: 'EVENT_DAY', label: 'Project Day' },
]

// Waiting Result masih bagian dari fase pitching.
const PHASE_BY_STATUS = {
  PITCHING: 'PITCHING',
  WAITING_PITCH_RESULT: 'PITCHING',
  PREPARATION: 'PREPARATION',
  EVENT_DAY: 'EVENT_DAY',
}

// Status aktif di luar 3 fase utama. Hanya tampil di Timeline bila "fase lain" dinyalakan.
const OTHER_ACTIVE_STATUSES = ['HOLD', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']

export const phaseOf = (status) => PHASE_BY_STATUS[status] || null

export const dayStart = (d) => {
  const x = new Date(d)
  return new Date(x.getFullYear(), x.getMonth(), x.getDate())
}

export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Senin pada minggu tanggal tersebut. */
export const weekStart = (d) => {
  const x = dayStart(d)
  return addDays(x, -((x.getDay() + 6) % 7))
}

/**
 * Jendela waktu berbasis minggu. Mulai satu minggu sebelum minggu ini supaya
 * "hari ini" ada di dekat sisi kiri dan yang tampil dominan adalah masa depan.
 * `end` eksklusif.
 */
export function makeWindow(today, weeks, offsetWeeks = 0) {
  const start = addDays(weekStart(today), -7 + offsetWeeks * 7)
  return { start, end: addDays(start, weeks * 7), weeks }
}

/** Rentang project sebagai hari penuh [start, end). Project tanpa tanggal -> null. */
export function spanOf(p) {
  const first = p.startDate || p.endDate
  if (!first) return null
  const start = dayStart(first)
  let end = addDays(dayStart(p.endDate || first), 1)
  if (end <= start) end = addDays(start, 1)
  return { start, end }
}

/**
 * Semua rentang pelaksanaan project. Sama seperti Kalender: bila "Tanggal Pelaksanaan" (multi-jadwal)
 * diisi, jadwal itu menggantikan Tanggal Mulai–Selesai.
 */
export function spansOf(p) {
  const dates = p.projectDates?.length ? p.projectDates : [p]
  return dates.flatMap(d => {
    const span = spanOf(d)
    return span ? [{ ...span, key: `${p.id}:${d.id}` }] : []
  })
}

/** Satu entri per project; semua rentangnya dikumpulkan di `ranges`, urut dari yang paling awal. */
export function groupByProject(items) {
  const byId = new Map()
  for (const item of [...items].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const found = byId.get(item.id)
    if (found) found.ranges.push(item)
    else byId.set(item.id, { ...item, ranges: [item] })
  }
  return [...byId.values()]
}

/**
 * Project milik satu orang yang relevan untuk ditampilkan di jendela `win`.
 * Satu item per rentang pelaksanaan (project multi-jadwal bisa punya beberapa item), masing-masing diberi
 * `key` unik, `phase` ('PITCHING' | 'PREPARATION' | 'EVENT_DAY' | 'OTHER'), `start`, `end`.
 */
export function visibleProjects(w, win, { includeOther = false } = {}) {
  const out = []
  for (const p of w.projects || []) {
    const phase = phaseOf(p.status)
    if (phase) {
      // Mis. Waiting Result untuk anggota non-PIC: tidak ikut mengerjakan, jangan ditampilkan.
      if (!p.involved) continue
    } else if (!(includeOther && OTHER_ACTIVE_STATUSES.includes(p.status))) {
      continue
    }
    for (const span of spansOf(p)) {
      if (span.start >= win.end || span.end <= win.start) continue
      out.push({ ...p, phase: phase || 'OTHER', ...span })
    }
  }
  return out
}

/** Jumlah project berjalan per minggu (hanya 3 fase utama), dan apakah ada Project Day di minggu itu. */
export function weeklyLoad(projects, win) {
  const main = projects.filter(p => p.phase !== 'OTHER')
  return Array.from({ length: win.weeks }, (_, i) => {
    const from = addDays(win.start, i * 7)
    const to = addDays(from, 7)
    const list = groupByProject(main.filter(p => p.start < to && p.end > from))
    return { from, to, list, count: list.length, hasProjectDay: list.some(p => p.phase === 'EVENT_DAY') }
  })
}

/** Posisi bar dalam persen dari lebar jendela, terpotong di tepi jendela. */
export function barGeometry(p, win) {
  const total = win.end - win.start
  const s = Math.max(p.start, win.start)
  const e = Math.min(p.end, win.end)
  return {
    left: ((s - win.start) / total) * 100,
    width: ((e - s) / total) * 100,
    clippedL: p.start < win.start,
    clippedR: p.end > win.end,
  }
}

/**
 * Susun project ke lane: project yang waktunya tidak bertabrakan berbagi satu baris.
 * Bar yang sempit memakai label di sampingnya (di kanan; di kiri bila tidak muat sebelum tepi kanan),
 * jadi ruang label ikut dihitung supaya tidak menimpa bar lain di lane yang sama.
 */
export function packLanes(projects, win, { narrowPct = 10, labelPct = 12 } = {}) {
  const sorted = [...projects].sort((a, b) => a.start - b.start || a.end - b.end)
  const lanes = [] // per lane: daftar rentang terpakai [from, to] dalam persen
  const items = sorted.map(p => {
    const g = barGeometry(p, win)
    const narrow = g.width < narrowPct
    const labelLeft = narrow && g.left + g.width + labelPct > 100
    let from = g.left
    let to = g.left + g.width
    if (narrow && labelLeft) from = g.left - labelPct
    else if (narrow) to = g.left + Math.max(g.width, labelPct)
    let lane = lanes.findIndex(used => used.every(([a, b]) => to <= a + 0.01 || from >= b - 0.01))
    if (lane === -1) { lane = lanes.length; lanes.push([]) }
    lanes[lane].push([from, to])
    return { project: p, lane, narrow, labelLeft, ...g }
  })
  return { items, laneCount: lanes.length || 1 }
}
