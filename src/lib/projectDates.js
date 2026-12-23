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
 * Apakah project punya jadwal di bulan 'YYYY-MM' (WIB). Jadwal multi-tanggal dicek satu per satu,
 * supaya bulan jeda di antara dua jadwal tidak ikut. Project tanpa tanggal selalu false.
 */
export function isInMonth(project, month) {
  const monthOf = d => new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 7)
  const spans = project.projectDates?.length ? project.projectDates : [project]
  return spans.some(s => {
    const from = s.startDate || s.endDate
    if (!from) return false
    const start = monthOf(from)
    const end = monthOf(s.endDate || from)
    return start <= month && month <= (end < start ? start : end)
  })
}
