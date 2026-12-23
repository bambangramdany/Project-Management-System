'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { MONTHS_ID, DAYS_ID, divStyle, daySpan, eventTitle, monthGrid } from '@/lib/eventCalendar'
import { calendarHoliday, isRedDate } from '@/lib/holidays'
import MonthHolidays from './MonthHolidays'

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500'

/** "7 Des", "21–23 Des", "30 Nov – 2 Des". */
export function fmtRange(s, e) {
  const [, sm, sd] = s.split('-').map(Number)
  const [, em, ed] = e.split('-').map(Number)
  const mon = m => MONTHS_ID[m - 1].slice(0, 3)
  if (s === e) return `${sd} ${mon(sm)}`
  return s.slice(0, 7) === e.slice(0, 7) ? `${sd}–${ed} ${mon(em)}` : `${sd} ${mon(sm)} – ${ed} ${mon(em)}`
}

// Pasti = warna penuh, pitching = garis putus-putus, potensi = garis titik-titik.
const kindOf = ev => (ev.isProspect ? 'prospect' : ev.isPitching ? 'pitching' : 'won')
function boxStyle(kind, st) {
  if (kind === 'won') return { background: st.tint, color: st.ink }
  return { background: '#fff', border: `1.5px ${kind === 'pitching' ? 'dashed' : 'dotted'} ${st.fill}`, color: st.ink }
}

function describe(ev) {
  const kind = { prospect: ', potensi (project belum dibuat)', pitching: ', pitching (belum pasti)', won: '' }[kindOf(ev)]
  const when = ev.start ? `\n${fmtRange(ev.start, ev.end)}` : ''
  return `${ev.clientName ? `${ev.clientName}: ` : ''}${eventTitle(ev)}${kind}${ev.isAkb ? ', atas nama AKB' : ''}${when}${ev.notes ? `\n${ev.notes}` : ''}`
}

// Potensi membuka form (bagi yang boleh edit); project yang boleh dibuka menuju halaman project.
function EventBox({ ev, onProspect, className, children }) {
  const props = { title: describe(ev), style: boxStyle(kindOf(ev), divStyle(ev.division)) }
  const box = clsx('min-w-0 text-left', className)
  const active = clsx(box, 'transition-[filter] hover:brightness-95 active:brightness-90', FOCUS)
  if (ev.isProspect && onProspect) return <button type="button" onClick={() => onProspect(ev)} className={active} {...props}>{children}</button>
  if (ev.canOpen) return <Link href={`/projects/${ev.projectId}`} className={active} {...props}>{children}</Link>
  return <div className={box} {...props}>{children}</div>
}

const akbTag = <span className="shrink-0 rounded bg-ink px-1 text-[11px] font-bold leading-4 text-white">AKB</span>

function noteOf(ev) {
  if (ev.stale) return 'Perlu dicek'
  return { prospect: 'Potensi', pitching: 'Pitching', won: '' }[kindOf(ev)]
}

/** Dua baris: tanggal dan klien di atas, nama acara di bawah. */
function EventText({ ev, when, wrap }) {
  const top = [when, ev.clientName, noteOf(ev)].filter(Boolean).join(', ')
  return (
    <>
      {(top || ev.isAkb) && (
        <span className="flex min-w-0 items-center gap-1.5 text-xs leading-4">
          <span className="truncate">{top}</span>{ev.isAkb && akbTag}
        </span>
      )}
      <span className={clsx('block font-semibold', wrap ? 'break-words text-[15px] leading-snug' : 'truncate text-[13px] leading-[18px]')}>{eventTitle(ev)}</span>
    </>
  )
}

const LEGEND_KINDS = [['pitching', 'Pitching, belum pasti'], ['prospect', 'Potensi, project belum dibuat']]

/** Hanya menerangkan warna dan garis yang memang sedang tampil. */
export function Legend({ events, showDivisions, solid }) {
  const divisions = !showDivisions ? [] : ['EVENT', 'PH', 'CREATIVE', 'OTHER'].filter(d => events.some(e => divStyle(e.division) === divStyle(d)))
  const kinds = LEGEND_KINDS.filter(([k]) => events.some(e => kindOf(e) === k))
  const hasAkb = events.some(e => e.isAkb)
  if (divisions.length + kinds.length === 0 && !hasAkb) return null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 pb-3.5 text-[13px] text-gray-600 sm:px-5">
      {divisions.map(d => (
        <span key={d} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-5 rounded" style={{ background: solid ? divStyle(d).fill : divStyle(d).tint }} />{divStyle(d).label}</span>
      ))}
      {kinds.map(([k, label]) => (
        <span key={k} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-5 rounded" style={boxStyle(k, divStyle('OTHER'))} />{label}</span>
      ))}
      {hasAkb && <span className="flex items-center gap-1.5">{akbTag}Atas nama AKB</span>}
    </div>
  )
}

/** Acara yang tidak cocok digambar per tanggal: sangat panjang, atau baru diketahui bulannya. */
export function LooseEvents({ label, events, onProspect }) {
  if (events.length === 0) return null
  return (
    <section aria-label={label} className="border-t border-gray-200 px-4 py-3 sm:grid sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-x-4 sm:px-5">
      <h2 className="mb-2 text-[13px] font-semibold text-gray-600 sm:mb-0 sm:py-2.5">{label}</h2>
      <ul className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
        {events.map(ev => (
          <li key={ev.id} className="flex min-w-0 sm:max-w-sm">
            <EventBox ev={ev} onProspect={onProspect} className="block w-full rounded-lg px-3 py-1">
              <EventText ev={ev} when={ev.start && fmtRange(ev.start, ev.end)} />
            </EventBox>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Sisa tinggi layar di bawah elemen, supaya kalender mengisi satu layar
function useFitHeight(dep) {
  const ref = useRef(null)
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const measure = () => {
      if (!ref.current) return
      const bottomNav = parseFloat(getComputedStyle(document.body).paddingBottom) || 0
      setHeight(Math.floor(window.innerHeight - ref.current.getBoundingClientRect().top - window.scrollY - bottomNav - 22))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [dep])
  return [ref, height]
}

const TALL = 42, SHORT = 26, LANE_GAP = 4, WEEK_CHROME = 42 // tinggi bar dua baris, satu baris, jarak antar bar, nomor tanggal + jarak bawah

/** Grid bulan untuk tablet dan laptop. */
export function MonthView({ weeks, today, busy, onProspect, fitKey }) {
  const [ref, fit] = useFitHeight(fitKey)
  const lanes = weeks.reduce((n, w) => n + w.laneCount, 0)
  // Bulan yang padat turun ke bar satu baris; kalau tetap tidak muat, halaman digulir.
  const tall = weeks.length * WEEK_CHROME + lanes * (TALL + LANE_GAP) <= Math.max(fit, 560)
  return (
    <div className="border-t border-gray-200" aria-busy={busy}>
      <div className="grid grid-cols-7 border-b border-gray-200">
        {DAYS_ID.map((d, i) => <div key={d} className={clsx('px-2.5 py-2 text-[13px] font-semibold', i === 0 || i === 6 ? 'text-red-700' : 'text-gray-600')}>{d}</div>)}
      </div>
      <div ref={ref} className="flex flex-col" style={{ minHeight: fit > 0 ? fit : undefined }}>
        {weeks.map(w => (
          <div key={w.days[0].ymd} className="relative flex-auto border-b border-gray-200 last:border-b-0">
            <div aria-hidden="true" className="absolute inset-0 grid grid-cols-7">
              {w.days.map(d => <div key={d.ymd} className={clsx('border-r border-gray-100 last:border-r-0', d.ymd === today ? 'bg-brand-50' : !d.inMonth && 'bg-gray-50')} />)}
            </div>
            <div className="relative grid h-[34px] grid-cols-7">
              {w.days.map(d => (
                <div key={d.ymd} className="flex min-w-0 items-center gap-1 px-1.5 pt-1.5">
                  <span aria-current={d.ymd === today ? 'date' : undefined}
                    className={clsx('inline-flex h-6 shrink-0 items-center justify-center rounded-full px-1 text-[13px] tabular-nums',
                      d.ymd === today ? clsx('min-w-[1.5rem] font-bold text-white', isRedDate(d.ymd) ? 'bg-red-700' : 'bg-brand-600') : !d.inMonth ? 'text-gray-500' : clsx('font-semibold', isRedDate(d.ymd) ? 'text-red-700' : 'text-gray-900'))}>
                    {d.day}
                  </span>
                  {d.inMonth && calendarHoliday(d.ymd) && (
                    <span title={calendarHoliday(d.ymd)} className="min-w-0 truncate text-[11px] font-medium text-red-700">{calendarHoliday(d.ymd)}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="relative grid grid-cols-7 pb-2" style={{ rowGap: LANE_GAP, gridAutoRows: tall ? TALL : SHORT }}>
              {w.bars.map(b => (
                <div key={b.ev.id} className={clsx('flex min-w-0', !b.contL && 'pl-1', !b.contR && 'pr-1')} style={{ gridColumn: `${b.startCol + 1} / ${b.endCol + 2}`, gridRow: b.lane + 1 }}>
                  <EventBox ev={b.ev} onProspect={onProspect}
                    className={clsx('flex w-full overflow-hidden px-2', tall ? 'flex-col justify-center' : 'items-center gap-1.5', !b.contL && 'rounded-l-md', !b.contR && 'rounded-r-md')}>
                    {tall ? <EventText ev={b.ev} /> : (
                      <>
                        <span className="min-w-0 truncate text-[13px] leading-[18px]"><span className="font-semibold">{eventTitle(b.ev)}</span>{b.ev.clientName && `, ${b.ev.clientName}`}</span>
                        {b.ev.isAkb && akbTag}
                      </>
                    )}
                  </EventBox>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Satu penanda per kombinasi divisi dan status, paling banyak tiga. */
const marksOn = events => [...new Map(events.map(e => [`${e.division}|${kindOf(e)}`, e])).values()].slice(0, 3)

/** Setahun penuh: garis di bawah tanggal menandai hari yang ada acaranya. */
export function YearView({ year, events, prospectMonth, today, busy, onPickMonth }) {
  const [ref, fit] = useFitHeight(year)
  const months = useMemo(() => MONTHS_ID.map((name, m) => {
    const days = monthGrid(year, m).weeks.flatMap(w => w.days)
    const inMonth = days.filter(d => d.inMonth)
    const key = inMonth[0].ymd.slice(0, 7)
    return {
      name, m, key, days,
      list: events.filter(e => e.end >= inMonth[0].ymd && e.start <= inMonth.at(-1).ymd),
      prospects: prospectMonth.filter(p => p.monthKey === key),
    }
  }), [year, events, prospectMonth])

  return (
    <div ref={ref} aria-busy={busy} className="grid grid-cols-1 gap-px border-t border-gray-200 bg-gray-200 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4" style={{ minHeight: fit > 0 ? fit : undefined }}>
      {months.map(mo => {
        const count = [mo.list.length > 0 && `${mo.list.length} acara`, mo.prospects.length > 0 && `${mo.prospects.length} potensi`].filter(Boolean).join(', ')
        const isNow = mo.key === today.slice(0, 7)
        return (
          <button type="button" key={mo.m} onClick={() => onPickMonth(mo.m)} aria-label={`Buka ${mo.name} ${year}${busy ? '' : `, ${count || 'belum ada acara'}`}`}
            className={clsx('flex flex-col bg-white px-3.5 py-3 text-left transition-colors hover:bg-brand-50 active:bg-brand-100', FOCUS, 'focus-visible:ring-inset')}>
            <span className="flex w-full items-baseline justify-between gap-2 px-1">
              <span className={clsx('text-[15px] font-bold', isNow ? 'text-brand-600' : 'text-ink')}>{mo.name}</span>
              <span className="truncate text-[13px] text-gray-500" title={mo.prospects.map(p => `Potensi: ${p.clientName}, ${p.projectName}`).join('\n') || undefined}>{count}</span>
            </span>
            <span className="mt-1 grid w-full grid-cols-7 text-center text-[11px] text-gray-500">
              {DAYS_ID.map((d, i) => <span key={d} className={i === 0 || i === 6 ? 'text-red-700' : undefined}>{d[0]}</span>)}
            </span>
            <span className="grid w-full grid-cols-7">
              {mo.days.map((d, i) => {
                if (!d.inMonth) return <span key={d.ymd} />
                const on = mo.list.filter(e => e.start <= d.ymd && e.end >= d.ymd)
                return (
                  <span key={d.ymd} title={[calendarHoliday(d.ymd), ...on.map(e => `${e.clientName ? `${e.clientName}: ` : ''}${eventTitle(e)}`)].filter(Boolean).join('\n') || undefined} className="flex min-h-[34px] flex-col items-center sm:min-h-[27px]">
                    <span className={clsx('rounded px-1 text-[13px] leading-[18px] tabular-nums sm:text-xs sm:leading-4', d.ymd === today ? clsx('font-bold text-white', isRedDate(d.ymd) ? 'bg-red-700' : 'bg-brand-600') : isRedDate(d.ymd) ? 'text-red-700' : 'text-gray-900')}>{d.day}</span>
                    <span className="mt-px flex w-full flex-col gap-px">
                      {marksOn(on).map(e => (
                        <span key={e.id} className="block" style={{ borderTop: `3px ${{ won: 'solid', pitching: 'dashed', prospect: 'dotted' }[kindOf(e)]} ${divStyle(e.division).fill}` }} />
                      ))}
                    </span>
                  </span>
                )
              })}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Acara dikelompokkan di tanggal mulainya, atau tanggal 1 bila sudah mulai bulan sebelumnya. */
function groupByStart(events, first) {
  const groups = new Map()
  for (const e of [...events].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))) {
    const key = e.start < first ? first : e.start
    groups.set(key, [...(groups.get(key) || []), e])
  }
  return groups
}

/** HP: bulan ringkas; ketuk tanggal untuk loncat ke acaranya di MobileAgenda. */
export function MobileStrip({ grid, events, today }) {
  const days = grid.weeks.flatMap(w => w.days)
  const groups = groupByStart(events, days.find(d => d.inMonth).ymd)
  const jump = ymd => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(`agenda-${ymd}`)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <div className="border-t border-gray-200 px-2 py-2.5">
      <div className="grid grid-cols-7 text-center text-xs font-medium text-gray-500">
        {DAYS_ID.map((d, i) => <span key={d} className={i === 0 || i === 6 ? 'text-red-700' : undefined}>{d}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 text-center">
        {days.map(d => {
          if (!d.inMonth) return <span key={d.ymd} />
          const on = events.filter(e => e.start <= d.ymd && e.end >= d.ymd)
          const inner = (
            <>
              <span className={clsx('mx-auto flex h-8 w-8 items-center justify-center rounded-full text-sm tabular-nums',
                d.ymd === today ? clsx('font-bold text-white', isRedDate(d.ymd) ? 'bg-red-700' : 'bg-brand-600') : clsx(isRedDate(d.ymd) ? 'text-red-700' : 'text-gray-900', on.length > 0 && 'font-bold'))}>{d.day}</span>
              <span className="mt-0.5 flex h-1.5 justify-center gap-0.5">
                {marksOn(on).map(e => {
                  const c = divStyle(e.division).fill
                  return <span key={e.id} className="h-1.5 w-1.5 rounded-full" style={kindOf(e) === 'won' ? { background: c } : { border: `1.5px solid ${c}` }} />
                })}
              </span>
            </>
          )
          return groups.has(d.ymd)
            ? <button key={d.ymd} type="button" onClick={() => jump(d.ymd)} aria-label={`Tanggal ${d.day}, ${groups.get(d.ymd).length} acara`} className={clsx('flex min-h-[44px] flex-col justify-start rounded-lg active:bg-gray-100', FOCUS)}>{inner}</button>
            : <span key={d.ymd} className="flex min-h-[44px] flex-col">{inner}</span>
        })}
      </div>
      <MonthHolidays days={days} className="mt-1.5 space-y-0.5 px-2" />
    </div>
  )
}

export function MobileAgenda({ grid, events, today, onProspect }) {
  const inMonth = grid.weeks.flatMap(w => w.days).filter(d => d.inMonth)
  const groups = groupByStart(events, inMonth[0].ymd)
  const showToday = today >= inMonth[0].ymd && today <= inMonth.at(-1).ymd
  const keys = [...new Set([...groups.keys(), ...(showToday ? [today] : [])])].sort()
  return keys.map(k => {
    const dow = new Date(`${k}T00:00:00Z`).getUTCDay()
    const list = groups.get(k) || []
    return (
      <section key={k} id={`agenda-${k}`} className={clsx('grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 border-t border-gray-200 px-4 py-3', k === today && 'bg-brand-50')} style={{ scrollMarginTop: 'calc(env(safe-area-inset-top) + 3.5rem)' }}>
        <h2 className="pt-0.5">
          <span className="block text-xl font-extrabold leading-6 tabular-nums text-ink">{+k.slice(8)}</span>
          <span className={clsx('block text-[13px] leading-5', isRedDate(k) ? 'text-red-700' : 'text-gray-500')}>{DAYS_ID[dow]}</span>
        </h2>
        {list.length === 0
          ? <p className="self-center text-sm text-gray-600">{events.some(e => e.start <= k && e.end >= k) ? 'Hari ini, tidak ada acara baru mulai.' : 'Hari ini, tidak ada acara.'}</p>
          : (
            <ul className="space-y-1.5">
              {list.map(ev => (
                <li key={ev.id} className="flex">
                  <EventBox ev={ev} onProspect={onProspect} className="block min-h-[44px] w-full rounded-lg px-3 py-2">
                    <EventText ev={ev} when={daySpan(ev) > 1 && fmtRange(ev.start, ev.end)} wrap />
                  </EventBox>
                </li>
              ))}
            </ul>
          )}
      </section>
    )
  })
}
