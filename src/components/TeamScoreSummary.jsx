'use client'
import { useState } from 'react'
import clsx from 'clsx'
import { PROJECT_SCORE_EXTRA_BY_ROLE } from '@/lib/constants'
import { projectLabel } from '@/lib/projectLabel'
import LoadError from '@/components/LoadError'

const DIVISI_LABEL = { EVENT: 'Event', PH: 'PH', CREATIVE: 'Creative', FINANCE_HRGA: 'Finance & HRGA' }
const STATUS_LABEL = { DELAYED: 'Terlambat', HOLD: 'Hold', PROBLEM: 'Bermasalah' }
const EXTRA_CRITERIA = Object.values(PROJECT_SCORE_EXTRA_BY_ROLE).flat()

const fmt = v => (v == null ? '-' : v.toFixed(1))
const scoreText = v => (v == null ? 'text-gray-400' : v >= 4 ? 'text-emerald-700' : v >= 3 ? 'text-amber-700' : 'text-red-600')
const scoreBar = v => (v >= 4 ? 'bg-emerald-600' : v >= 3 ? 'bg-amber-500' : 'bg-red-500')

function Metric({ label, children }) {
  return (
    <span className="block sm:text-center">
      <span className="block text-xs text-gray-500 sm:sr-only">{label}</span>
      {children}
    </span>
  )
}

const COLUMNS = 'sm:grid sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_9rem_7rem_1rem] sm:items-center sm:gap-3'

function PersonRow({ user, summary, labels, open, onToggle }) {
  const criteria = Object.entries(summary.byCriteria || {}).filter(([, v]) => v != null)
  const delayed = summary.delayedNotes || []
  const hasDetail = criteria.length > 0 || summary.byProject?.length > 0 || summary.deduction > 0 || delayed.length > 0 || !!summary.rapor
  const final = summary.combinedOverall
  return (
    <li className="border-b border-gray-100 last:border-0">
      <button type="button" onClick={onToggle} disabled={!hasDetail} aria-expanded={hasDetail ? open : undefined}
        className={clsx('w-full text-left py-3 px-2 rounded-lg transition-colors enabled:hover:bg-brand-50', COLUMNS)}>
        <span className="flex items-center gap-3 min-w-0">
          <span aria-hidden="true" className="w-9 h-9 shrink-0 rounded-full bg-brand-100 text-brand-800 text-sm font-semibold flex items-center justify-center">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink-800 truncate">{user.name}</span>
            <span className="block text-xs text-gray-500 truncate">{user.jobTitle || user.role}</span>
            {summary.rapor && <span className="mt-0.5 inline-block rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-700">Rapor Merah</span>}
          </span>
        </span>
        <span className="mt-2 grid grid-cols-4 gap-2 sm:contents">
          <Metric label="Project"><span className="text-sm text-gray-700 tabular-nums">{fmt(summary.overall)}</span></Metric>
          <Metric label="Performa"><span className="text-sm text-gray-700 tabular-nums">{fmt(summary.kpiOverall)}</span></Metric>
          <Metric label="Penalti">
            {summary.deduction > 0 ? (
              <>
                <span className="block text-sm font-semibold text-red-600 tabular-nums">-{summary.deduction}</span>
                <span className="block text-xs text-gray-500">{summary.lateDays} hari telat</span>
              </>
            ) : <span className="text-sm text-gray-400">-</span>}
          </Metric>
          <Metric label="Gabungan">
            <span className={clsx('block text-lg font-bold tabular-nums', scoreText(final))}>{fmt(final)}</span>
            {final != null && (
              <span aria-hidden="true" className="block h-1 w-full max-w-[5rem] sm:mx-auto rounded-full bg-gray-100 overflow-hidden">
                <span className={clsx('block h-full rounded-full', scoreBar(final))} style={{ width: `${(final / 5) * 100}%` }} />
              </span>
            )}
          </Metric>
        </span>
        <span aria-hidden="true" className={clsx('hidden sm:block text-gray-400 text-xs', !hasDetail && 'invisible')}>{open ? '▲' : '▼'}</span>
      </button>

      {open && hasDetail && (
        <div className="mx-2 mb-3 rounded-xl bg-surface p-3 space-y-3 text-xs">
          {summary.rapor && (
            <div>
              <p className="font-semibold text-red-700 mb-1">Rapor Merah</p>
              <ul className="space-y-1">
                {summary.rapor.map(reason => <li key={reason} className="text-gray-700">{reason}</li>)}
              </ul>
            </div>
          )}
          {summary.deduction > 0 && summary.combinedRaw != null && (
            <p className="text-gray-700">
              Nilai sebelum penalti <span className="font-semibold">{fmt(summary.combinedRaw)}</span>, dikurangi {summary.deduction}
              {' '}({summary.lateDays} hari telat, 0.1 per hari, maksimal 1 per bulan).
            </p>
          )}
          {criteria.length > 0 && (
            <div>
              <p className="font-semibold text-ink-800 mb-1">Rata-rata per kriteria project</p>
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1">
                {criteria.map(([key, v]) => (
                  <div key={key} className="flex justify-between gap-3">
                    <dt className="text-gray-600">{labels[key] || key}</dt>
                    <dd className="font-semibold text-ink-800 tabular-nums">{fmt(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {summary.byProject?.length > 0 && (
            <div>
              <p className="font-semibold text-ink-800 mb-1">Per project</p>
              <ul className="space-y-1">
                {summary.byProject.map(bp => (
                  <li key={bp.project.id} className="flex justify-between gap-3">
                    <span className="text-gray-600">{projectLabel(bp.project)}</span>
                    <span className="font-semibold text-brand-700 tabular-nums">{fmt(bp.overall)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {delayed.length > 0 && (
            <div>
              <p className="font-semibold text-ink-800 mb-1">Catatan kendala</p>
              <ul className="space-y-1">
                {delayed.map((n, i) => (
                  <li key={i} className="text-gray-600">
                    {new Date(n.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })} · {STATUS_LABEL[n.status] || n.status}
                    {n.note && <> · {n.note}</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export default function TeamScoreSummary({ team, criteria, period, onPeriodChange, loading, error, onRetry }) {
  const [open, setOpen] = useState(true)
  const [divisi, setDivisi] = useState('')
  const [expanded, setExpanded] = useState(null)

  const labels = Object.fromEntries([...EXTRA_CRITERIA, ...criteria].map(c => [c.key, c.label]))
  // Daftar divisi hanya berisi yang memang dikirim server untuk user ini
  const divisions = Object.keys(DIVISI_LABEL).filter(d => team.some(t => t.user.divisi === d))
  const shown = divisi ? team.filter(t => t.user.divisi === divisi) : team
  const scored = shown.filter(t => t.summary.combinedOverall != null).length
  const groups = [...divisions, null]
    .map(d => ({ key: d || 'lain', label: DIVISI_LABEL[d] || 'Tanpa divisi', rows: shown.filter(t => d ? t.user.divisi === d : !DIVISI_LABEL[t.user.divisi]) }))
    .filter(g => g.rows.length)
  const redCount = shown.filter(t => t.summary.rapor).length
  const monthLabel = new Date(`${period}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  return (
    <div className="card overflow-hidden">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors">
        <span>
          <span className="block text-sm font-semibold text-ink-800">Ringkasan Penilaian Tim</span>
          <span className="block text-xs text-gray-500">
            {monthLabel}
            {divisions.length === 1 && ` · Divisi ${DIVISI_LABEL[divisions[0]]}`}
            {!loading && redCount > 0 && <span className="font-semibold text-red-700"> · {redCount} orang Rapor Merah</span>}
          </span>
        </span>
        <svg className={clsx('w-4 h-4 text-gray-400 transition-transform', open && 'rotate-180')} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="px-4 pb-4 border-t border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
            {divisions.length > 1 ? (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter divisi">
                {['', ...divisions].map(d => (
                  <button key={d || 'all'} type="button" onClick={() => setDivisi(d)} aria-pressed={divisi === d}
                    className={clsx('px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                      divisi === d ? 'bg-brand text-white border-brand' : 'border-gray-200 text-gray-600 hover:bg-gray-50')}>
                    {d ? DIVISI_LABEL[d] : 'Semua'}
                  </button>
                ))}
              </div>
            ) : <span />}
            <input type="month" aria-label="Bulan penilaian" className="input w-auto" value={period}
              onChange={e => { if (e.target.value) { onPeriodChange(e.target.value); setExpanded(null) } }} />
          </div>

          {error ? (
            <LoadError what="ringkasan penilaian" onRetry={onRetry} />
          ) : loading ? (
            <p className="text-sm text-gray-500 text-center py-8">Memuat...</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-8">Tidak ada anggota tim untuk ditampilkan.</p>
          ) : (
            <>
              <p className="text-xs text-gray-500 mb-2">
                {scored} dari {shown.length} orang sudah punya nilai bulan ini. Gabungan adalah rata-rata semua nilai project dan performa dari atasan, dikurangi penalti. Penilaian diri tidak ikut.
              </p>
              <div aria-hidden="true" className={clsx('hidden px-2 pb-2 border-b border-gray-200 text-xs text-gray-500', COLUMNS)}>
                <span>Nama</span>
                <span className="text-center">Project</span>
                <span className="text-center">Performa</span>
                <span className="text-center">Penalti</span>
                <span className="text-center">Gabungan</span>
                <span />
              </div>
              {groups.map(g => (
                <section key={g.key}>
                  {groups.length > 1 && <h3 className="px-2 pt-3 pb-1 text-xs font-semibold text-brand-700">{g.label}</h3>}
                  <ul>
                    {g.rows.map(({ user, summary }) => (
                      <PersonRow key={user.id} user={user} summary={summary} labels={labels}
                        open={expanded === user.id} onToggle={() => setExpanded(expanded === user.id ? null : user.id)} />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
