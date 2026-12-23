'use client'

import { useState, useEffect } from 'react'
import { LockClosedIcon } from '@heroicons/react/24/outline'

const VIEW_TYPES = [['monthly', 'Per Bulan'], ['quarterly', 'Per 3 Bulan'], ['yearly', 'Per Tahun']]

const COMPONENTS = [
  ['kpi', 'KPI'],
  ['attendance', 'Absensi'],
  ['sharing', 'Sharing Session'],
  ['attitude', 'Attitude / Kedisiplinan'],
  ['skill', 'Skill Development'],
]

const pad = n => String(n).padStart(2, '0')

const monthLabel = period => {
  const [y, m] = period.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
}

// Nilai opsi selalu "YYYY-MM": kuartal dan tahun diwakili bulan pertamanya.
function buildPeriodOptions(today) {
  const y = today.getFullYear(), m = today.getMonth()
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(y, m - i, 1)
    const val = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    return { val, label: monthLabel(val) }
  })
  const quarterly = Array.from({ length: 4 }, (_, i) => {
    const d = new Date(y, m - (m % 3) - i * 3, 1)
    return {
      val: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`,
      label: `Kuartal ${d.getMonth() / 3 + 1} ${d.getFullYear()}`,
    }
  })
  const yearly = [y, y - 1].map(year => ({ val: `${year}-01`, label: `Tahun ${year}` }))
  return { monthly, quarterly, yearly }
}

const scoreLabel = s => s >= 4.5 ? 'Istimewa' : s >= 3.5 ? 'Sangat Baik' : s >= 2.5 ? 'Baik' : s >= 1.5 ? 'Cukup' : 'Kurang'
const pillColor = s => s >= 4 ? 'bg-green-100 text-green-800' : s >= 3 ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'
const barColor = s => s >= 4 ? 'bg-green-700' : s >= 3 ? 'bg-amber-700' : 'bg-red-700'

export default function AkumulasiTab({ userId, isOwner, canHrdEvaluate, onSelfAssess }) {
  const [options] = useState(() => buildPeriodOptions(new Date()))
  const [viewType, setViewType] = useState('monthly')
  const [periods, setPeriods] = useState(() => ({
    monthly: options.monthly[0].val,
    quarterly: options.quarterly[0].val,
    yearly: options.yearly[0].val,
  }))
  const period = periods[viewType]
  const [viewUserId, setViewUserId] = useState(userId)
  const [team, setTeam] = useState([])
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isOwner || canHrdEvaluate) {
      fetch('/api/team').then(r => r.json()).then(data => {
        if (Array.isArray(data)) {
          setTeam(data.filter(u => u.role !== 'OWNER' && u.id !== userId).sort((a, b) => a.name.localeCompare(b.name)))
        }
      })
    }
  }, [isOwner, canHrdEvaluate, userId])

  useEffect(() => {
    let stale = false
    setLoading(true)
    fetch(`/api/hrd/accumulation?userId=${viewUserId}&period=${period}&type=${viewType}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (!stale) { setResult(data); setLoading(false) } })
      .catch(() => { if (!stale) { setResult(null); setLoading(false) } })
    return () => { stale = true }
  }, [viewUserId, period, viewType])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex gap-1 bg-gray-200/70 rounded-xl p-1">
          {VIEW_TYPES.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setViewType(v)} aria-pressed={viewType === v}
              className={`min-h-[40px] px-3.5 rounded-lg text-sm font-semibold transition-colors ${viewType === v ? 'bg-brand text-white' : 'text-gray-700 hover:bg-white'}`}>
              {label}
            </button>
          ))}
        </div>
        <select aria-label="Periode" className="select w-auto min-h-[48px] font-semibold"
          value={period} onChange={e => setPeriods(p => ({ ...p, [viewType]: e.target.value }))}>
          {options[viewType].map(o => <option key={o.val} value={o.val}>{o.label}</option>)}
        </select>
        {team.length > 0 && (
          <select aria-label="Anggota tim" className="select w-auto min-h-[48px] font-semibold"
            value={viewUserId} onChange={e => setViewUserId(e.target.value)}>
            <option value={userId}>Saya</option>
            {team.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </div>

      {loading && <div className="text-center py-8 text-gray-500 text-sm">Menghitung...</div>}

      {!loading && !result && (
        <div className="card p-6 text-center text-gray-500 text-sm">Belum ada data penilaian untuk periode ini</div>
      )}

      {!loading && result && (
        <>
          <section className="card overflow-hidden flex flex-wrap">
            <ScoreSummary result={result} onSelfAssess={onSelfAssess} />
            <ul className="flex-[999_1_20rem] min-w-0 px-5 sm:px-7 py-2 divide-y divide-gray-100">
              {COMPONENTS.map(([key, label]) => (
                <ComponentRow key={key} label={label}
                  score={result.components?.[key]} weight={result.weights?.[key]}
                  locked={key === 'kpi' && result.kpiLocked} />
              ))}
            </ul>
          </section>

          {result.notes?.length > 0 && (
            <div className="card p-4 space-y-2">
              <p className="text-xs font-semibold text-gray-600">Catatan HRD</p>
              {result.notes.map((n, i) => (
                <p key={i} className="text-xs text-gray-600">{n}</p>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ScoreSummary({ result, onSelfAssess }) {
  const { finalScore, kpiLocked, selfProgress, components, periodLabel } = result
  const filled = COMPONENTS.filter(([key]) => components?.[key] != null).length
  const pending = selfProgress?.[0]

  return (
    <div className="flex-[1_1_18rem] bg-brand-50 p-6 sm:p-8 flex flex-col items-start gap-3">
      <p className="text-sm font-semibold text-gray-600">Nilai akhir tertimbang · {periodLabel}</p>

      {kpiLocked ? (
        <>
          <span className="w-14 h-14 rounded-2xl bg-white text-brand flex items-center justify-center">
            <LockClosedIcon className="w-7 h-7" aria-hidden="true" />
          </span>
          <h2 className="text-2xl font-extrabold text-ink">Belum terbuka</h2>
          <p className="text-sm leading-relaxed text-gray-600">Lengkapi Penilaian Diri periode ini untuk melihat KPI dan nilai akhir.</p>
          {pending && (
            <>
              <p className="text-[13px] font-bold text-ink">
                Penilaian Diri {monthLabel(pending.period)}: {pending.filled} dari {pending.total} kriteria terisi
                {selfProgress.length > 1 && ` (+${selfProgress.length - 1} bulan lain)`}
              </p>
              <div className="w-56 h-2 rounded-full bg-brand-200 overflow-hidden">
                <div className="h-full bg-brand" style={{ width: `${(pending.filled / pending.total) * 100}%` }} />
              </div>
              <button type="button" className="btn-primary min-h-[48px]" onClick={() => onSelfAssess(pending.period)}>
                Isi Penilaian Diri
              </button>
            </>
          )}
        </>
      ) : finalScore == null ? (
        <>
          <h2 className="text-2xl font-extrabold text-ink">Menunggu nilai KPI</h2>
          <p className="text-sm leading-relaxed text-gray-600">Nilai akhir dihitung setelah atasan mengisi KPI periode ini. Komponen lain yang sudah masuk tetap bisa dilihat.</p>
          <p className="text-[13px] font-bold text-ink">{filled} dari {COMPONENTS.length} komponen terisi</p>
        </>
      ) : (
        <>
          <p className="text-7xl leading-none font-extrabold text-ink">
            {finalScore.toFixed(2)}<span className="text-xl font-semibold text-gray-500"> / 5</span>
          </p>
          <span className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${pillColor(finalScore)}`}>{scoreLabel(finalScore)}</span>
          <p className="text-sm text-gray-600">{filled} dari {COMPONENTS.length} komponen terisi</p>
        </>
      )}
    </div>
  )
}

function ComponentRow({ label, score, weight, locked }) {
  return (
    <li className="py-4 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[15px] font-bold text-ink">{label}</p>
          {weight != null && <p className="text-xs text-gray-500">Bobot {weight}%</p>}
        </div>
        {locked ? (
          <span className="flex items-center gap-1.5 rounded-full bg-brand-100 text-brand-700 px-3 py-1.5 text-xs font-bold">
            <LockClosedIcon className="w-3.5 h-3.5" aria-hidden="true" /> Terkunci
          </span>
        ) : score == null ? (
          <span className="rounded-full border border-dashed border-gray-400 text-gray-500 px-3 py-1 text-xs font-semibold">Belum dinilai</span>
        ) : (
          <span className="text-lg font-extrabold text-ink">{score.toFixed(2)}</span>
        )}
      </div>
      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
        {score != null && <div className={`h-full rounded-full ${barColor(score)}`} style={{ width: `${(score / 5) * 100}%` }} />}
      </div>
    </li>
  )
}
