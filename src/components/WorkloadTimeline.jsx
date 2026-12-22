'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { sortByHierarchy } from '@/lib/teamGroups'
import { projectLabel } from '@/lib/projectLabel'
import {
  TIMELINE_PHASES, addDays, makeWindow, packLanes, visibleProjects, weeklyLoad, groupByProject,
} from '@/lib/workloadTimeline'
import { PHASE_STYLE, phaseLabel, fmtShort, fmtFull, fmtRanges } from './workloadTimelineShared'
import { CapacityMobile, TimelineMobile, CellSheet, useIsPhone } from './WorkloadTimelineMobile'

const DIVISI_GROUPS = [
  { key: 'EVENT', label: 'Event' },
  { key: 'CREATIVE', label: 'Creative' },
  { key: 'PH', label: 'Production House' },
  { key: 'FINANCE_HRGA', label: 'Finance / HR / GA' },
  { key: 'LAINNYA', label: 'Lainnya' },
]

const WINDOW_OPTIONS = [
  { weeks: 8, label: '8 minggu' },
  { weeks: 13, label: '3 bulan' },
  { weeks: 26, label: '6 bulan' },
]

// Rentang pendek: "Desember 2026". Rentang panjang (kolom sempit): "Des", tahun hanya di kolom pertama dan Januari.
const fmtMonthHead = (d, weeks, isFirst) => weeks <= 13
  ? d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
  : d.toLocaleDateString('id-ID', { month: 'short' }) + (isFirst || d.getMonth() === 0 ? ` ${d.getFullYear()}` : '')
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || '')

function divisiKey(user) {
  return DIVISI_GROUPS.some(g => g.key === user.divisi) ? user.divisi : 'LAINNYA'
}

export default function WorkloadTimeline({ workload, loadColor, initialDivisi = '' }) {
  const [view, setView] = useState('capacity') // 'capacity' | 'timeline'
  const [divisi, setDivisi] = useState(initialDivisi)
  const [pickedWeeks, setWeeks] = useState(8)
  const isPhone = useIsPhone()
  const weeks = isPhone ? 4 : pickedWeeks // di HP selalu 4 minggu supaya muat tanpa geser ke samping
  const [offset, setOffset] = useState(0) // dalam minggu, relatif terhadap jendela awal
  const [showOther, setShowOther] = useState(false)
  const [hovered, setHovered] = useState(null)
  const [selected, setSelected] = useState(null) // key bar project (Timeline)
  const [focusCell, setFocusCell] = useState(null) // { userId, week } (Kapasitas)

  const today = useMemo(() => new Date(), [])
  const win = useMemo(() => makeWindow(today, weeks, offset), [today, weeks, offset])
  const winLastDay = addDays(win.end, -1)

  const picByProject = useMemo(() => {
    const map = {}
    for (const w of workload) for (const p of w.projects || []) if (p.isPic) map[p.id] = w.user.name
    return map
  }, [workload])

  // Satu entri per orang: project yang relevan di jendela + beban per minggu.
  const people = useMemo(() => workload.map(w => {
    const projects = visibleProjects(w, win, { includeOther: view === 'timeline' && showOther && !isPhone })
    return { w, user: w.user, projects, weekly: weeklyLoad(projects, win) }
  }), [workload, win, view, showOther, isPhone])

  const divisiCounts = useMemo(() => {
    const c = {}
    for (const w of workload) c[divisiKey(w.user)] = (c[divisiKey(w.user)] || 0) + 1
    return c
  }, [workload])

  const sections = DIVISI_GROUPS
    .filter(g => !divisi || g.key === divisi)
    .map(g => ({
      ...g,
      rows: sortByHierarchy(
        people.filter(r => divisiKey(r.user) === g.key),
        r => ({ role: r.user.role, divisi: r.user.divisi }),
      ),
    }))
    .filter(s => s.rows.length > 0)

  // Header minggu & bulan (dipakai kedua tampilan)
  const weekHeads = Array.from({ length: weeks }, (_, i) => {
    const from = addDays(win.start, i * 7)
    const isNow = today >= from && today < addDays(from, 7)
    return { from, isNow }
  })
  const monthSpans = []
  weekHeads.forEach((wk, i) => {
    const key = `${wk.from.getFullYear()}-${wk.from.getMonth()}`
    const last = monthSpans[monthSpans.length - 1]
    if (last && last.key === key) last.span += 1
    else monthSpans.push({ key, label: fmtMonthHead(wk.from, weeks, i === 0), span: 1, start: i })
  })

  const todayPct = ((today - win.start) / (win.end - win.start)) * 100
  const showToday = todayPct >= 0 && todayPct <= 100

  const barsByKey = useMemo(() => {
    const map = {}
    for (const r of people) for (const p of r.projects) map[p.key] = p
    return map
  }, [people])
  const selectedProject = selected ? barsByKey[selected] : null

  const focus = focusCell
    ? (() => {
        const row = people.find(r => r.user.id === focusCell.userId)
        const cell = row?.weekly[focusCell.week]
        return row && cell ? { row, cell } : null
      })()
    : null

  return (
    <div className="card p-3 sm:p-4 space-y-3 sm:space-y-4">
      {/* Kontrol */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-lg bg-gray-100 p-0.5" role="group" aria-label="Tampilan">
          {[{ k: 'capacity', l: 'Kapasitas Mingguan' }, { k: 'timeline', l: 'Timeline' }].map(v => (
            <button key={v.k} type="button" aria-pressed={view === v.k} onClick={() => setView(v.k)}
              className={clsx('text-xs px-3 py-2.5 sm:py-1.5 rounded-md font-medium transition-colors',
                view === v.k ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500 hover:text-gray-700')}>
              {isPhone && v.k === 'capacity' ? 'Kapasitas' : v.l}
            </button>
          ))}
        </div>

        <div className="flex w-full overflow-x-auto sm:w-auto sm:flex-wrap gap-1.5 sm:gap-1" role="group" aria-label="Divisi">
          {[{ key: '', label: 'Semua' }, ...DIVISI_GROUPS.filter(g => divisiCounts[g.key])].map(g => (
            <button key={g.key || 'all'} type="button" aria-pressed={divisi === g.key} onClick={() => setDivisi(g.key)}
              className={clsx('shrink-0 whitespace-nowrap text-xs px-3 py-2 sm:py-1.5 rounded-full border font-medium transition-colors',
                divisi === g.key ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50')}>
              {g.label}
            </button>
          ))}
        </div>

        {isPhone ? (
          <div className="flex w-full items-center gap-1.5 text-xs">
            <button type="button" aria-label="Geser mundur 4 minggu" onClick={() => setOffset(o => o - 4)} className="w-11 h-11 rounded-lg border border-gray-200 active:bg-gray-100">‹</button>
            <p className="flex-1 text-center font-semibold text-gray-800">{fmtShort(win.start)} – {fmtFull(winLastDay)}</p>
            <button type="button" aria-label="Geser maju 4 minggu" onClick={() => setOffset(o => o + 4)} className="w-11 h-11 rounded-lg border border-gray-200 active:bg-gray-100">›</button>
            <button type="button" onClick={() => setOffset(0)} className="h-11 px-2.5 rounded-lg border border-gray-200 font-medium active:bg-gray-100">Hari ini</button>
          </div>
        ) : (
          <div className="flex items-center gap-1 ml-auto text-xs">
            <button type="button" aria-label="Geser mundur 4 minggu" onClick={() => setOffset(o => o - 4)} className="px-2 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50">‹</button>
            <button type="button" onClick={() => setOffset(0)} className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 font-medium">Hari ini</button>
            <button type="button" aria-label="Geser maju 4 minggu" onClick={() => setOffset(o => o + 4)} className="px-2 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50">›</button>
            <select aria-label="Rentang waktu" className="select text-xs py-1.5 w-auto ml-1" value={weeks} onChange={e => setWeeks(Number(e.target.value))}>
              {WINDOW_OPTIONS.map(o => <option key={o.weeks} value={o.weeks}>{o.label}</option>)}
            </select>
          </div>
        )}
      </div>
      {!isPhone && <p className="text-xs text-gray-500 -mt-2">{fmtFull(win.start)} – {fmtFull(winLastDay)}</p>}

      {sections.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">Tidak ada anggota tim untuk ditampilkan.</p>
      ) : isPhone && view === 'capacity' ? (
        <CapacityMobile sections={sections} weekHeads={weekHeads} loadColor={loadColor} focusCell={focusCell} setFocusCell={setFocusCell} />
      ) : isPhone ? (
        <TimelineMobile sections={sections} win={win} weekHeads={weekHeads} showToday={showToday} todayPct={todayPct} />
      ) : view === 'capacity' ? (
        <CapacityView
          sections={sections} weeks={weeks} weekHeads={weekHeads} monthSpans={monthSpans}
          loadColor={loadColor} focusCell={focusCell} setFocusCell={setFocusCell}
        />
      ) : (
        <TimelineView
          sections={sections} win={win} weeks={weeks} weekHeads={weekHeads} monthSpans={monthSpans}
          showToday={showToday} todayPct={todayPct}
          hovered={hovered} setHovered={setHovered} selected={selected} setSelected={setSelected}
          selectedId={selectedProject?.id}
        />
      )}

      {/* Detail sel (Kapasitas) */}
      {view === 'capacity' && focus && isPhone && (
        <CellSheet row={focus.row} cell={focus.cell} onClose={() => setFocusCell(null)} />
      )}
      {view === 'capacity' && focus && !isPhone && (
        <div className="rounded-xl bg-brand-50 px-4 py-3 space-y-2">
          <div className="flex items-start gap-3">
            <p className="flex-1 text-sm font-bold text-gray-900">
              {focus.row.user.name} · {fmtShort(focus.cell.from)} – {fmtShort(addDays(focus.cell.to, -1))}
              <span className="font-normal text-gray-600"> · {focus.cell.count} project berjalan</span>
            </p>
            <button type="button" onClick={() => setFocusCell(null)} aria-label="Tutup detail" className="text-gray-400 hover:text-gray-600 text-sm px-1">✕</button>
          </div>
          {focus.cell.list.length === 0 ? (
            <p className="text-sm text-gray-600">Tidak ada project berjalan di minggu ini.</p>
          ) : (
            <ul className="space-y-1">
              {focus.cell.list.map(p => (
                <li key={p.id} className="flex items-center gap-2 text-sm">
                  <span className={clsx('text-xs px-1.5 py-0.5 rounded font-medium shrink-0', PHASE_STYLE[p.phase].chip)}>{phaseLabel(p)}</span>
                  <Link href={`/projects/${p.id}`} className="min-w-0 truncate text-gray-800 hover:underline">
                    {projectLabel(p, p.clientName)}
                  </Link>
                  <span className="ml-auto text-xs text-gray-500 shrink-0">{fmtRanges(p.ranges)}{p.isPic ? ' · PIC' : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Detail project (Timeline) */}
      {view === 'timeline' && !isPhone && (
        selectedProject ? (
          <div className="rounded-xl bg-brand-50 px-4 py-3 flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-900">{projectLabel(selectedProject, selectedProject.clientName)}</p>
              <p className="text-xs text-gray-600 mt-0.5">
                {fmtFull(selectedProject.start)} – {fmtFull(addDays(selectedProject.end, -1))} · {phaseLabel(selectedProject)}
                {picByProject[selectedProject.id] ? ` · PIC ${picByProject[selectedProject.id]}` : ''}
              </p>
              <Link href={`/projects/${selectedProject.id}`} className="text-xs font-semibold text-brand-600 hover:underline mt-1 inline-block">Buka project</Link>
            </div>
            <button type="button" onClick={() => setSelected(null)} aria-label="Tutup detail" className="text-gray-400 hover:text-gray-600 text-sm px-1">✕</button>
          </div>
        ) : (
          <p className="text-xs text-gray-500">Klik bar untuk melihat detail project. Bar yang sama di beberapa orang ikut ter-highlight.</p>
        )
      )}

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500">
        {view === 'capacity' ? (
          <>
            <span className="font-medium text-gray-600">Jumlah project berjalan per minggu:</span>
            {[0, 1, 3, 5, 7].map(n => (
              <span key={n} className="flex items-center gap-1">
                <span className={clsx('w-4 h-4 rounded inline-block', loadColor(n))} />
                {n === 0 ? 'Kosong' : n === 1 ? '1–2 Ringan' : n === 3 ? '3–4 Normal' : n === 5 ? '5–6 Padat' : '7+ Overload'}
              </span>
            ))}
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-violet-600 inline-block" /> Ada Project Day</span>
          </>
        ) : (
          <>
            {TIMELINE_PHASES.map(ph => (
              <span key={ph.key} className="flex items-center gap-1.5">
                <span className={clsx('w-4 h-3 rounded-sm inline-block', PHASE_STYLE[ph.key].swatch)} />
                {ph.label}
              </span>
            ))}
            {showOther && (
              <span className="flex items-center gap-1.5">
                <span className={clsx('w-4 h-3 rounded-sm inline-block', PHASE_STYLE.OTHER.swatch)} />
                Fase lain
              </span>
            )}
            {showToday && <span className="flex items-center gap-1.5"><span className="w-0.5 h-3 bg-red-500 inline-block" /> Hari ini</span>}
            <label className="ml-auto hidden sm:flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={showOther} onChange={e => setShowOther(e.target.checked)} />
              Tampilkan fase lain (Hold, Post Production, Reporting, Invoicing)
            </label>
          </>
        )}
      </div>
      <p className="text-xs text-gray-400">
        Hanya fase Pitching, Preparation, dan Project Day yang dihitung. Project Done, Failed, dan Canceled tidak ditampilkan.
        Jadwal mengikuti Tanggal Pelaksanaan bila diisi, selain itu Tanggal Event. Project tanpa tanggal tidak muncul di sini.
      </p>
    </div>
  )
}

const LABEL_COL = 'w-36 shrink-0'

function HeaderRows({ weekHeads, monthSpans, weeks, children }) {
  return (
    <div className="sticky top-0 z-30 bg-white border-b border-gray-200">
      <div className="flex">
        <div className={clsx(LABEL_COL, 'sticky left-0 z-40 bg-white')} />
        <div className="flex-1 min-w-0">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {monthSpans.map(m => (
              <div key={m.start} style={{ gridColumn: `span ${m.span}` }} className="text-xs font-semibold text-gray-700 px-1 pt-1 truncate border-l border-gray-100">{m.label}</div>
            ))}
          </div>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {weekHeads.map((wk, i) => (
              <div key={i} className={clsx('text-center text-xs py-1 border-l border-gray-100', wk.isNow ? 'font-bold text-red-600' : 'text-gray-500')} title={`Minggu ${fmtShort(wk.from)}`}>
                {wk.from.getDate()}
              </div>
            ))}
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}

function SectionTitle({ label, count }) {
  return (
    <div className="flex items-center gap-2 pt-3 pb-1 sticky left-0">
      <h3 className="text-xs font-bold uppercase tracking-wide text-gray-600">{label}</h3>
      <span className="text-xs text-gray-400">{count} orang</span>
      <span className="flex-1 border-t border-gray-100" />
    </div>
  )
}

function CapacityView({ sections, weeks, weekHeads, monthSpans, loadColor, focusCell, setFocusCell }) {
  return (
    <div className="overflow-auto max-h-[75vh]">
      <div style={{ minWidth: `${144 + weeks * 40}px` }}>
        <HeaderRows weekHeads={weekHeads} monthSpans={monthSpans} weeks={weeks} />
        {sections.map(sec => (
          <div key={sec.key}>
            <SectionTitle label={sec.label} count={sec.rows.length} />
            {sec.rows.map(r => (
              <div key={r.user.id} className="flex items-stretch py-0.5">
                <div className={clsx(LABEL_COL, 'sticky left-0 z-20 bg-white pr-2 flex flex-col justify-center min-w-0')}>
                  <p className="text-xs font-semibold text-gray-800 truncate">{r.user.name}</p>
                  <p className="text-xs text-gray-500 truncate">{r.user.jobTitle || r.user.role}</p>
                </div>
                <div className="flex-1 min-w-0 grid gap-0.5" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
                  {r.weekly.map((cell, i) => {
                    const active = focusCell?.userId === r.user.id && focusCell.week === i
                    return (
                      <button key={i} type="button"
                        onClick={() => setFocusCell(active ? null : { userId: r.user.id, week: i })}
                        aria-label={`${r.user.name}, minggu ${fmtShort(cell.from)}: ${cell.count} project berjalan${cell.hasProjectDay ? ', ada Project Day' : ''}`}
                        title={cell.list.map(p => projectLabel(p, p.clientName)).join('\n') || 'Kosong'}
                        className={clsx('relative h-9 rounded text-xs font-semibold transition-shadow',
                          loadColor(cell.count), active && 'ring-2 ring-brand-600', weekHeads[i].isNow && !active && 'ring-1 ring-red-300')}>
                        {cell.count > 0 ? cell.count : ''}
                        {cell.hasProjectDay && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-violet-600" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

// Lebar label bar sempit (klien - nama project, sekitar 150px) dan lebar minimal sebuah bar sebelum labelnya dipindah
// ke kanan, dihitung dari lebar area timeline yang sebenarnya.
const LABEL_PX = 165
const NARROW_PX = 90
const MIN_TIMELINE_WIDTH = 760

function TimelineView({ sections, win, weeks, weekHeads, monthSpans, showToday, todayPct, hovered, setHovered, selected, setSelected, selectedId }) {
  const scrollRef = useRef(null)
  const [areaPx, setAreaPx] = useState(900)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => setAreaPx(Math.max(el.clientWidth, MIN_TIMELINE_WIDTH) - 144)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const packOpts = { narrowPct: (NARROW_PX / areaPx) * 100, labelPct: (LABEL_PX / areaPx) * 100 }
  const gridBg = {
    backgroundImage: 'linear-gradient(to right, #E5E7EB 1px, transparent 1px)',
    backgroundSize: `${100 / weeks}% 100%`,
  }
  return (
    <div ref={scrollRef} className="overflow-auto max-h-[75vh]">
      <div style={{ minWidth: `${MIN_TIMELINE_WIDTH}px` }}>
        <HeaderRows weekHeads={weekHeads} monthSpans={monthSpans} weeks={weeks} />
        {sections.map(sec => {
          const rows = sec.rows.filter(r => r.projects.length > 0)
          return (
            <div key={sec.key}>
              <SectionTitle label={sec.label} count={sec.rows.length} />
              {rows.length === 0 && <p className="text-xs text-gray-400 py-2 pl-1">Tidak ada project di rentang ini.</p>}
              {rows.map(r => {
                const { items, laneCount } = packLanes(r.projects, win, packOpts)
                return (
                  <div key={r.user.id} className="flex items-start py-0.5">
                    <div className={clsx(LABEL_COL, 'sticky left-0 z-20 bg-white pr-2 pt-1 min-w-0')}>
                      <p className="text-xs font-semibold text-gray-800 truncate">{r.user.name}</p>
                      <p className="text-xs text-gray-500 truncate">{r.user.jobTitle || r.user.role}</p>
                      <p className="text-xs text-gray-400">{groupByProject(r.projects).length} project</p>
                    </div>
                    <div className="flex-1 min-w-0 relative rounded bg-gray-50 border border-gray-100" style={{ ...gridBg, height: `${laneCount * 26 + 6}px` }}>
                      {showToday && <div className="absolute top-0 bottom-0 w-0.5 bg-red-500/70 pointer-events-none" style={{ left: `${todayPct}%` }} />}
                      {items.map(({ project: p, lane, left, width, clippedL, clippedR, narrow, labelLeft }) => {
                        const isHot = hovered === p.id || selectedId === p.id
                        return (
                          <div key={p.key} className="absolute" style={{ left: `${left}%`, width: `${Math.max(width, 0.8)}%`, top: `${lane * 26 + 3}px`, height: '22px' }}>
                            <button type="button"
                              onMouseEnter={() => setHovered(p.id)} onMouseLeave={() => setHovered(null)}
                              onClick={() => setSelected(selected === p.key ? null : p.key)}
                              aria-label={`${projectLabel(p, p.clientName)}, ${phaseLabel(p)}, ${fmtShort(p.start)} sampai ${fmtShort(addDays(p.end, -1))}`}
                              title={`${projectLabel(p, p.clientName)}\n${fmtFull(p.start)} – ${fmtFull(addDays(p.end, -1))}\n${phaseLabel(p)}`}
                              className={clsx(
                                'w-full h-full text-xs font-medium text-left leading-[22px] px-1.5 overflow-hidden whitespace-nowrap text-ellipsis transition-shadow',
                                PHASE_STYLE[p.phase].bar,
                                clippedL ? 'rounded-r' : clippedR ? 'rounded-l' : 'rounded',
                                isHot && 'ring-2 ring-brand-900 shadow-md relative z-20',
                              )}>
                              {!narrow && (
                                <>
                                  {clippedL && <span aria-hidden="true">‹ </span>}
                                  {projectLabel(p, p.clientName)}
                                  {clippedR && <span aria-hidden="true"> ›</span>}
                                </>
                              )}
                            </button>
                            {narrow && (
                              <span className={clsx('absolute top-0 text-xs leading-[22px] text-gray-700 whitespace-nowrap pointer-events-none',
                                labelLeft ? 'right-full mr-1' : 'left-full ml-1')}>
                                {clip(projectLabel(p, p.clientName), 22)}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
