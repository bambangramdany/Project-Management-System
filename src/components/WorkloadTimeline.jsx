'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { sortByHierarchy } from '@/lib/teamGroups'
import { projectLabel } from '@/lib/projectLabel'
import {
  TIMELINE_PHASES, addDays, barGeometry, findClashes, makeWindow, projectRows, spansOf, visibleProjects, weeklyLoad,
} from '@/lib/workloadTimeline'
import { PHASE_BAR, phaseLabel, fmtShort, fmtFull, fmtRange, fmtRanges } from './workloadTimelineShared'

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
// Sama dengan tingkat beban di tab Workload Tim: 7 project ke atas = overload.
const CELL_LEVELS = [
  { min: 7, label: '7 ke atas', cls: 'bg-red-700 text-white' },
  { min: 3, label: '3 sampai 6', cls: 'bg-brand-600 text-white' },
  { min: 2, label: '2', cls: 'bg-brand-200 text-ink' },
  { min: 1, label: '1', cls: 'bg-brand-100 text-ink' },
  { min: 0, label: 'Kosong', cls: 'bg-gray-100 text-gray-600' },
]
const cellClass = n => CELL_LEVELS.find(l => n >= l.min).cls

const PHONE_QUERY = '(max-width: 639px)' // di bawah breakpoint sm Tailwind
function useIsPhone() {
  const [isPhone, setIsPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY)
    const update = () => setIsPhone(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return isPhone
}

const divisiKey = user => (DIVISI_GROUPS.some(g => g.key === user.divisi) ? user.divisi : 'LAINNYA')
const unique = list => [...new Set(list)]

/** "Reghy", "Reghy dan Eca", "Reghy, Eca, dan Boni", "Reghy, Eca, Boni, dan 3 orang lain". */
function nameList(names, max = 3) {
  if (names.length <= 2) return names.join(' dan ')
  if (names.length <= max) return `${names.slice(0, -1).join(', ')}, dan ${names[names.length - 1]}`
  return `${names.slice(0, max).join(', ')}, dan ${names.length - max} orang lain`
}

export default function WorkloadTimeline({ workload, initialDivisi = '' }) {
  const [view, setView] = useState('project') // 'project' | 'orang'
  const [divisi, setDivisi] = useState(initialDivisi)
  const [pickedWeeks, setPickedWeeks] = useState(8)
  const [offset, setOffset] = useState(0) // dalam minggu, relatif terhadap jendela awal
  const [showOther, setShowOther] = useState(false)
  const [openProject, setOpenProject] = useState(null)
  const [openCell, setOpenCell] = useState(null) // { userId, week }
  const isPhone = useIsPhone()
  const weeks = isPhone ? 4 : pickedWeeks // di HP selalu 4 minggu supaya muat tanpa geser ke samping

  const today = useMemo(() => new Date(), [])
  const win = useMemo(() => makeWindow(today, weeks, offset), [today, weeks, offset])
  const inDivisi = user => !divisi || divisiKey(user) === divisi

  const allClashes = useMemo(() => findClashes(workload, today), [workload, today])
  const clashesOf = id => (allClashes.get(id) || []).filter(c => inDivisi(c.user))
  const allRows = useMemo(() => projectRows(workload, win, { includeOther: showOther }), [workload, win, showOther])
  const rows = allRows
    .filter(p => p.team.some(m => inDivisi(m.user)))
    .map(p => ({ ...p, clashes: p.phase === 'OTHER' ? [] : clashesOf(p.id) }))
  const mainCount = rows.filter(p => p.phase !== 'OTHER').length
  const clashNames = unique(rows.flatMap(p => p.clashes.map(c => c.user.name)))

  const weekHeads = Array.from({ length: weeks }, (_, i) => {
    const from = addDays(win.start, i * 7)
    const to = addDays(from, 7)
    return { from, to, isNow: today >= from && today < to }
  })

  const divisiOptions = DIVISI_GROUPS.filter(g => g.key === divisi || workload.some(w => divisiKey(w.user) === g.key))
  const move = next => { setOffset(next); setOpenCell(null) }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        {clashNames.length > 0 && <><span className="font-semibold text-red-700">{nameList(clashNames)} bentrok jadwal</span>, </>}
        {mainCount} project, {fmtShort(win.start)} sampai {fmtFull(addDays(win.end, -1))}
      </p>

      {/* Tanpa overflow-hidden, supaya baris tanggal tetap menempel di atas saat halaman digulir. */}
      <section aria-label="Timeline project" className="card">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 sm:px-5 pt-4 pb-3">
          <div role="group" aria-label="Tampilan" className="grid grid-cols-2 w-full sm:w-auto gap-1 p-1 rounded-xl bg-gray-100">
            {[['project', 'Per project'], ['orang', 'Per orang']].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
                className={clsx('min-h-[44px] sm:min-h-[36px] px-4 rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  view === key ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-600 hover:text-gray-900')}>
                {label}
              </button>
            ))}
          </div>
          <select aria-label="Divisi" className="select min-h-[44px] sm:min-h-0 flex-1 sm:flex-none sm:w-auto" value={divisi}
            onChange={e => { setDivisi(e.target.value); setOpenCell(null) }}>
            <option value="">Semua divisi</option>
            {divisiOptions.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
          <div className="flex gap-1.5 sm:ml-auto">
            <NavButton label="Mundur 4 minggu" onClick={() => move(offset - 4)}><ChevronLeftIcon className="w-4 h-4" aria-hidden="true" /></NavButton>
            <NavButton onClick={() => move(0)}>Hari ini</NavButton>
            <NavButton label="Maju 4 minggu" onClick={() => move(offset + 4)}><ChevronRightIcon className="w-4 h-4" aria-hidden="true" /></NavButton>
            {!isPhone && (
              <select aria-label="Rentang waktu" className="select w-auto" value={pickedWeeks} onChange={e => { setPickedWeeks(Number(e.target.value)); setOpenCell(null) }}>
                {WINDOW_OPTIONS.map(o => <option key={o.weeks} value={o.weeks}>{o.label}</option>)}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 sm:px-5 pb-3.5 text-[13px] text-gray-600">
          {view === 'project' ? (
            <>
              {TIMELINE_PHASES.map(ph => (
                <span key={ph.key} className="flex items-center gap-1.5">
                  <span className={clsx('w-5 h-3 rounded', PHASE_BAR[ph.key])} aria-hidden="true" />
                  {ph.label}{ph.key === 'PITCHING' && ', belum pasti'}
                </span>
              ))}
              {!isPhone && <span className="flex items-center gap-1.5"><span className="h-3.5 border-l-2 border-red-600" aria-hidden="true" />Hari ini</span>}
              <label className="flex items-center gap-2 min-h-[44px] sm:min-h-0 sm:ml-auto cursor-pointer" title="Hold, Post Production, Reporting, dan Invoicing">
                <input type="checkbox" className="w-4 h-4 accent-brand" checked={showOther} onChange={e => setShowOther(e.target.checked)} />
                Tampilkan fase lain
              </label>
            </>
          ) : (
            <>
              <span>Jumlah project per minggu</span>
              {[...CELL_LEVELS].reverse().map(l => (
                <span key={l.min} className="flex items-center gap-1.5"><span className={clsx('w-5 h-3.5 rounded', l.cls)} aria-hidden="true" />{l.label}</span>
              ))}
            </>
          )}
        </div>

        {view === 'orang' ? (
          <PeopleView workload={workload.filter(w => inDivisi(w.user))} win={win} weekHeads={weekHeads} isPhone={isPhone} openCell={openCell} setOpenCell={setOpenCell} />
        ) : rows.length === 0 ? (
          <p className="border-t border-gray-200 px-4 sm:px-5 py-8 text-sm text-gray-600">Tidak ada project di rentang ini. Geser tanggalnya atau pilih divisi lain.</p>
        ) : isPhone ? (
          <AgendaView rows={rows} win={win} weekHeads={weekHeads} openId={openProject} setOpenId={setOpenProject} />
        ) : (
          <GanttView rows={rows} win={win} weekHeads={weekHeads} today={today} openId={openProject} setOpenId={setOpenProject} />
        )}

        <p className="px-4 sm:px-5 py-3.5 text-[13px] text-gray-500">
          {view === 'project'
            ? 'Project tanpa tanggal tidak muncul di sini. Bentrok berarti satu orang tercatat di dua project pada hari yang sama, termasuk pitching.'
            : 'Yang dihitung: Pitching, Preparation, dan Project Day. Klik kotak untuk melihat project-nya.'}
        </p>
      </section>
    </div>
  )
}

function NavButton({ label, onClick, children }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] px-2.5 inline-flex items-center justify-center rounded-xl border border-brand-200 bg-white text-sm font-semibold text-brand-700 whitespace-nowrap hover:bg-brand-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      {children}
    </button>
  )
}

const NAME_COLS = 'grid grid-cols-[6.5rem_minmax(0,1fr)] sm:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[18rem_minmax(0,1fr)]'
const weekCols = n => ({ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` })
const toggleFocus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500'

// Rentang panjang: kolomnya sempit, jadi cukup tanggal, dan nama bulan hanya di minggu pertama tiap bulan.
function WeekHeader({ label, weekHeads, sub, className }) {
  const compact = weekHeads.length > 8
  return (
    <div className={clsx(NAME_COLS, 'sticky z-10 border-y border-gray-200 bg-white')} style={{ top: 'calc(3rem + env(safe-area-inset-top))' }}>
      <p className="self-end pl-4 sm:pl-5 pb-2 text-[13px] text-gray-500">{label}</p>
      <div className={clsx('grid', className)} style={weekCols(weekHeads.length)}>
        {weekHeads.map((wk, i) => {
          const newMonth = i === 0 || wk.from.getMonth() !== weekHeads[i - 1].from.getMonth()
          return (
            <div key={i} className={clsx('min-w-0 py-2 text-xs lg:text-[13px] leading-tight text-gray-500 sm:border-l border-gray-200',
              compact ? 'pl-1' : 'max-sm:text-center max-sm:text-[11px] max-sm:tracking-tight sm:pl-2', wk.isNow && 'bg-brand-50')}>
              <span className={clsx('block whitespace-nowrap', wk.isNow ? 'font-extrabold text-brand-700' : 'font-semibold text-gray-900')}>
                {compact ? wk.from.getDate() : fmtShort(wk.from)}
              </span>
              <span className="block whitespace-nowrap">
                {compact ? (newMonth ? wk.from.toLocaleDateString('id-ID', { month: 'short' }) : '\u00a0') : sub(wk, i)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const picText = p => (p.picName ? `PIC ${p.picName}` : 'belum ada PIC')
function clashText(clashes) {
  const names = unique(clashes.map(c => c.user.name))
  return names.length > 2 ? `${names.length} orang bentrok` : `${names.join(' dan ')} bentrok`
}

function GanttView({ rows, win, weekHeads, today, openId, setOpenId }) {
  const weeks = weekHeads.length
  const todayPct = ((today - win.start) / (win.end - win.start)) * 100
  const countIn = wk => rows.filter(p => p.phase !== 'OTHER' && p.ranges.some(r => r.start < wk.to && r.end > wk.from)).length
  const gridLines = {
    backgroundImage: 'linear-gradient(to right, #E5E7EB 1px, transparent 1px)',
    backgroundSize: `${100 / weeks}% 100%`,
  }
  return (
    <div>
      <WeekHeader label="Urut tanggal" weekHeads={weekHeads} sub={wk => `${countIn(wk)} project`} />
      <ul>
        {rows.map(p => {
          const open = openId === p.id
          const bars = p.ranges.map(r => ({ key: r.key, ...barGeometry(r, win) }))
          const left = Math.min(...bars.map(b => b.left))
          const right = Math.max(...bars.map(b => b.left + b.width))
          // Keterangan di kanan bar; di kiri bila mepet tepi; di dalam bila bar hampir selebar layar.
          const side = right <= 70 ? { left: `${right}%` } : left >= 30 ? { right: `${100 - left}%` } : { left: `${left + 1}%` }
          return (
            <li key={p.id} className="border-b border-gray-100">
              <button type="button" aria-expanded={open} aria-controls={open ? `timeline-${p.id}` : undefined} onClick={() => setOpenId(open ? null : p.id)}
                className={clsx(NAME_COLS, 'w-full text-left transition-colors', toggleFocus, open ? 'bg-brand-50' : 'hover:bg-gray-50')}>
                <span className="min-w-0 pl-5 pr-4 py-2.5">
                  <span className="block text-sm font-semibold leading-snug text-gray-900 break-words">{projectLabel(p, p.clientName)}</span>
                  <span className="block text-[13px] leading-snug text-gray-500">{phaseLabel(p)}, {picText(p)}</span>
                  {p.clashes.length > 0 && <span className="lg:hidden block text-[13px] font-semibold text-red-700">{clashText(p.clashes)}</span>}
                </span>
                <span className="relative" style={gridLines}>
                  {todayPct >= 0 && todayPct <= 100 && <span aria-hidden="true" className="absolute inset-y-0 border-l-2 border-red-600" style={{ left: `${todayPct}%` }} />}
                  {bars.map(b => (
                    <span key={b.key} aria-hidden="true" className={clsx('absolute top-1/2 -mt-[11px] h-[22px] min-w-[10px] rounded-[5px]', PHASE_BAR[p.phase])}
                      style={{ left: `${b.left}%`, width: `${b.width}%` }} />
                  ))}
                  <span className="absolute top-1/2 -translate-y-1/2 mx-1.5 px-1 rounded bg-white/90 text-[13px] leading-snug whitespace-nowrap" style={side}>
                    <span className="font-semibold text-gray-900">{p.ranges.length > 2 ? `${p.ranges.length} jadwal` : fmtRanges(p.ranges)}</span>
                    <span className="hidden lg:inline">
                      {', '}
                      {p.clashes.length > 0
                        ? <span className="font-semibold text-red-700">{clashText(p.clashes)}</span>
                        : <span className="text-gray-500">{p.team.length} orang</span>}
                    </span>
                  </span>
                </span>
              </button>
              {open && <ProjectDetail id={`timeline-${p.id}`} project={p} />}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** HP: daftar per minggu, tanpa geser ke samping. */
function AgendaView({ rows, win, weekHeads, openId, setOpenId }) {
  const startOf = p => (p.ranges[0].start < win.start ? win.start : p.ranges[0].start)
  return weekHeads.map(wk => {
    const list = rows.filter(p => startOf(p) >= wk.from && startOf(p) < wk.to)
    return (
      <section key={wk.from.getTime()} className="border-t border-gray-200">
        <h3 className="px-4 pt-3.5 pb-1.5 text-sm font-bold text-gray-900">
          {wk.isNow ? 'Minggu ini' : fmtRange({ start: wk.from, end: wk.to })}
          <span className="font-normal text-gray-500"> {list.length ? `${list.length} project` : 'tidak ada project baru'}</span>
        </h3>
        <ul>
          {list.map(p => {
            const open = openId === p.id
            return (
              <li key={p.id} className="border-t border-gray-100">
                <button type="button" aria-expanded={open} aria-controls={open ? `timeline-${p.id}` : undefined} onClick={() => setOpenId(open ? null : p.id)}
                  className={clsx('w-full grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 px-4 py-3 text-left transition-colors', toggleFocus, open ? 'bg-brand-50' : 'active:bg-gray-100')}>
                  <span>
                    <span className="block text-[15px] font-extrabold leading-tight text-gray-900">{fmtRange(p.ranges[0])}</span>
                    {p.ranges.length > 1 && <span className="block text-[13px] text-gray-500">+{p.ranges.length - 1} jadwal</span>}
                    <span aria-hidden="true" className={clsx('block mt-1.5 w-9 h-[7px] rounded-[3px]', PHASE_BAR[p.phase])} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-snug text-gray-900 break-words">{projectLabel(p, p.clientName)}</span>
                    <span className="block text-[13px] text-gray-500">{phaseLabel(p)}, {picText(p)}</span>
                    {p.clashes.length > 0 && <span className="block text-[13px] font-semibold text-red-700">{clashText(p.clashes)}</span>}
                  </span>
                </button>
                {open && <ProjectDetail id={`timeline-${p.id}`} project={p} />}
              </li>
            )
          })}
        </ul>
      </section>
    )
  })
}

function ProjectDetail({ id, project: p }) {
  return (
    <div id={id} className="grid sm:grid-cols-2 gap-x-10 gap-y-5 px-4 sm:px-5 py-4 border-t border-gray-200 text-sm text-gray-900">
      <section>
        <h4 className="font-bold">Tim ({p.team.length})</h4>
        <ul className="mt-1.5 divide-y divide-gray-100 border-t border-gray-200">
          {p.team.map(({ user, isPic }) => (
            <li key={user.id} className="py-2"><span className="font-semibold">{user.name}</span><span className="text-gray-600">, {isPic ? 'PIC' : user.jobTitle || user.role}</span></li>
          ))}
        </ul>
      </section>
      <section>
        <h4 className="font-bold">Jadwal</h4>
        <ul className="mt-1.5 space-y-1">
          {spansOf(p).sort((a, b) => a.start - b.start).map(s => <li key={s.key}>{fmtRange(s)} {addDays(s.end, -1).getFullYear()}</li>)}
        </ul>
        {p.clashes.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {p.clashes.map(c => (
              <li key={`${c.user.id}:${c.other.id}`}>
                <span className="font-semibold text-red-700">{c.user.name} bentrok {fmtRange(c)}</span> dengan{' '}
                <Link href={`/projects/${c.other.id}`} className="font-medium underline underline-offset-2 decoration-gray-300 hover:text-brand-700">{projectLabel(c.other, c.other.clientName)}</Link>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/projects/${p.id}`} className="mt-2 inline-flex items-center min-h-[44px] sm:min-h-[32px] font-semibold text-brand-600 hover:underline">Buka project</Link>
      </section>
    </div>
  )
}

function PeopleView({ workload, win, weekHeads, isPhone, openCell, setOpenCell }) {
  const people = workload.map(w => ({ user: w.user, weekly: weeklyLoad(visibleProjects(w, win), win) }))
  const sections = DIVISI_GROUPS
    .map(g => ({ ...g, people: sortByHierarchy(people.filter(r => divisiKey(r.user) === g.key), r => ({ role: r.user.role, divisi: r.user.divisi })) }))
    .filter(g => g.people.length > 0)

  if (people.length === 0) {
    return <p className="border-t border-gray-200 px-4 sm:px-5 py-8 text-sm text-gray-600">Belum ada anggota aktif di divisi ini.</p>
  }
  return (
    <div>
      <WeekHeader className="pr-4 sm:pr-5" label={isPhone ? '' : 'Urut jabatan'} weekHeads={weekHeads} sub={(_, i) => `${people.filter(r => r.weekly[i].count === 0).length} kosong`} />
      {sections.map(sec => (
        <section key={sec.key}>
          {sections.length > 1 && (
            <h3 className="px-4 sm:px-5 pt-4 pb-1.5 border-b border-gray-100 text-sm font-bold text-gray-900">{sec.label} <span className="font-normal text-gray-500">{sec.people.length} orang</span></h3>
          )}
          <ul>
            {sec.people.map(({ user, weekly }) => {
              const selected = openCell?.userId === user.id ? weekly[openCell.week] : null
              return (
                <li key={user.id} className="border-b border-gray-100">
                  <div className={NAME_COLS}>
                    <div className="min-w-0 self-center pl-4 sm:pl-5 pr-2 py-2">
                      <p className="text-sm font-semibold leading-snug text-gray-900 truncate">{user.name}</p>
                      <p className="text-[13px] leading-snug text-gray-500 truncate">{user.jobTitle || user.role}</p>
                    </div>
                    <div className="grid items-center gap-[3px] py-1 pr-4 sm:pr-5" style={weekCols(weekly.length)}>
                      {weekly.map((cell, i) => {
                        const active = selected === cell
                        return (
                          <button key={i} type="button" aria-expanded={active}
                            onClick={() => setOpenCell(active ? null : { userId: user.id, week: i })}
                            aria-label={`${user.name}, ${fmtRange({ start: cell.from, end: cell.to })}: ${cell.count} project`}
                            className={clsx('h-11 sm:h-[38px] rounded-[7px] text-sm font-bold tabular-nums',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-500',
                              cellClass(cell.count), active ? 'relative ring-2 ring-offset-2 ring-brand-600' : 'hover:ring-2 hover:ring-inset hover:ring-brand-400')}>
                            {cell.count || ''}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  {selected && <CellDetail user={user} cell={selected} />}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function CellDetail({ user, cell }) {
  return (
    <div className="bg-brand-50 px-4 sm:px-5 py-4 text-sm text-gray-900">
      <h4 className="font-bold">{user.name}, {fmtRange({ start: cell.from, end: cell.to })}</h4>
      {cell.list.length === 0 ? (
        <p className="mt-1 text-gray-600">Tidak ada project di minggu ini.</p>
      ) : (
        <ul className="mt-2 grid sm:grid-cols-2 gap-x-10 gap-y-2.5">
          {cell.list.map(p => (
            <li key={p.id} className="min-w-0">
              <Link href={`/projects/${p.id}`} className="font-semibold break-words hover:text-brand-700 hover:underline">{projectLabel(p, p.clientName)}</Link>
              <span className="block text-[13px] text-gray-600">{phaseLabel(p)}, {fmtRanges(p.ranges)}{p.isPic && ', PIC'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
