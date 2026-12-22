// Gaya fase dan format tanggal yang dipakai tampilan laptop dan HP pada "Timeline Project".
import { STATUS_LABEL } from '@/lib/constants'
import { TIMELINE_PHASES, addDays } from '@/lib/workloadTimeline'

// Kelas Tailwind ditulis lengkap supaya ikut ter-build.
// Pitching & Preparation: warna lembut + garis tebal di kiri. Project Day: solid, supaya paling menonjol.
export const PHASE_STYLE = {
  PITCHING:    { bar: 'bg-blue-100 text-blue-900 border-l-4 border-blue-500', chip: 'bg-blue-100 text-blue-800', swatch: 'bg-blue-100 border-l-4 border-blue-500' },
  PREPARATION: { bar: 'bg-amber-100 text-amber-900 border-l-4 border-amber-500', chip: 'bg-amber-100 text-amber-900', swatch: 'bg-amber-100 border-l-4 border-amber-500' },
  EVENT_DAY:   { bar: 'bg-violet-600 text-white border-l-4 border-violet-900', chip: 'bg-violet-100 text-violet-800', swatch: 'bg-violet-600 border-l-4 border-violet-900' },
  OTHER:       { bar: 'bg-gray-100 text-gray-600 border-l-4 border-gray-300', chip: 'bg-gray-100 text-gray-600', swatch: 'bg-gray-100 border-l-4 border-gray-300' },
}
export const phaseLabel = (p) => (p.phase === 'OTHER' ? STATUS_LABEL[p.status] || p.status : TIMELINE_PHASES.find(x => x.key === p.phase)?.label)

export const fmtShort = (d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
export const fmtFull = (d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

// `end` eksklusif, jadi hari terakhir = end - 1. Jadwal satu hari cukup ditulis satu tanggal.
export const fmtRange = ({ start, end }) => {
  const last = addDays(end, -1)
  return last > start ? `${fmtShort(start)} – ${fmtShort(last)}` : fmtShort(start)
}
export const fmtRanges = (ranges) => ranges.map(fmtRange).join(', ')
