'use client'
import { STATUS_LABEL } from '@/lib/constants'
import { KPI_PROJECT_PHASES, INVOLVEMENT_ROLES, involvementRole } from '@/lib/kpiProjects'
import { projectLabel } from '@/lib/projectLabel'

const PHASE_COLOR = {
  PITCHING: 'bg-blue-100 text-blue-800',
  PREPARATION: 'bg-orange-100 text-orange-800',
  EVENT_DAY: 'bg-purple-100 text-purple-800',
  LOST: 'bg-red-100 text-red-800',
}

const ROLE_COLOR = {
  MAIN: 'bg-brand-600 text-white border-brand-600',
  SUPPORT: 'bg-white text-ink-800 border-brand-300',
  MEMBER: 'bg-white text-gray-600 border-gray-300',
  NO_PIC: 'bg-amber-50 text-amber-800 border-amber-300',
}
const ROLE_LABEL = Object.fromEntries(INVOLVEMENT_ROLES.map(r => [r.key, r.label]))
const ROLE_ORDER = INVOLVEMENT_ROLES.map(r => r.key)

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
    p.picId && p.picId !== userId && p.picName && `PIC: ${p.picName}`,
    p.status !== SAME_AS_PHASE[p.phase] && `Status ${STATUS_LABEL[p.status] || p.status}`,
    p.lostDate && `${p.status === 'CANCELED' ? 'Batal' : 'Lost'} ${fmtDay(p.lostDate)}`,
    p.eventStart && `Event ${fmtRange(p.eventStart, p.eventEnd)}`,
  ].filter(Boolean).join(' · ')
}

/** Project yang melibatkan satu orang pada satu periode, dipisah per fase. `source` dari useKpiProjects. */
export default function KpiProjectInvolvement({ user, source, className = '' }) {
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

  // Di tiap fase, project yang dipegang sebagai Main PIC tampil paling atas.
  const mine = data.projects
    .filter(p => p.picId === user.id || p.memberIds.includes(user.id))
    .map(p => ({ ...p, role: involvementRole(p, user) }))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
  const summary = INVOLVEMENT_ROLES
    .map(r => ({ ...r, count: mine.filter(p => p.role === r.key).length }))
    .filter(r => r.count > 0)
    .map(r => `${r.label} ${r.count}`)
    .join(' · ')
  const groups = KPI_PROJECT_PHASES.map(ph => ({ ...ph, list: mine.filter(p => p.phase === ph.key) }))
  const ended = data.cutoff === data.end

  return (
    <details open className={box}>
      <summary className="cursor-pointer font-semibold text-ink-800">
        Project terlibat di periode {fmtRange(data.start, data.end)} ({mine.length})
      </summary>
      {summary && <p className="mt-1 text-xs font-semibold text-ink-800">{summary}</p>}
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
                    const detail = detailOf(p, user.id)
                    return (
                      <li key={p.id}>
                        {projectLabel(p)}
                        <span className={`ml-2 inline-block rounded-md border px-1.5 text-xs font-semibold ${ROLE_COLOR[p.role]}`}>
                          {ROLE_LABEL[p.role]}
                        </span>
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
