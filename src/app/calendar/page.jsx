'use client'
import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import BackButton from '@/components/BackButton'
import { MONTHS_ID, DAYS_ID, DIVISION_STYLE, divStyle, monthGrid, layoutWeeks, eventTitle } from '@/lib/eventCalendar'

const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
const fmtRange = (s, e) => {
  const f = ymd => { const [, m, d] = ymd.split('-').map(Number); return `${d} ${MONTHS_ID[m - 1].slice(0, 3)}` }
  return s === e ? f(s) : `${f(s)} – ${f(e)}`
}

function Tags({ ev, small }) {
  const cls = small ? 'text-[9px] px-1 py-px' : 'text-[10px] px-1.5 py-0.5'
  return (
    <span className="inline-flex gap-1 shrink-0">
      {ev.isPitching && <span className={`${cls} rounded font-bold bg-white/90 text-gray-700 border border-gray-300`}>PITCHING</span>}
      {ev.isAkb && <span className={`${cls} rounded font-bold bg-gray-900 text-white`}>AKB</span>}
    </span>
  )
}

function EventBox({ ev, children, className = '', style }) {
  const st = divStyle(ev.division)
  const boxStyle = ev.isPitching
    ? { background: st.soft, border: `2px dashed ${st.fill}`, color: st.text, ...style }
    : { background: st.fill, color: '#fff', ...style }
  const title = `${ev.clientName ? ev.clientName + ' — ' : ''}${ev.projectName}${ev.location ? ' (' + ev.location + ')' : ''}${ev.isPitching ? ' · Pitching (belum pasti)' : ''}`
  const inner = <div className={`rounded-md ${className}`} style={boxStyle} title={title}>{children}</div>
  return ev.canOpen ? <Link href={`/projects/${ev.projectId}`} className="block hover:opacity-90">{inner}</Link> : inner
}

export default function CalendarPage() {
  const { status } = useSession()
  const router = useRouter()
  const [cursor, setCursor] = useState(() => { const t = todayWIB(); return { year: +t.slice(0, 4), month: +t.slice(5, 7) - 1 } })
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [downloading, setDownloading] = useState(false)

  useEffect(() => { if (status === 'unauthenticated') router.push('/login') }, [status, router])
  useEffect(() => {
    if (status !== 'authenticated') return
    let alive = true
    setData(null); setErr('')
    fetch(`/api/calendar?month=${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`)
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Gagal memuat'); return j })
      .then(j => alive && setData(j)).catch(e => alive && setErr(e.message))
    return () => { alive = false }
  }, [status, cursor])

  const grid = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor])
  const weeks = useMemo(() => layoutWeeks(grid, data?.events || []), [grid, data])
  const today = todayWIB()
  const monthEvents = useMemo(() => {
    const first = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-01`
    const last = grid.weeks.flatMap(w => w.days).filter(d => d.inMonth).at(-1).ymd
    return (data?.events || []).filter(e => e.end >= first && e.start <= last)
  }, [data, grid, cursor])

  const shift = n => setCursor(c => { const m = c.month + n; return { year: c.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 } })

  async function download() {
    setDownloading(true)
    try {
      const { renderCalendarPng } = await import('@/lib/calendarImage')
      const blob = await renderCalendarPng({ year: cursor.year, month: cursor.month, weeks })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `kalender-event-${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}.png`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (e) { alert('Gagal membuat gambar: ' + e.message) }
    setDownloading(false)
  }

  if (status !== 'authenticated') {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center"><div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" /></div>
  }

  return (
    <div className="min-h-screen bg-brand-50">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
        <BackButton />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Kalender Event</h1>
            <p className="text-xs text-gray-500">Hanya hari acara (project days). Klik kotak untuk membuka project.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button onClick={() => shift(-1)} className="btn-secondary px-3" aria-label="Bulan sebelumnya">‹</button>
            <div className="flex-1 sm:flex-none sm:min-w-[9.5rem] text-center font-semibold text-gray-800">{MONTHS_ID[cursor.month]} {cursor.year}</div>
            <button onClick={() => shift(1)} className="btn-secondary px-3" aria-label="Bulan berikutnya">›</button>
            <button onClick={() => { const t = todayWIB(); setCursor({ year: +t.slice(0, 4), month: +t.slice(5, 7) - 1 }) }} className="btn-secondary text-xs whitespace-nowrap">Bulan ini</button>
            <button onClick={download} disabled={!data || downloading} className="btn-primary text-sm whitespace-nowrap w-full sm:w-auto">{downloading ? 'Membuat…' : 'Unduh gambar'}</button>
          </div>
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
          {['EVENT', 'PH', 'CREATIVE'].map(d => (
            <span key={d} className="inline-flex items-center gap-1.5"><span className="w-5 h-3 rounded-sm" style={{ background: DIVISION_STYLE[d].fill }} />{DIVISION_STYLE[d].label}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="w-5 h-3 rounded-sm border-2 border-dashed border-gray-500 bg-white" />Pitching (proyeksi, belum pasti)</span>
          <span className="inline-flex items-center gap-1.5"><span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-900 text-white">AKB</span>Atas nama AKB</span>
        </div>

        {err && <div className="card p-4 text-sm text-red-600">{err}</div>}
        {data?.undatedCount > 0 && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {data.undatedCount} project aktif/pitching belum punya tanggal acara, jadi belum tampil di kalender.
          </div>
        )}

        {/* Desktop: grid bulan */}
        <div className="hidden sm:block card overflow-hidden">
          <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
            {DAYS_ID.map((d, i) => <div key={d} className={`px-2 py-2 text-xs font-semibold ${i === 0 ? 'text-red-600' : 'text-gray-600'}`}>{d}</div>)}
          </div>
          {!data && !err && <div className="p-10 text-center text-sm text-gray-400">Memuat…</div>}
          {data && weeks.map((w, wi) => (
            <div key={wi} className="relative border-b border-gray-200 last:border-b-0">
              <div className="absolute inset-0 grid grid-cols-7 pointer-events-none">
                {w.days.map((d, i) => <div key={d.ymd} className={`border-r border-gray-100 last:border-r-0 ${d.inMonth ? '' : 'bg-gray-50'}`} />)}
              </div>
              <div className="relative grid grid-cols-7">
                {w.days.map((d, i) => (
                  <div key={d.ymd} className="px-2 pt-1.5 pb-1 text-xs">
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full font-semibold ${d.ymd === today ? 'bg-brand text-white' : !d.inMonth ? 'text-gray-300' : i === 0 ? 'text-red-600' : 'text-gray-700'}`}>{d.day}</span>
                  </div>
                ))}
              </div>
              <div className="relative grid grid-cols-7 gap-y-1 px-1 pb-2 min-h-[3.5rem]" style={{ gridAutoRows: 'minmax(3.25rem, auto)' }}>
                {w.bars.map(b => (
                  <div key={b.ev.id + wi} className="px-0.5" style={{ gridColumn: `${b.startCol + 1} / ${b.endCol + 2}`, gridRow: b.lane + 1 }}>
                    <EventBox ev={b.ev} className={`h-full px-2 py-1 ${b.contL ? 'rounded-l-none' : ''} ${b.contR ? 'rounded-r-none' : ''}`}>
                      <div className="flex items-start justify-between gap-1">
                        <div className="text-[10px] font-extrabold uppercase tracking-wide truncate">{b.contL && '‹ '}{b.ev.clientName || b.ev.code}</div>
                        <Tags ev={b.ev} small />
                      </div>
                      <div className="text-xs font-medium leading-tight line-clamp-2">{eventTitle(b.ev)}{b.contR && ' ›'}</div>
                    </EventBox>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Mobile: daftar agenda */}
        <div className="sm:hidden space-y-2">
          {!data && !err && <div className="card p-6 text-center text-sm text-gray-400">Memuat…</div>}
          {data && monthEvents.length === 0 && <div className="card p-6 text-center text-sm text-gray-400">Belum ada acara di bulan ini.</div>}
          {monthEvents.map(ev => (
            <EventBox key={ev.id} ev={ev} className="px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold opacity-90">{fmtRange(ev.start, ev.end)}</div>
                <Tags ev={ev} />
              </div>
              <div className="text-xs font-extrabold uppercase tracking-wide">{ev.clientName || ev.code}</div>
              <div className="text-sm font-medium leading-snug">{eventTitle(ev)}</div>
            </EventBox>
          ))}
        </div>

        {data && monthEvents.length === 0 && (
          <div className="hidden sm:block text-center text-sm text-gray-400">Belum ada acara di bulan ini.</div>
        )}
      </main>
    </div>
  )
}
