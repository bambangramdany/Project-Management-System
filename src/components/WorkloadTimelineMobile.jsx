'use client'
// Tampilan HP untuk "Timeline Project": kapasitas 4 minggu, detail lewat panel bawah, dan daftar project per orang.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { projectLabel } from '@/lib/projectLabel'
import { addDays, barGeometry, groupByProject } from '@/lib/workloadTimeline'
import { PHASE_STYLE, phaseLabel, fmtShort, fmtRanges } from './workloadTimelineShared'

const PHONE_QUERY = '(max-width: 639px)' // di bawah breakpoint sm Tailwind

export function useIsPhone() {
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

const BAR_COLOR = { PITCHING: 'bg-blue-500', PREPARATION: 'bg-amber-500', EVENT_DAY: 'bg-violet-600', OTHER: 'bg-gray-400' }
const WEEK_GRID = 'grid grid-cols-[86px_repeat(4,minmax(0,1fr))] gap-1'

function SectionHead({ label, count }) {
  return (
    <h3 className="pt-3 pb-1 text-xs font-bold uppercase tracking-wide text-gray-600">
      {label} <span className="font-normal normal-case text-gray-400">{count} orang</span>
    </h3>
  )
}

export function CapacityMobile({ sections, weekHeads, loadColor, focusCell, setFocusCell }) {
  return (
    <div>
      <div className={clsx(WEEK_GRID, 'border-b border-gray-200 pb-1')}>
        <div />
        {weekHeads.map((wk, i) => (
          <div key={i} className={clsx('text-center text-xs', wk.isNow ? 'font-bold text-red-600' : 'text-gray-500')}>
            <span className="block font-semibold">{wk.from.getDate()}</span>
            {wk.from.toLocaleDateString('id-ID', { month: 'short' })}
          </div>
        ))}
      </div>
      {sections.map(sec => (
        <div key={sec.key}>
          <SectionHead label={sec.label} count={sec.rows.length} />
          {sec.rows.map(r => (
            <div key={r.user.id} className={clsx(WEEK_GRID, 'items-center mb-1')}>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-800 truncate">{r.user.name}</p>
                <p className="text-[10px] text-gray-500 truncate">{r.user.jobTitle || r.user.role}</p>
              </div>
              {r.weekly.map((cell, i) => (
                <button key={i} type="button"
                  onClick={() => setFocusCell({ userId: r.user.id, week: i })}
                  aria-label={`${r.user.name}, minggu ${fmtShort(cell.from)}: ${cell.count} project berjalan${cell.hasProjectDay ? ', ada Project Day' : ''}`}
                  className={clsx('relative h-11 rounded-lg text-sm font-bold', loadColor(cell.count),
                    focusCell?.userId === r.user.id && focusCell.week === i ? 'ring-2 ring-brand-600' : weekHeads[i].isNow && 'ring-1 ring-red-300')}>
                  {cell.count > 0 ? cell.count : ''}
                  {cell.hasProjectDay && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-violet-600" aria-hidden="true" />}
                </button>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export function CellSheet({ row, cell, onClose }) {
  const ref = useRef(null)
  // <dialog> bawaan browser: fokus terkunci, Escape menutup, fokus kembali ke kotak asal.
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      dialog.close()
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={`Project ${row.user.name}`}
      onCancel={e => { e.preventDefault(); onClose() }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-full max-h-[80vh] p-0 rounded-t-2xl bg-white backdrop:bg-ink/50">
      <div className="px-4 pt-2" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-gray-300" aria-hidden="true" />
        <div className="flex items-center gap-3 pb-2">
          <div className="flex-1 min-w-0">
            <p className="text-base font-bold text-gray-900">{row.user.name}</p>
            <p className="text-xs text-gray-500">{fmtShort(cell.from)} – {fmtShort(addDays(cell.to, -1))} · {cell.count} project berjalan</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup detail" className="w-11 h-11 rounded-lg border border-gray-200 text-gray-600">✕</button>
        </div>
        {cell.list.length === 0 ? (
          <p className="border-t border-gray-100 py-3 text-sm text-gray-600">Tidak ada project berjalan di minggu ini.</p>
        ) : (
          <ul>
            {cell.list.map(p => (
              <li key={p.id} className="border-t border-gray-100">
                <Link href={`/projects/${p.id}`} className="flex items-center gap-3 py-2.5">
                  <span className="flex-1 min-w-0">
                    <span className={clsx('inline-block text-xs px-1.5 py-0.5 rounded font-semibold', PHASE_STYLE[p.phase].chip)}>{phaseLabel(p)}</span>
                    <span className="block mt-1 text-sm font-semibold text-gray-900">{projectLabel(p, p.clientName)}</span>
                    <span className="block text-xs text-gray-500">{fmtRanges(p.ranges)}{p.isPic ? ' · PIC' : ''}</span>
                  </span>
                  <span className="text-xl text-gray-400" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  )
}

export function TimelineMobile({ sections, win, weekHeads, showToday, todayPct }) {
  // Dua orang pertama yang punya project terbuka sejak awal; sisanya ditutup supaya daftar tidak terlalu panjang.
  const [toggled, setToggled] = useState({})
  const openByDefault = new Set(sections.flatMap(s => s.rows).filter(r => r.projects.length > 0).slice(0, 2).map(r => r.user.id))
  return (
    <div>
      {sections.map(sec => (
        <div key={sec.key}>
          <SectionHead label={sec.label} count={sec.rows.length} />
          {sec.rows.map(r => {
            const projects = groupByProject(r.projects)
            const count = projects.length
            const open = count > 0 && (toggled[r.user.id] ?? openByDefault.has(r.user.id))
            return (
              <div key={r.user.id} className="border-t border-gray-200">
                <button type="button" disabled={count === 0} aria-expanded={count > 0 ? open : undefined}
                  onClick={() => setToggled(t => ({ ...t, [r.user.id]: !open }))}
                  className="flex w-full min-h-[44px] items-center gap-2 text-left">
                  <span className="text-sm font-bold text-gray-900">{r.user.name}</span>
                  <span className="min-w-0 truncate text-xs text-gray-500">{r.user.jobTitle || r.user.role}</span>
                  <span className="ml-auto shrink-0 text-xs font-semibold text-gray-500">
                    {count} project <span aria-hidden="true">{count === 0 ? '' : open ? '⌃' : '⌄'}</span>
                  </span>
                </button>
                {open && (
                  <div className="pb-3">
                    <div className="grid grid-cols-4 text-[10px] text-gray-500" aria-hidden="true">
                      {weekHeads.map((wk, i) => <span key={i} className={clsx(wk.isNow && 'font-bold text-red-600')}>{fmtShort(wk.from)}</span>)}
                    </div>
                    <ul>
                      {projects.map(p => {
                        return (
                          <li key={p.id}>
                            <Link href={`/projects/${p.id}`} className="block pt-2">
                              <span className="block text-sm font-semibold text-gray-900">{projectLabel(p, p.clientName)}</span>
                              <span className="mt-1 mb-1.5 flex items-center gap-2">
                                <span className={clsx('text-xs px-1.5 py-0.5 rounded font-semibold', PHASE_STYLE[p.phase].chip)}>{phaseLabel(p)}</span>
                                <span className="text-xs text-gray-500">{fmtRanges(p.ranges)}</span>
                              </span>
                              <span className="relative block h-2 rounded bg-gray-100" aria-hidden="true">
                                {[25, 50, 75].map(x => <span key={x} className="absolute inset-y-0 w-px bg-gray-300" style={{ left: `${x}%` }} />)}
                                {p.ranges.map(range => {
                                  const { left, width } = barGeometry(range, win)
                                  return <span key={range.key} className={clsx('absolute inset-y-0 rounded', BAR_COLOR[p.phase])} style={{ left: `${left}%`, width: `${Math.max(width, 1.5)}%` }} />
                                })}
                                {showToday && <span className="absolute inset-y-0 w-0.5 bg-red-500" style={{ left: `${todayPct}%` }} />}
                              </span>
                            </Link>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
