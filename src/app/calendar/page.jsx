'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { MONTHS_ID, DAYS_ID, DIVISION_STYLE, PROSPECT_STYLE, divStyle, monthGrid, layoutWeeks, eventTitle, monthLabel } from '@/lib/eventCalendar'
import ClientPicker from '@/components/ClientPicker'
import DialogKeyboard from '@/components/DialogKeyboard'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'

const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
const fmtRange = (s, e) => {
  const f = ymd => { const [, m, d] = ymd.split('-').map(Number); return `${d} ${MONTHS_ID[m - 1].slice(0, 3)}` }
  return s === e ? f(s) : `${f(s)} – ${f(e)}`
}

function Tags({ ev, small, mobile }) {
  const cls = small ? 'text-[9px] px-1 py-px' : mobile ? 'text-[11px] leading-4 px-1.5' : 'text-[10px] px-1.5 py-0.5'
  return (
    <span className="inline-flex gap-1 shrink-0">
      {ev.isProspect && <span className={`${cls} rounded font-bold bg-gray-600 text-white`}>POTENSI</span>}
      {ev.stale && <span className={`${cls} rounded font-bold bg-red-600 text-white`}>PERLU DICEK</span>}
      {ev.isPitching && <span className={`${cls} rounded font-bold bg-white/90 text-gray-700 border border-gray-300`}>PITCHING</span>}
      {ev.isAkb && <span className={`${cls} rounded font-bold bg-gray-900 text-white`}>AKB</span>}
    </span>
  )
}

function EventBox({ ev, children, className = '', style, onProspect }) {
  const st = divStyle(ev.division)
  const boxStyle = ev.isProspect
    ? { background: PROSPECT_STYLE.fill, border: `2px dotted ${st.fill}`, color: PROSPECT_STYLE.text, ...style }
    : ev.isPitching
      ? { background: st.soft, border: `2px dashed ${st.fill}`, color: st.text, ...style }
      : { background: st.fill, color: '#fff', ...style }
  const when = ev.isProspect ? ' · Potensi (project belum dibuat)' : ev.isPitching ? ' · Pitching (belum pasti)' : ''
  const title = `${ev.clientName ? ev.clientName + ' - ' : ''}${ev.projectName}${ev.location ? ' (' + ev.location + ')' : ''}${when}${ev.notes ? '\n' + ev.notes : ''}`
  return <EventLink ev={ev} onProspect={onProspect}><div className={`rounded-md ${className}`} style={boxStyle} title={title}>{children}</div></EventLink>
}

// Pilihan divisi. Awalnya mengikuti divisi pengguna (seperti Projects dan Workload);
// Owner, tim Finance, direktur Finance/HRGA, Creative, dan lainnya mulai dari Semua.
const DIVISION_FILTERS = [['ALL', 'Semua'], ['EVENT', 'EO'], ['PH', 'PH']]
function defaultDivisionFor(user) {
  if (!user) return 'ALL'
  if (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role)) return 'ALL'
  if (user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA') return 'ALL'
  return user.divisi === 'EVENT' || user.divisi === 'PH' ? user.divisi : 'ALL'
}

function DivisionToggle({ value, onChange, mobile }) {
  return (
    <div role="group" aria-label="Divisi" className={`flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs ${mobile ? 'w-full' : ''}`}>
      {DIVISION_FILTERS.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={`${mobile ? 'flex-1 py-1.5' : 'px-3 py-1'} rounded-md font-semibold ${value === k ? (mobile ? 'bg-ink text-white' : 'bg-brand text-white') : 'text-gray-600'}`}>{l}</button>
      ))}
    </div>
  )
}

// Potensi → buka form (bagi yang boleh edit); project yang boleh dibuka → halaman project.
// fill: isi penuh tinggi sel (bar di grid laptop). Di daftar HP harus false: h-full di dalam
// kolom flex membuat tiap kartu setinggi seluruh kolom, sehingga kartu di tanggal yang sama saling menumpuk.
function EventLink({ ev, onProspect, children, fill = true }) {
  const h = fill ? ' h-full' : ''
  if (ev.isProspect && onProspect) return <button type="button" onClick={() => onProspect(ev)} className={`block w-full text-left hover:opacity-90${h}`}>{children}</button>
  return ev.canOpen ? <Link href={`/projects/${ev.projectId}`} className={`block hover:opacity-90${h}`}>{children}</Link> : children
}

const EMPTY_PROSPECT = { clientId: '', client: null, name: '', division: 'EVENT', company: 'WATERMARK', dateMode: 'month', monthKey: '', startDate: '', endDate: '', notes: '' }

function ProspectModal({ initial, defaultMonth, defaultDivision, onClose, onSaved }) {
  const router = useRouter()
  const editing = !!initial?.prospectId
  const [f, setF] = useState(() => initial ? {
    client: initial.clientId ? { id: initial.clientId, name: initial.clientName } : null,
    name: initial.projectName, division: initial.division, company: initial.company || 'WATERMARK',
    dateMode: initial.monthKey ? 'month' : 'date', monthKey: initial.monthKey || defaultMonth,
    startDate: initial.start || '', endDate: initial.end && initial.end !== initial.start ? initial.end : '', notes: initial.notes || '',
  } : { ...EMPTY_PROSPECT, division: defaultDivision || EMPTY_PROSPECT.division, monthKey: defaultMonth })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))

  async function call(url, method, body) {
    setBusy(true); setErr('')
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(j.error || 'Gagal menyimpan'); return false }
    return true
  }
  async function save(e) {
    e.preventDefault()
    const body = { clientId: f.client?.id, name: f.name, division: f.division, company: f.company, dateMode: f.dateMode, monthKey: f.monthKey, startDate: f.startDate, endDate: f.endDate || f.startDate, notes: f.notes }
    if (await call(editing ? `/api/event-prospects/${initial.prospectId}` : '/api/event-prospects', editing ? 'PATCH' : 'POST', body)) onSaved()
  }
  async function cancelProspect() {
    if (!confirm(`Tandai potensi "${initial.projectName}" batal? Potensi hilang dari kalender.`)) return
    if (await call(`/api/event-prospects/${initial.prospectId}`, 'PATCH', { status: 'CANCELLED' })) onSaved()
  }
  async function remove() {
    if (!confirm(`Hapus potensi "${initial.projectName}"? (Untuk salah input. Kalau klien batal, pakai "Batal".)`)) return
    if (await call(`/api/event-prospects/${initial.prospectId}`, 'DELETE')) onSaved()
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <form role="dialog" aria-modal="true" onSubmit={save} onClick={e => e.stopPropagation()} className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <DialogKeyboard onClose={onClose} />
        <div>
          <h2 className="text-base font-bold text-gray-900">{editing ? 'Potensi Event' : 'Tambah Potensi Event'}</h2>
          <p className="text-xs text-gray-500">Klien baru sounding, project belum dibuat. Tampil di kalender dengan label POTENSI.</p>
        </div>
        <ClientPicker value={f.client} onChange={c => set('client', c)} />
        <div>
          <label className="label">Nama acara *</label>
          <input aria-label="Nama acara" className="input" value={f.name} onChange={e => set('name', e.target.value)} placeholder="mis. Gathering Akhir Tahun" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Divisi</label>
            <select aria-label="Divisi" className="select" value={f.division} onChange={e => set('division', e.target.value)}>
              <option value="EVENT">Event (EO)</option><option value="PH">Production House</option><option value="CREATIVE">Creative</option>
            </select>
          </div>
          <div>
            <label className="label">Atas nama</label>
            <select aria-label="Atas nama" className="select" value={f.company} onChange={e => set('company', e.target.value)}>
              <option value="WATERMARK">Watermark</option><option value="AKB">AKB</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label">Perkiraan waktu acara</label>
          <div className="flex gap-2 mb-2">
            {[['month', 'Baru tahu bulannya'], ['date', 'Sudah ada tanggal kira-kira']].map(([k, l]) => (
              <button type="button" key={k} onClick={() => set('dateMode', k)} className={`flex-1 text-xs rounded-lg border px-2 py-2 ${f.dateMode === k ? 'border-brand bg-brand-50 text-brand-700 font-semibold' : 'border-gray-200 text-gray-600'}`}>{l}</button>
            ))}
          </div>
          {f.dateMode === 'month'
            ? <input type="month" className="input" value={f.monthKey} onChange={e => set('monthKey', e.target.value)} required />
            : <div className="grid grid-cols-2 gap-3">
                <div><span className="text-[11px] text-gray-500">Mulai</span><input type="date" className="input" value={f.startDate} onChange={e => set('startDate', e.target.value)} required /></div>
                <div><span className="text-[11px] text-gray-500">Selesai (kosongkan bila 1 hari)</span><input type="date" className="input" value={f.endDate} min={f.startDate || undefined} onChange={e => set('endDate', e.target.value)} /></div>
              </div>}
        </div>
        <div>
          <label className="label">Catatan</label>
          <textarea aria-label="Catatan" className="input" rows={2} value={f.notes} onChange={e => set('notes', e.target.value)} placeholder="mis. pitching kira-kira Februari, kontak: Bu Rina" />
          <p className="text-[11px] text-gray-400 mt-1">Catatan terlihat oleh semua karyawan, jangan tulis nilai/budget.</p>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" disabled={busy} className="btn-primary text-sm">{busy ? 'Menyimpan…' : 'Simpan'}</button>
          {editing && <button type="button" disabled={busy} onClick={() => router.push(`/projects/new?prospect=${initial.prospectId}`)} className="btn-secondary text-sm">Jadikan project</button>}
          {editing && <button type="button" disabled={busy} onClick={cancelProspect} className="btn-secondary text-sm text-amber-700">Batal (klien tidak jadi)</button>}
          {editing && <button type="button" disabled={busy} onClick={remove} className="text-sm text-red-600 px-2">Hapus</button>}
          <button type="button" onClick={onClose} className="text-sm text-gray-500 px-2 ml-auto">Tutup</button>
        </div>
      </form>
    </div>
  )
}

// Sisa tinggi layar di bawah elemen, supaya kalender pas satu layar
function useFitHeight(dep) {
  const ref = useRef(null)
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const measure = () => {
      if (ref.current) setHeight(window.innerHeight - ref.current.getBoundingClientRect().top - window.scrollY - 12)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [dep])
  return [ref, height]
}

function YearView({ year, events, prospectMonth, today, onPickMonth }) {
  const months = useMemo(() => MONTHS_ID.map((name, m) => {
    const grid = monthGrid(year, m)
    const days = grid.weeks.flatMap(w => w.days)
    const inMonth = days.filter(d => d.inMonth)
    const first = inMonth[0].ymd, last = inMonth.at(-1).ymd
    const list = events.filter(e => e.end >= first && e.start <= last)
    const key = first.slice(0, 7)
    return { name, m, days, list, prospects: prospectMonth.filter(p => p.monthKey === key) }
  }), [year, events, prospectMonth])

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 md:grid-rows-3 gap-2 h-full">
      {months.map(mo => (
        <button type="button" key={mo.m} onClick={() => onPickMonth(mo.m)} className="card p-2.5 sm:p-1.5 flex flex-col min-h-0 text-left hover:ring-2 hover:ring-brand">
          <div className="flex items-baseline justify-between gap-1 px-0.5">
            <span className="text-sm sm:text-xs font-bold text-gray-800">{mo.name}</span>
            <span className="text-xs sm:text-[10px] text-gray-400 truncate">
              {mo.list.length} acara
              {mo.prospects.length > 0 && <span title={mo.prospects.map(p => `${p.clientName} · ${p.projectName}`).join('\n')}> · {mo.prospects.length} potensi</span>}
            </span>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] sm:text-[9px] text-gray-400 mt-1 sm:mt-0">
            {DAYS_ID.map((d, i) => <span key={d} className={i === 0 ? 'text-red-500' : ''}>{d[0]}</span>)}
          </div>
          <div className="grid grid-cols-7 flex-1 min-h-0 auto-rows-fr">
            {mo.days.map((d, i) => {
              if (!d.inMonth) return <span key={d.ymd} />
              const on = mo.list.filter(e => e.start <= d.ymd && e.end >= d.ymd)
              const kinds = [...new Map(on.map(e => [`${e.division}|${e.isProspect ? 'r' : e.isPitching ? 'p' : 'w'}`, e])).values()].slice(0, 3)
              return (
                <span key={d.ymd} title={on.map(e => `${e.clientName ? `${e.clientName} - ` : ''}${eventTitle(e)}${e.isProspect ? ' (potensi)' : e.isPitching ? ' (pitching)' : ''}`).join('\n') || undefined} className="flex flex-col items-center justify-center min-h-[2rem] sm:min-h-[1.25rem] overflow-hidden">
                  <span className={`text-[13px] sm:text-[10px] leading-none px-1 py-0.5 sm:py-0 rounded ${d.ymd === today ? 'bg-brand text-white font-bold' : i % 7 === 0 ? 'text-red-600' : 'text-gray-700'}`}>{d.day}</span>
                  <span className="flex flex-col gap-px w-full px-0.5 mt-px">
                    {kinds.map(e => {
                      const color = divStyle(e.division).fill
                      return <span key={e.id} className="block h-[3px] rounded-sm" style={e.isProspect ? { borderTop: `3px dotted ${color}` } : e.isPitching ? { borderTop: `3px dashed ${color}` } : { background: color }} />
                    })}
                  </span>
                </span>
              )
            })}
          </div>
        </button>
      ))}
    </div>
  )
}

function LegendItems() {
  return (
    <>
      {['EVENT', 'PH', 'CREATIVE'].map(d => (
        <span key={d} className="inline-flex items-center gap-1.5"><span className="w-5 h-3 rounded-sm" style={{ background: DIVISION_STYLE[d].fill }} />{DIVISION_STYLE[d].label}</span>
      ))}
      <span className="inline-flex items-center gap-1.5"><span className="w-5 h-3 rounded-sm border-2 border-dashed border-gray-500 bg-white" />Pitching (proyeksi, belum pasti)</span>
      <span className="inline-flex items-center gap-1.5"><span className="w-5 h-3 rounded-sm border-2 border-dotted border-gray-500 bg-gray-100" />Potensi (project belum dibuat)</span>
      <span className="inline-flex items-center gap-1.5"><span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-900 text-white">AKB</span>Atas nama AKB</span>
    </>
  )
}

// ---------- Tampilan HP (di bawah 640px): strip bulan + daftar acara per tanggal ----------
const LONG_DAYS = 14 // acara lebih dari 14 hari dikumpulkan di "Acara panjang" supaya tidak menutupi bulan
const daySpan = ev => Math.round((Date.parse(ev.end) - Date.parse(ev.start)) / 86400000) + 1
const barBorder = ev => {
  const c = divStyle(ev.division).fill
  return `4px ${ev.isProspect ? 'dotted' : ev.isPitching ? 'dashed' : 'solid'} ${c}`
}

function MobileEventCard({ ev, onProspect }) {
  return (
    <EventLink ev={ev} onProspect={onProspect} fill={false}>
      <div className={`flex rounded-lg overflow-hidden ${ev.isProspect ? 'bg-gray-50' : 'bg-white'} border border-gray-100`}>
        <span className="shrink-0" style={{ borderLeft: barBorder(ev) }} />
        <div className="flex-1 min-w-0 px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <span className="truncate">{[ev.clientName, ev.start !== ev.end && fmtRange(ev.start, ev.end)].filter(Boolean).join(' · ')}</span>
            <span className="ml-auto"><Tags ev={ev} mobile /></span>
          </div>
          <div className="text-[15px] font-semibold leading-snug text-gray-900">{eventTitle(ev)}</div>
        </div>
      </div>
    </EventLink>
  )
}

function MobileMonth({ grid, events, today, onProspect }) {
  const [openLong, setOpenLong] = useState(true)
  const days = grid.weeks.flatMap(w => w.days)
  const inMonth = days.filter(d => d.inMonth)
  const first = inMonth[0].ymd, last = inMonth.at(-1).ymd
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  const long = sorted.filter(e => daySpan(e) > LONG_DAYS)
  const short = sorted.filter(e => daySpan(e) <= LONG_DAYS)

  // Acara dikelompokkan di tanggal mulainya (atau tanggal 1 bila mulai bulan lalu)
  const groups = new Map()
  for (const e of short) {
    const k = e.start < first ? first : e.start
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(e)
  }
  const todayIn = today >= first && today <= last
  const keys = [...new Set([...groups.keys(), ...(todayIn ? [today] : [])])].sort()

  const jump = ymd => document.getElementById(`agenda-${ymd}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="space-y-3">
      <div className="card px-1.5 py-2">
        <div className="grid grid-cols-7 text-center text-[11px] font-medium text-gray-400">
          {DAYS_ID.map((d, i) => <span key={d} className={i === 0 ? 'text-red-500' : ''}>{d[0]}</span>)}
        </div>
        <div className="grid grid-cols-7 text-center mt-1">
          {days.map((d, i) => {
            if (!d.inMonth) return <span key={d.ymd} />
            const on = short.filter(e => e.start <= d.ymd && e.end >= d.ymd)
            const kinds = [...new Map(on.map(e => [`${e.division}|${e.isProspect || e.isPitching ? 'o' : 'f'}`, e])).values()].slice(0, 3)
            const isToday = d.ymd === today
            const num = (
              <>
                <span className={`mx-auto flex items-center justify-center w-8 h-8 rounded-full text-sm ${isToday ? 'bg-ink text-white font-semibold' : i % 7 === 0 ? 'text-red-600' : 'text-gray-800'} ${on.length && !isToday ? 'font-semibold' : ''}`}>{d.day}</span>
                <span className="flex justify-center gap-0.5 h-1.5">
                  {kinds.map(e => {
                    const c = divStyle(e.division).fill
                    return <span key={e.id} className="w-1.5 h-1.5 rounded-full" style={e.isProspect || e.isPitching ? { border: `1.5px solid ${c}` } : { background: c }} />
                  })}
                </span>
              </>
            )
            return groups.has(d.ymd)
              ? <button key={d.ymd} type="button" onClick={() => jump(d.ymd)} aria-label={`${d.day}: ${groups.get(d.ymd).length} acara`} className="py-0.5 rounded-lg active:bg-gray-100">{num}</button>
              : <span key={d.ymd} className="py-0.5">{num}</span>
          })}
        </div>
      </div>

      {long.length > 0 && (
        <div>
          <button type="button" onClick={() => setOpenLong(o => !o)} aria-expanded={openLong} className="flex items-center gap-1 text-xs font-semibold text-gray-600 mb-1.5">
            Acara panjang ({long.length}) <span aria-hidden="true">{openLong ? '▴' : '▾'}</span>
          </button>
          {openLong && (
            <div className="card overflow-hidden divide-y divide-gray-100">
              {long.map(ev => (
                <EventLink key={ev.id} ev={ev} onProspect={onProspect} fill={false}>
                  <div className="flex items-center gap-2 px-3 py-2 text-[13px]">
                    <span className="self-stretch shrink-0" style={{ borderLeft: barBorder(ev).replace('4px', '3px') }} />
                    <span className="flex-1 min-w-0 truncate"><b className="font-semibold text-gray-900">{eventTitle(ev)}</b> {ev.clientName && <span className="text-gray-500">· {ev.clientName}</span>}</span>
                    <span className="shrink-0 text-xs text-gray-400">{fmtRange(ev.start, ev.end)}</span>
                  </div>
                </EventLink>
              ))}
            </div>
          )}
        </div>
      )}

      {keys.map(k => {
        const [, , dd] = k.split('-').map(Number)
        const dow = new Date(k + 'T00:00:00Z').getUTCDay()
        const list = groups.get(k) || []
        return (
          <div key={k} id={`agenda-${k}`} className="flex gap-3" style={{ scrollMarginTop: 'calc(env(safe-area-inset-top) + 4rem)' }}>
            <div className="w-9 shrink-0 text-center pt-1">
              <div className={`text-[11px] ${dow === 0 ? 'text-red-600' : 'text-gray-500'}`}>{DAYS_ID[dow]}</div>
              <div className={`text-lg font-bold leading-tight ${k === today ? 'text-brand' : 'text-gray-900'}`}>{dd}</div>
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              {list.length === 0
                ? <div className="rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-xs text-gray-400">Hari ini · tidak ada acara</div>
                : list.map(ev => <MobileEventCard key={ev.id} ev={ev} onProspect={onProspect} />)}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function CalendarPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [cursor, setCursor] = useState(() => { const t = todayWIB(); return { year: +t.slice(0, 4), month: +t.slice(5, 7) - 1 } })
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [modal, setModal] = useState(null) // null | { initial } 
  const [reload, setReload] = useState(0)
  const [view, setView] = useState('month') // 'month' | 'year'
  const [showLegend, setShowLegend] = useState(false)
  const [division, setDivision] = useState('ALL')
  const divisionSet = useRef(false)

  useEffect(() => { if (status === 'unauthenticated') router.push('/login') }, [status, router])
  useEffect(() => {
    if (status !== 'authenticated' || divisionSet.current) return
    divisionSet.current = true
    setDivision(defaultDivisionFor(session?.user))
  }, [status, session])
  useEffect(() => {
    if (status !== 'authenticated') return
    let alive = true
    setData(null); setErr('')
    fetch(view === 'year' ? `/api/calendar?year=${cursor.year}` : `/api/calendar?month=${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`)
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Gagal memuat'); return j })
      .then(j => alive && setData(j)).catch(e => alive && setErr(e.message))
    return () => { alive = false }
  }, [status, cursor.year, view === 'year' ? null : cursor.month, view, reload])

  // Filter divisi di sisi tampilan: data dari server tetap semua divisi
  const shown = useMemo(() => {
    if (!data) return null
    if (division === 'ALL') return data
    const keep = e => e.division === division
    return {
      ...data,
      events: (data.events || []).filter(keep),
      prospectMonth: (data.prospectMonth || []).filter(keep),
      staleProspects: (data.staleProspects || []).filter(keep),
      undatedCount: data.undatedByDivision ? (data.undatedByDivision[division] || 0) : data.undatedCount,
    }
  }, [data, division])
  const divisionLabel = division === 'ALL' ? '' : DIVISION_FILTERS.find(([k]) => k === division)[1]

  const grid = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor])
  const weeks = useMemo(() => layoutWeeks(grid, shown?.events || []), [grid, shown])
  const today = todayWIB()
  const monthEvents = useMemo(() => {
    const first = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-01`
    const last = grid.weeks.flatMap(w => w.days).filter(d => d.inMonth).at(-1).ymd
    return (shown?.events || []).filter(e => e.end >= first && e.start <= last)
  }, [shown, grid, cursor])

  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`
  const editor = !!data?.canEditProspects
  const onProspect = editor ? ev => setModal({ initial: ev }) : null
  const [fitRef, fitHeight] = useFitHeight(`${status}|${view}|${!!data}|${shown?.prospectMonth?.length}|${shown?.staleProspects?.length}`)
  // Tinggi satu lajur bar: sisa tinggi dibagi total lajur sebulan
  const totalLanes = weeks.reduce((s, w) => s + Math.max(1, w.laneCount), 0)
  const laneH = fitHeight ? Math.max(14, Math.min(34, Math.floor((fitHeight - 28 - weeks.length * 25) / totalLanes) - 2)) : 18
  const barText = laneH < 16 ? 'text-[10px]' : 'text-[11px]'
  const goToday = () => { const t = todayWIB(); setCursor({ year: +t.slice(0, 4), month: +t.slice(5, 7) - 1 }) }
  const shift = n => view === 'year' ? setCursor(c => ({ ...c, year: c.year + n })) : setCursor(c => { const m = c.month + n; return { year: c.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 } })

  async function download() {
    setDownloading(true)
    try {
      const { renderCalendarPng } = await import('@/lib/calendarImage')
      const blob = await renderCalendarPng({ year: cursor.year, month: cursor.month, weeks, prospectMonth: shown?.prospectMonth || [], divisionLabel })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `kalender-event-${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}${divisionLabel ? '-' + divisionLabel.toLowerCase() : ''}.png`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (e) { alert('Gagal membuat gambar: ' + e.message) }
    setDownloading(false)
  }

  if (status !== 'authenticated') {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center"><div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" /></div>
  }

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-3 space-y-2">
        {/* HP: judul bulan + panah satu baris, tombol lain di baris kedua */}
        <div className="sm:hidden space-y-2">
          <h1 className="sr-only">Kalender Event</h1>
          <div className="flex items-center justify-between gap-2">
            <div className="text-lg font-bold text-ink">{view === 'year' ? cursor.year : `${MONTHS_ID[cursor.month]} ${cursor.year}`}</div>
            <div className="flex gap-1.5">
              <button onClick={() => shift(-1)} className="btn-secondary w-9 h-9 p-0 flex items-center justify-center text-lg" aria-label="Sebelumnya">‹</button>
              <button onClick={() => shift(1)} className="btn-secondary w-9 h-9 p-0 flex items-center justify-center text-lg" aria-label="Berikutnya">›</button>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
              {[['month', 'Bulan'], ['year', '12 Bulan']].map(([k, l]) => (
                <button key={k} onClick={() => { if (k !== view) { setData(null); setView(k) } }} className={`px-2.5 py-1.5 rounded-md font-semibold ${view === k ? 'bg-ink text-white' : 'text-gray-600'}`}>{l}</button>
              ))}
            </div>
            <button onClick={goToday} className="btn-secondary text-xs px-2.5 py-1.5 whitespace-nowrap">Hari ini</button>
            {editor && <button onClick={() => setModal({ initial: null })} className="btn-secondary text-xs px-2.5 py-1.5 whitespace-nowrap">+ Potensi</button>}
            {view === 'month' && (
              <button onClick={download} disabled={!data || downloading} aria-label="Unduh gambar kalender" title="Unduh gambar" className="btn-secondary ml-auto w-9 h-9 p-0 flex items-center justify-center">
                {downloading
                  ? <span className="w-4 h-4 border-2 border-brand border-t-transparent rounded-full animate-spin" />
                  : <ArrowDownTrayIcon className="w-5 h-5" aria-hidden="true" />}
              </button>
            )}
          </div>
          <DivisionToggle value={division} onChange={setDivision} mobile />
        </div>

        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-gray-900">Kalender Event</h1>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
              {[['month', 'Bulan'], ['year', '12 Bulan']].map(([k, l]) => (
                <button key={k} onClick={() => { if (k !== view) { setData(null); setView(k) } }} className={`px-3 py-1 rounded-md font-semibold ${view === k ? 'bg-brand text-white' : 'text-gray-600'}`}>{l}</button>
              ))}
            </div>
            <DivisionToggle value={division} onChange={setDivision} />
            <button onClick={() => shift(-1)} className="btn-secondary px-3 py-1" aria-label="Sebelumnya">‹</button>
            <div className="flex-1 sm:flex-none sm:min-w-[9rem] text-center font-semibold text-gray-800">{view === 'year' ? cursor.year : `${MONTHS_ID[cursor.month]} ${cursor.year}`}</div>
            <button onClick={() => shift(1)} className="btn-secondary px-3 py-1" aria-label="Berikutnya">›</button>
            <button onClick={goToday} className="btn-secondary text-xs py-1 whitespace-nowrap">Hari ini</button>
            {editor && <button onClick={() => setModal({ initial: null })} className="btn-secondary text-xs py-1 whitespace-nowrap">+ Potensi</button>}
            {view === 'month' && <button onClick={download} disabled={!data || downloading} className="btn-primary text-xs py-1 whitespace-nowrap">{downloading ? 'Membuat…' : 'Unduh gambar'}</button>}
          </div>
        </div>

        <div className="hidden sm:flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
          <LegendItems />
          {shown?.undatedCount > 0 && <span className="sm:ml-auto text-amber-700">{shown.undatedCount} project belum punya tanggal acara (tidak tampil)</span>}
        </div>
        <div className="sm:hidden text-xs text-gray-600">
          <div className="flex items-center justify-between gap-2">
            <span className="text-amber-700">{shown?.undatedCount > 0 ? `${shown.undatedCount} project belum punya tanggal acara` : ''}</span>
            <button type="button" onClick={() => setShowLegend(v => !v)} aria-expanded={showLegend} className="shrink-0 font-semibold text-brand py-1">Keterangan warna {showLegend ? '▴' : '▾'}</button>
          </div>
          {showLegend && <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1"><LegendItems /></div>}
        </div>

        {err && <div className="card p-3 text-sm text-red-600">{err}</div>}

        {editor && shown?.staleProspects?.length > 0 && (
          <details className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5">
            <summary className="text-xs font-semibold text-red-700 cursor-pointer">{shown.staleProspects.length} potensi sudah lewat waktunya, klik untuk tindak lanjut</summary>
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {shown.staleProspects.map(p => (
                <button key={p.id} onClick={() => setModal({ initial: p })} className="text-xs rounded-md border border-red-200 bg-white px-2 py-1 text-gray-700 hover:bg-red-100">
                  <b>{p.clientName}</b> · {p.projectName} <span className="text-gray-400">({p.monthKey ? monthLabel(p.monthKey) : fmtRange(p.start, p.end)})</span>
                </button>
              ))}
            </div>
          </details>
        )}

        {view === 'month' && shown?.prospectMonth?.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-gray-600">Potensi, tanggal belum pasti:</span>
            {shown.prospectMonth.map(ev => (
              <EventBox key={ev.id} ev={ev} onProspect={onProspect} className="px-2 py-0.5">
                <div className="text-[11px]"><b>{ev.clientName}</b> · {ev.projectName}</div>
              </EventBox>
            ))}
          </div>
        )}

        {view === 'year' && (
          <div ref={fitRef} key="year" className="md:overflow-auto" style={{ height: fitHeight && typeof window !== 'undefined' && window.innerWidth >= 768 ? Math.max(480, fitHeight) : undefined }}>
            {!data && !err && <div className="card p-10 text-center text-sm text-gray-400">Memuat…</div>}
            {data && <YearView year={cursor.year} events={shown.events} prospectMonth={shown.prospectMonth || []} today={today}
              onPickMonth={m => { setData(null); setCursor(c => ({ ...c, month: m })); setView('month') }} />}
          </div>
        )}

        {/* Desktop: grid bulan */}
        {view === 'month' && (
        <div ref={fitRef} key="month" className="hidden sm:block card overflow-hidden">
          <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
            {DAYS_ID.map((d, i) => <div key={d} className={`px-2 py-1 text-xs font-semibold ${i === 0 ? 'text-red-600' : 'text-gray-600'}`}>{d}</div>)}
          </div>
          {!data && !err && <div className="p-10 text-center text-sm text-gray-400">Memuat…</div>}
          {data && weeks.map((w, wi) => (
            <div key={wi} className="relative border-b border-gray-200 last:border-b-0">
              <div className="absolute inset-0 grid grid-cols-7 pointer-events-none">
                {w.days.map(d => <div key={d.ymd} className={`border-r border-gray-100 last:border-r-0 ${d.inMonth ? '' : 'bg-gray-50'}`} />)}
              </div>
              <div className="relative grid grid-cols-7 h-5">
                {w.days.map((d, i) => (
                  <div key={d.ymd} className="px-1.5 pt-0.5 text-[11px] leading-none">
                    <span className={`inline-flex items-center justify-center min-w-[1.125rem] h-[1.125rem] rounded-full font-semibold ${d.ymd === today ? 'bg-brand text-white' : !d.inMonth ? 'text-gray-300' : i === 0 ? 'text-red-600' : 'text-gray-700'}`}>{d.day}</span>
                  </div>
                ))}
              </div>
              <div className="relative grid grid-cols-7 gap-y-0.5 px-0.5 pb-1" style={{ gridTemplateRows: `repeat(${Math.max(1, w.laneCount)}, ${laneH}px)` }}>
                {w.bars.map(b => (
                  <div key={b.ev.id + wi} className="px-0.5 min-w-0 min-h-0" style={{ gridColumn: `${b.startCol + 1} / ${b.endCol + 2}`, gridRow: b.lane + 1 }}>
                    <EventBox ev={b.ev} onProspect={onProspect} className={`h-full px-1.5 overflow-hidden flex items-center gap-1 ${b.contL ? 'rounded-l-none' : ''} ${b.contR ? 'rounded-r-none' : ''}`}>
                      <div className={`${barText} leading-none truncate flex-1 min-w-0`}>
                        {b.contL && '‹ '}{b.ev.clientName && <><b className="uppercase">{b.ev.clientName}</b> · </>}{eventTitle(b.ev)}{b.contR && ' ›'}
                      </div>
                      {b.endCol > b.startCol && <Tags ev={b.ev} small />}
                    </EventBox>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        )}

        {/* Mobile: daftar agenda */}
        {view === 'month' && <div className="sm:hidden">
          {!data && !err && <div className="card p-6 text-center text-sm text-gray-400">Memuat…</div>}
          {data && <MobileMonth grid={grid} events={monthEvents} today={today} onProspect={onProspect} />}
          {data && monthEvents.length === 0 && !shown.prospectMonth?.length && <div className="card p-6 mt-3 text-center text-sm text-gray-400">Belum ada acara{divisionLabel ? ` ${divisionLabel}` : ''} di bulan ini.</div>}
        </div>}

        {view === 'month' && data && monthEvents.length === 0 && !shown.prospectMonth?.length && (
          <div className="hidden sm:block text-center text-sm text-gray-400">Belum ada acara{divisionLabel ? ` ${divisionLabel}` : ''} di bulan ini.</div>
        )}
      </main>
      {modal && <ProspectModal initial={modal.initial} defaultMonth={monthKey} defaultDivision={division === 'ALL' ? '' : division} onClose={() => setModal(null)} onSaved={() => { setModal(null); setReload(x => x + 1) }} />}
    </div>
  )
}
