'use client'
import { STATUS_LABEL } from '@/lib/constants'
import { KPI_PROJECT_PHASES } from '@/lib/kpiProjects'
import { projectLabel } from '@/lib/projectLabel'

const PHASE_COLOR = {
  PITCHING: 'bg-blue-100 text-blue-800',
  PREPARATION: 'bg-orange-100 text-orange-800',
  EVENT_DAY: 'bg-purple-100 text-purple-800',
  LOST: 'bg-red-100 text-red-800',
}

// Status yang namanya sudah sama dengan judul kelompok tidak ditulis ulang.
const SAME_AS_PHASE = { PITCHING: 'PITCHING', PREPARATION: 'PREPARATION', EVENT_DAY: 'EVENT_DAY', LOST: 'FAILED' }

const fmtDay = (ymd, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { ...opts, timeZone: 'UTC' })

function fmtRange(a, b) {
  if (!b || a === b) return fmtDay(a)
  return `${fmtDay(a, a.slice(0, 4) === b.slice(0, 4) ? { day: 'numeric', month: 'short' } : undefined)} - ${fmtDay(b)}`
}

function fmtAsOf(iso) {
  const tz = { timeZone: 'Asia/Jakarta' }
  const d = new Date(iso)
  const date = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', ...tz })
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, ...tz })
  return `${date}, ${time} WIB`
}

function detailOf(p, userId) {
  return [
    p.picId === userId && 'PIC',
    p.status !== SAME_AS_PHASE[p.phase] && `Status ${STATUS_LABEL[p.status] || p.status}`,
    p.lostDate && `${p.status === 'CANCELED' ? 'Batal' : 'Lost'} ${fmtDay(p.lostDate)}`,
    p.eventStart && `Event ${fmtRange(p.eventStart, p.eventEnd)}`,
  ].filter(Boolean).join(' · ')
}

/** Project yang melibatkan satu orang pada satu periode, dipisah per fase. `source` dari useKpiProjects. */
export default function KpiProjectInvolvement({ userId, source, className = '' }) {
  const { state, data, retry } = source
  const box = `rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm ${className}`

  if (state === 'loading') return <p className={`${box} text-gray-600`}>Memuat project di periode ini...</p>
  if (state === 'error') {
    return (
      <div className={`${box} flex flex-wrap items-center gap-x-3`}>
        <p className="text-red-700">Project di periode ini belum bisa dimuat.</p>
        <button type="button" onClick={retry} className="min-h-[44px] font-semibold text-brand underline underline-offset-4">Coba lagi</button>
      </div>
    )
  }

  const mine = data.projects.filter(p => p.picId === userId || p.memberIds.includes(userId))
  const groups = KPI_PROJECT_PHASES.map(ph => ({ ...ph, list: mine.filter(p => p.phase === ph.key) }))
  const ended = data.cutoff === data.end

  return (
    <details open className={box}>
      <summary className="cursor-pointer font-semibold text-ink-800">
        Project terlibat di periode {fmtRange(data.start, data.end)} ({mine.length})
      </summary>
      <p className="mt-1 text-xs text-gray-600">
        Data ditarik {fmtAsOf(data.asOf)}.
        {data.started && ` Fase project dihitung per ${fmtDay(data.cutoff)}${ended ? ' (akhir periode)' : ''}.`}
      </p>
      {!data.started ? (
        <p className="mt-3 text-gray-600">Periode ini belum berjalan.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {groups.map(g => (
            <div key={g.key}>
              <h3 className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${PHASE_COLOR[g.key]}`}>
                {g.label} ({g.list.length})
              </h3>
              {g.list.length > 0 ? (
                <ul className="mt-1.5 list-outside list-disc space-y-1.5 pl-5 text-ink-800">
                  {g.list.map(p => {
                    const detail = detailOf(p, userId)
                    return (
                      <li key={p.id}>
                        {projectLabel(p)}
                        {detail && <span className="block text-xs text-gray-600">{detail}</span>}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-gray-600">Tidak ada</p>
              )}
            </div>
          ))}
        </div>
      )}
    </details>
  )
}
