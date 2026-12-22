// Gaya fase dan format tanggal untuk tab "Timeline Project".
import { STATUS_LABEL } from '@/lib/constants'
import { TIMELINE_PHASES, addDays } from '@/lib/workloadTimeline'

// Makin gelap, makin pasti: Pitching diarsir, Preparation biru muda, Project Day biru tua.
// Kelas Tailwind ditulis lengkap supaya ikut ter-build.
export const PHASE_BAR = {
  PITCHING: 'border-[1.5px] border-brand-400 bg-[repeating-linear-gradient(135deg,#fff_0_3px,#C2D5E0_3px_5px)]',
  PREPARATION: 'bg-brand-300',
  EVENT_DAY: 'bg-brand-600',
  OTHER: 'bg-gray-300',
}
export const phaseLabel = (p) => (p.phase === 'OTHER' ? (STATUS_LABEL[p.status] || p.status).split('/')[0] : TIMELINE_PHASES.find(x => x.key === p.phase)?.label)

export const fmtShort = (d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
export const fmtFull = (d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

// `end` eksklusif, jadi hari terakhir = end - 1. "7 Jan", "21–23 Des", "30 Des – 1 Jan".
export const fmtRange = ({ start, end }) => {
  const last = addDays(end, -1)
  if (last <= start) return fmtShort(start)
  const sameMonth = last.getMonth() === start.getMonth() && last.getFullYear() === start.getFullYear()
  return sameMonth ? `${start.getDate()}–${fmtShort(last)}` : `${fmtShort(start)} – ${fmtShort(last)}`
}
export const fmtRanges = (ranges) => ranges.map(fmtRange).join(', ')
