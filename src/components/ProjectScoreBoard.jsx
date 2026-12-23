'use client'
import { useEffect, useRef, useState } from 'react'
import PeriodSummary, { SummaryProgress } from '@/components/PeriodSummary'
import ProjectBonusTab from '@/components/ProjectBonusTab'
import LoadError from '@/components/LoadError'
import { canScoreProjectMember } from '@/lib/rbac'
import { projectLabel } from '@/lib/projectLabel'
import { periodLabel } from '@/lib/projectDates'
import { kpiDeadline, kpiDeadlineText, projectScorePeriod } from '@/lib/constants'

// Jumlah orang di project, yang boleh dinilai user ini, dan yang sudah ia nilai
function teamProgress(user, p) {
  const people = new Map([p.pic, ...(p.members || []).map(m => m.user)].filter(Boolean).map(u => [u.id, u]))
  const targets = [...people.values()].filter(u => canScoreProjectMember(user, u, p))
  const rated = new Set((p.scores || []).map(s => s.userId))
  return { total: people.size, targets: targets.length, done: targets.filter(u => rated.has(u.id)).length, rated }
}

// Tanggal selesai (WIB) untuk bulatan di daftar
function endBadge(p) {
  const spans = p.projectDates?.length ? p.projectDates : [p]
  const end = Math.max(...spans.map(s => s.endDate || s.startDate).filter(Boolean).map(d => new Date(d).getTime()))
  const part = opts => new Intl.DateTimeFormat('id-ID', { ...opts, timeZone: 'Asia/Jakarta' }).format(end)
  return { day: part({ day: '2-digit' }), month: part({ month: 'short' }) }
}

/** Penilaian Project: daftar project bulan itu di kiri, penilaian timnya di kanan. */
export default function ProjectScoreBoard({ projects, state, month, onMonthChange, session, onRated, onRetry }) {
  const [selectedId, setSelectedId] = useState(null)
  // Project yang sudah dibuka tetap terpasang (disembunyikan) supaya isian yang belum disimpan tidak hilang
  const [details, setDetails] = useState({}) // id -> project | 'error'
  const detailRef = useRef(null)

  const rows = projects.map(p => ({ p, ...teamProgress(session.user, p) }))
  const groups = [
    { label: 'Belum selesai', rows: rows.filter(r => r.targets > 0 && r.done < r.targets) },
    { label: 'Sudah selesai', rows: rows.filter(r => r.targets > 0 && r.done === r.targets) },
    { label: 'Tidak perlu Anda nilai', rows: rows.filter(r => r.targets === 0) },
  ].filter(g => g.rows.length)
  const selected = rows.find(r => r.p.id === selectedId) || null
  const firstId = groups[0]?.rows[0].p.id
  const duePeriod = selected ? projectScorePeriod(selected.p) : null

  useEffect(() => {
    if (!selected && firstId) setSelectedId(firstId)
  }, [selected, firstId])

  const load = id => {
    setDetails(d => { const next = { ...d }; delete next[id]; return next })
    fetch(`/api/projects/${id}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => setDetails(d => ({ ...d, [id]: data })))
      .catch(() => setDetails(d => ({ ...d, [id]: 'error' })))
  }

  useEffect(() => {
    if (selectedId && !details[selectedId]) load(selectedId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const pick = id => {
    setSelectedId(id)
    if (details[id] === 'error') load(id)
    if (window.innerWidth < 1024) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }))
    }
  }

  const rateable = rows.filter(r => r.targets > 0)
  const segments = rateable.map(r => r.done === r.targets ? 0 : r.done > 0 ? 1 : 2)
  const count = n => segments.filter(s => s === n).length
  const peopleDone = rateable.reduce((n, r) => n + r.done, 0)
  const peopleTotal = rateable.reduce((n, r) => n + r.targets, 0)

  return (
    <div className="space-y-6">
      <PeriodSummary id="project-bulan" label="Bulan event" period={month} onPeriodChange={onMonthChange}>
        {state === 'error' ? (
          <p className="text-sm text-amber-300">Penilaian bulan ini belum bisa dimuat.</p>
        ) : state === 'loading' ? (
          <p className="text-sm text-brand-200">Memuat penilaian bulan ini...</p>
        ) : rateable.length === 0 ? (
          <p className="text-sm text-brand-200">Tidak ada yang perlu Anda nilai di bulan ini.</p>
        ) : (
          <SummaryProgress
            done={count(0)}
            total={rateable.length}
            unit="project selesai dinilai"
            segments={segments}
            note={`${count(1)} baru sebagian · ${count(2)} belum dimulai · ${peopleDone} dari ${peopleTotal} penilaian anggota terisi`}
          />
        )}
      </PeriodSummary>

      <p className="text-[13px] text-gray-500">Event dinilai di bulan selesainya. Penilaian bersifat anonim untuk penerima.</p>

      {state === 'error' ? (
        <div className="card"><LoadError what="daftar project" onRetry={onRetry} /></div>
      ) : state === 'loading' ? (
        <p className="text-center py-12 text-gray-500 text-sm">Memuat daftar project...</p>
      ) : projects.length === 0 ? (
        <p className="card px-5 py-8 text-sm text-gray-600">Tidak ada project yang bisa dinilai di bulan ini.</p>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <nav aria-label="Project yang dinilai" className="flex-1 basis-[340px] lg:max-w-[380px] flex flex-col gap-5">
            {groups.map(g => (
              <div key={g.label} className="flex flex-col gap-1">
                <h2 className="ml-3 mb-0.5 text-[13px] font-semibold text-gray-500">{g.label}</h2>
                {g.rows.map(({ p, total, targets, done }) => {
                  const sel = p.id === selectedId
                  const complete = targets > 0 && done === targets
                  const badge = endBadge(p)
                  return (
                    <button key={p.id} type="button" onClick={() => pick(p.id)} aria-current={sel ? 'true' : undefined}
                      className={`flex w-full min-h-[64px] items-center gap-3 rounded-xl px-3 py-2.5 text-left text-ink-800 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${sel ? 'bg-white ring-[1.5px] ring-brand shadow-sm' : 'hover:bg-brand-50'}`}>
                      <span aria-hidden="true" className={`flex h-10 w-10 flex-none flex-col items-center justify-center rounded-full leading-none ${complete ? 'bg-brand text-white' : 'bg-brand-100 text-brand'}`}>
                        <span className="text-sm font-bold">{badge.day}</span>
                        <span className="text-[9px] font-semibold uppercase">{badge.month}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[15px] font-bold leading-snug">{projectLabel(p)}</span>
                        <span className="block text-xs text-gray-500">{periodLabel(p)} · {total} orang</span>
                      </span>
                      {complete ? (
                        <span className="flex items-center gap-1.5 text-base font-extrabold text-brand">
                          <svg width="16" height="16" viewBox="0 0 16 16" role="img" aria-label="selesai"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                          {done}/{targets}
                        </span>
                      ) : done > 0 ? (
                        <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">{done}/{targets}</span>
                      ) : targets > 0 ? (
                        <span className="rounded-md border border-brand-200 px-2 py-0.5 text-xs font-semibold text-gray-500">Belum dinilai</span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>

          {selected && (
            <section ref={detailRef} aria-label={`Penilaian ${projectLabel(selected.p)}`} className="flex-[999_1_520px] min-w-0 scroll-mt-20 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200">
              <div className="flex flex-wrap items-center gap-4 px-5 pt-6 sm:px-7">
                <div className="min-w-0 flex-1 basis-60">
                  <h2 className="text-[22px] font-extrabold leading-tight tracking-tight text-ink-800">{projectLabel(selected.p)}</h2>
                  <p className="text-[13px] text-gray-500">
                    {periodLabel(selected.p)}{selected.p.pic?.name ? ` · PIC ${selected.p.pic.name}` : ''} · {selected.total} orang
                  </p>
                </div>
                {selected.targets > 0 && (
                  <div className="flex flex-col items-end">
                    <span className="text-4xl leading-none font-extrabold tracking-tight text-brand">
                      {selected.done}<span className="text-xl text-brand-400">/{selected.targets}</span>
                    </span>
                    <span className="text-xs text-gray-500">anggota dinilai</span>
                  </div>
                )}
              </div>

              {duePeriod && selected.targets > 0 && (
                <p className={`mx-5 mt-3 text-xs sm:mx-7 ${selected.done < selected.targets && new Date() > kpiDeadline(duePeriod) ? 'rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-red-700' : 'text-gray-500'}`}>
                  Batas pengisian: {kpiDeadlineText(duePeriod)}.
                  {selected.done < selected.targets && new Date() > kpiDeadline(duePeriod) && ' Sudah lewat, penilaian berstatus Rapor Merah.'}
                </p>
              )}

              {projects.filter(p => details[p.id] && details[p.id] !== 'error').map(p => (
                <div key={p.id} hidden={p.id !== selectedId}>
                  <ProjectBonusTab tabbed project={details[p.id]} session={session}
                    ratedIds={rows.find(r => r.p.id === p.id).rated}
                    onSaved={userId => onRated(p.id, userId)} />
                </div>
              ))}
              {details[selectedId] === 'error' ? (
                <LoadError what="detail project" onRetry={() => load(selectedId)} />
              ) : !details[selectedId] ? (
                <p className="px-5 py-6 text-sm text-gray-500 sm:px-7">Memuat...</p>
              ) : null}
            </section>
          )}
        </div>
      )}
    </div>
  )
}
