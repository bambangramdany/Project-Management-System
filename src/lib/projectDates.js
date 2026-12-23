// "Tanggal Pelaksanaan" (multi-jadwal) adalah sumber tanggal project. startDate/endDate di project
// disalin darinya, karena sebagian fitur (Event Day, pengingat, antrean invoice) hanya membaca keduanya.

/** Tanggal paling awal dan paling akhir dari semua jadwal; null bila tidak ada jadwal. */
export function mainDatesFrom(dates) {
  if (!dates?.length) return null
  const starts = dates.map(d => new Date(d.startDate).getTime())
  const ends = dates.map(d => new Date(d.endDate || d.startDate).getTime())
  return { startDate: new Date(Math.min(...starts)), endDate: new Date(Math.max(...starts, ...ends)) }
}

/** Salin rentang jadwal ke project. Bila semua jadwal dihapus, tanggal terakhir dibiarkan. */
export async function syncProjectDates(db, projectId) {
  const dates = await db.projectDate.findMany({ where: { projectId }, select: { startDate: true, endDate: true } })
  const data = mainDatesFrom(dates)
  return data ? db.project.update({ where: { id: projectId }, data }) : null
}

/** Data lama: isi project yang punya jadwal tetapi tanggal utamanya masih kosong. */
export async function fillEmptyProjectDates(db) {
  const projects = await db.project.findMany({
    where: { startDate: null, endDate: null, projectDates: { some: {} } },
    select: { id: true, projectDates: { select: { startDate: true, endDate: true } } },
  })
  for (const p of projects) {
    await db.project.update({ where: { id: p.id }, data: mainDatesFrom(p.projectDates) })
  }
  return projects.length
}

/**
 * Apakah project dinilai di bulan 'YYYY-MM' (WIB): bulan tanggal selesainya. Event 29 Nov - 2 Des
 * masuk Desember; multi-jadwal mengikuti jadwal yang paling akhir. Project tanpa tanggal selalu false.
 */
export function endsInMonth(project, month) {
  const spans = project.projectDates?.length ? project.projectDates : [project]
  const ends = spans.map(s => s.endDate || s.startDate).filter(Boolean).map(d => new Date(d).getTime())
  if (!ends.length) return false
  return new Date(Math.max(...ends) + 7 * 3600000).toISOString().slice(0, 7) === month
}

/** Periode kegiatan (WIB), mis. "29 Nov – 2 Des 2026". Multi-jadwal: dari paling awal sampai paling akhir. */
export function periodLabel(project) {
  const spans = project.projectDates?.length ? project.projectDates : [project]
  const times = spans.flatMap(s => [s.startDate, s.endDate]).filter(Boolean).map(d => new Date(d).getTime())
  if (!times.length) return ''
  const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })
  const range = fmt.formatRange(Math.min(...times), Math.max(...times))
  return spans.length > 1 ? `${range} (${spans.length} jadwal)` : range
}
