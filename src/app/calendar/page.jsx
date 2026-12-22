'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import Navbar from '@/components/Navbar'
import ClientPicker from '@/components/ClientPicker'
import DialogKeyboard from '@/components/DialogKeyboard'
import { PageHeading } from '@/components/MyTasksLayout'
import { Legend, LooseEvents, MobileAgenda, MobileStrip, MonthView, YearView, fmtRange } from '@/components/CalendarViews'
import { MONTHS_ID, monthGrid, layoutWeeks, monthLabel, isLongEvent } from '@/lib/eventCalendar'

const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
// Pilihan divisi. Awalnya mengikuti divisi pengguna (seperti Projects dan Workload);
// Owner, tim Finance, direktur Finance/HRGA, Creative, dan lainnya mulai dari Semua.
const DIVISION_FILTERS = [['ALL', 'Semua'], ['EVENT', 'EO'], ['PH', 'PH']]
function defaultDivisionFor(user) {
  if (!user) return 'ALL'
  if (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role)) return 'ALL'
  if (user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA') return 'ALL'
  return user.divisi === 'EVENT' || user.divisi === 'PH' ? user.divisi : 'ALL'
}

const VIEWS = [['month', 'Bulan'], ['year', '12 Bulan']]

function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-1 gap-1 rounded-xl bg-gray-100 p-1 sm:flex-none">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={clsx('min-h-[44px] flex-1 whitespace-nowrap rounded-lg px-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-[34px] sm:px-3.5',
            value === key ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-600 hover:text-gray-900')}>
          {text}
        </button>
      ))}
    </div>
  )
}

function NavButton({ label, onClick, children }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-brand-200 bg-white px-2.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-[38px] sm:min-w-[38px]">
      {children}
    </button>
  )
}

function summary({ events, prospects, undated, year, divisionLabel }) {
  const pitching = events.filter(e => e.isPitching).length
  const potential = prospects.length + events.filter(e => e.isProspect).length
  const won = events.filter(e => !e.isPitching && !e.isProspect).length
  const parts = [won > 0 && `${won} jadwal acara`, pitching > 0 && `${pitching} pitching`, potential > 0 && `${potential} potensi`].filter(Boolean)
  const main = parts.length ? `${parts.join(', ')}.` : `Belum ada acara${divisionLabel ? ` ${divisionLabel}` : ''} di ${year ? `tahun ${year}` : 'bulan ini'}.`
  return undated > 0 ? `${main} ${undated} project tidak tampil karena belum punya tanggal acara.` : main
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
          <h2 className="text-lg font-bold text-ink">{editing ? 'Potensi Event' : 'Tambah Potensi Event'}</h2>
          <p className="text-[13px] text-gray-500">Klien baru sounding, project belum dibuat. Di kalender tampil dengan garis titik-titik.</p>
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
              <button type="button" key={k} onClick={() => set('dateMode', k)} className={`flex-1 min-h-[44px] text-[13px] rounded-xl border px-2 py-2 ${f.dateMode === k ? 'border-brand bg-brand-50 text-brand-700 font-semibold' : 'border-gray-200 text-gray-600'}`}>{l}</button>
            ))}
          </div>
          {f.dateMode === 'month'
            ? <input type="month" className="input" value={f.monthKey} onChange={e => set('monthKey', e.target.value)} required />
            : <div className="grid grid-cols-2 gap-3">
                <div><span className="text-[13px] text-gray-500">Mulai</span><input type="date" className="input" value={f.startDate} onChange={e => set('startDate', e.target.value)} required /></div>
                <div><span className="text-[13px] text-gray-500">Selesai (kosongkan bila 1 hari)</span><input type="date" className="input" value={f.endDate} min={f.startDate || undefined} onChange={e => set('endDate', e.target.value)} /></div>
              </div>}
        </div>
        <div>
          <label className="label">Catatan</label>
          <textarea aria-label="Catatan" className="input" rows={2} value={f.notes} onChange={e => set('notes', e.target.value)} placeholder="mis. pitching kira-kira Februari, kontak: Bu Rina" />
          <p className="text-[13px] text-gray-500 mt-1">Catatan terlihat oleh semua karyawan, jangan tulis nilai/budget.</p>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" disabled={busy} className="btn-primary min-h-[44px]">{busy ? 'Menyimpan…' : 'Simpan'}</button>
          {editing && <button type="button" disabled={busy} onClick={() => router.push(`/projects/new?prospect=${initial.prospectId}`)} className="btn-secondary min-h-[44px]">Jadikan project</button>}
          {editing && <button type="button" disabled={busy} onClick={cancelProspect} className="btn-secondary min-h-[44px] text-amber-700">Batal (klien tidak jadi)</button>}
          {editing && <button type="button" disabled={busy} onClick={remove} className="min-h-[44px] text-sm font-semibold text-red-700 px-2">Hapus</button>}
          <button type="button" onClick={onClose} className="min-h-[44px] text-sm font-semibold text-gray-600 px-2 ml-auto">Tutup</button>
        </div>
      </form>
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
  // Gambar unduhan memakai `weeks` lengkap; di layar, acara panjang ditulis sekali di atas grid
  const gridWeeks = useMemo(() => layoutWeeks(grid, (shown?.events || []).filter(e => !isLongEvent(e))), [grid, shown])
  const today = todayWIB()
  const monthEvents = useMemo(() => {
    const first = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-01`
    const last = grid.weeks.flatMap(w => w.days).filter(d => d.inMonth).at(-1).ymd
    return (shown?.events || []).filter(e => e.end >= first && e.start <= last)
  }, [shown, grid, cursor])

  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`
  const editor = !!data?.canEditProspects
  const onProspect = editor ? ev => setModal({ initial: ev }) : null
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

  const isYear = view === 'year'
  const visible = isYear ? shown?.events || [] : monthEvents
  const prospectMonth = shown?.prospectMonth || []
  const longEvents = monthEvents.filter(isLongEvent)
  const shortEvents = monthEvents.filter(e => !isLongEvent(e))
  const pickView = next => { if (next !== view) { setData(null); setView(next) } }

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 pb-5 pt-5 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <PageHeading title="Kalender Event">
            {err ? 'Jadwal belum bisa ditampilkan.' : !shown ? 'Memuat jadwal acara.' : summary({ events: visible, prospects: prospectMonth, undated: shown.undatedCount, year: isYear && cursor.year, divisionLabel })}
          </PageHeading>
          <div className="flex gap-2">
            {!isYear && <button type="button" onClick={download} disabled={!data || downloading} className="btn-secondary min-h-[44px] disabled:opacity-50 sm:min-h-[40px]">{downloading ? 'Membuat gambar' : 'Unduh gambar'}</button>}
            {editor && <button type="button" onClick={() => setModal({ initial: null })} className="btn-primary min-h-[44px] sm:min-h-[40px]">Tambah potensi</button>}
          </div>
        </div>

        {err && (
          <p role="alert" className="mt-4 flex flex-wrap items-center gap-x-3 text-sm font-medium text-red-700">
            {err}
            <button type="button" onClick={() => setReload(x => x + 1)} className="min-h-[44px] font-semibold text-brand-600 underline">Coba lagi</button>
          </p>
        )}

        {editor && shown?.staleProspects?.length > 0 && (
          <details className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 text-sm">
            <summary className="cursor-pointer py-2.5 font-semibold text-red-800">{shown.staleProspects.length} potensi sudah lewat waktunya. Buka untuk tindak lanjut.</summary>
            <div className="flex flex-wrap gap-2 pb-3">
              {shown.staleProspects.map(p => (
                <button type="button" key={p.id} onClick={() => setModal({ initial: p })} className="min-h-[44px] rounded-lg border border-red-200 bg-white px-3 py-1.5 text-left text-gray-900 transition-colors hover:bg-red-100 sm:min-h-0">
                  <span className="font-semibold">{p.projectName}</span>, {p.clientName}, {p.monthKey ? monthLabel(p.monthKey) : fmtRange(p.start, p.end)}
                </button>
              ))}
            </div>
          </details>
        )}

        <section aria-label="Kalender" className="card mt-4 overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 pb-3 pt-3.5 sm:px-5">
            <h2 aria-live="polite" className="mr-auto text-xl font-extrabold tracking-tight text-ink sm:order-2 sm:ml-1">{isYear ? cursor.year : <><span className="sm:hidden">{MONTHS_ID[cursor.month].slice(0, 3)}</span><span className="hidden sm:inline">{MONTHS_ID[cursor.month]}</span> {cursor.year}</>}</h2>
            <div className="flex gap-1.5 sm:order-1">
              <NavButton label={isYear ? 'Tahun sebelumnya' : 'Bulan sebelumnya'} onClick={() => shift(-1)}><ChevronLeftIcon className="h-4 w-4" aria-hidden="true" /></NavButton>
              <NavButton onClick={goToday}>Hari ini</NavButton>
              <NavButton label={isYear ? 'Tahun berikutnya' : 'Bulan berikutnya'} onClick={() => shift(1)}><ChevronRightIcon className="h-4 w-4" aria-hidden="true" /></NavButton>
            </div>
            <div className="flex w-full gap-2 sm:order-3 sm:w-auto">
              <Segmented label="Divisi" options={DIVISION_FILTERS} value={division} onChange={setDivision} />
              <Segmented label="Tampilan" options={VIEWS} value={view} onChange={pickView} />
            </div>
          </div>
          <Legend events={[...visible, ...prospectMonth]} showDivisions={division === 'ALL'} solid={isYear} />

          {isYear ? (
            <YearView year={cursor.year} events={visible} prospectMonth={prospectMonth} today={today} busy={!data && !err}
              onPickMonth={m => { setData(null); setCursor(c => ({ ...c, month: m })); setView('month') }} />
          ) : (
            <>
              <div className="sm:hidden"><MobileStrip grid={grid} events={shortEvents} today={today} /></div>
              <LooseEvents label="Acara panjang" events={longEvents} onProspect={onProspect} />
              <LooseEvents label="Tanggal belum pasti" events={prospectMonth} onProspect={onProspect} />
              <div className="hidden sm:block">
                <MonthView weeks={gridWeeks} today={today} busy={!data && !err} onProspect={onProspect}
                  fitKey={`${!!data}|${err}|${division}|${visible.length}|${longEvents.length}|${prospectMonth.length}|${shown?.staleProspects?.length}`} />
              </div>
              {data && <div className="sm:hidden"><MobileAgenda grid={grid} events={shortEvents} today={today} onProspect={onProspect} /></div>}
            </>
          )}
        </section>
      </main>
      {modal && <ProspectModal initial={modal.initial} defaultMonth={monthKey} defaultDivision={division === 'ALL' ? '' : division} onClose={() => setModal(null)} onSaved={() => { setModal(null); setReload(x => x + 1) }} />}
    </div>
  )
}
