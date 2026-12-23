'use client'
import { useCallback, useEffect, useState } from 'react'
import DialogKeyboard from '@/components/DialogKeyboard'
import { STATUS_LABEL, STATUS_COLOR } from '@/components/SharingSessionCard'
import { monthGrid, addDaysYmd, MONTHS_ID, DAYS_ID } from '@/lib/eventCalendar'
import { calendarHoliday, isRedDate } from '@/lib/holidays'
import MonthHolidays from './MonthHolidays'

// Tanggal jadwal disimpan sebagai tanggal saja (00:00 UTC)
const ymdOfSession = s => s.scheduledDate.slice(0, 10)
const todayYmd = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
const longDate = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const firstName = name => (name || '').split(' ')[0]
const offNote = ymd => calendarHoliday(ymd) || (isRedDate(ymd) ? 'akhir pekan' : null)
const dayColor = (day, today) => !day.inMonth ? 'text-gray-300' : isRedDate(day.ymd) ? `text-red-700 ${day.ymd === today ? 'font-bold underline' : ''}` : day.ymd === today ? 'font-bold text-brand-700' : 'text-gray-600'

// Urutan giliran: belum pernah presentasi dulu, lalu yang paling lama
function rotation(users, sessions) {
  const today = todayYmd()
  return users.map(u => {
    const mine = sessions.filter(s => s.userId === u.id && s.status !== 'CANCELLED')
    const next = mine.filter(s => s.status === 'UPCOMING' && ymdOfSession(s) >= today).map(ymdOfSession).sort()[0] || null
    const last = mine.filter(s => s.status === 'DONE' || ymdOfSession(s) < today).map(ymdOfSession).sort().at(-1) || null
    return { ...u, next, last }
  }).sort((a, b) => (!!a.next - !!b.next) || (a.last || '').localeCompare(b.last || '') || a.name.localeCompare(b.name))
}

async function send(url, method, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Gagal menyimpan')
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <DialogKeyboard onClose={onClose} />
        <h3 className="font-semibold text-gray-800">{title}</h3>
        {children}
      </div>
    </div>
  )
}

function SessionForm({ initial, users, onClose, onSaved }) {
  const [f, setF] = useState({
    userId: initial.userId || '',
    scheduledDate: initial.scheduledDate ? ymdOfSession(initial) : initial.date || '',
    notes: initial.notes || '',
    status: initial.status || 'UPCOMING',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))

  async function run(action) {
    setBusy(true); setError('')
    try { await action(); onSaved() } catch (e) { setError(e.message); setBusy(false) }
  }
  const save = () => run(() => initial.id
    ? send(`/api/sharing-sessions/${initial.id}`, 'PATCH', f)
    : send('/api/sharing-sessions', 'POST', f))
  const remove = () => confirm('Hapus jadwal ini?') && run(() => send(`/api/sharing-sessions/${initial.id}`, 'DELETE'))

  return (
    <Modal title={initial.id ? 'Ubah Jadwal' : 'Jadwal Baru'} onClose={onClose}>
      <label className="block text-xs text-gray-500">Presenter
        <select className="select w-full text-sm mt-1" value={f.userId} onChange={e => set('userId', e.target.value)}>
          <option value="">Pilih anggota tim...</option>
          {users.map(u => <option key={u.id} value={u.id}>{u.name}{u.jobTitle ? ` (${u.jobTitle})` : ''}</option>)}
        </select>
      </label>
      <label className="block text-xs text-gray-500">Tanggal
        <input type="date" className="input w-full text-sm mt-1" value={f.scheduledDate} onChange={e => set('scheduledDate', e.target.value)} />
      </label>
      {f.scheduledDate && offNote(f.scheduledDate) && <p className="text-xs text-red-700">Tanggal ini libur: {offNote(f.scheduledDate)}</p>}
      <label className="block text-xs text-gray-500">Catatan HRD (opsional)
        <input className="input w-full text-sm mt-1" value={f.notes} onChange={e => set('notes', e.target.value)} />
      </label>
      {initial.id && (
        <label className="block text-xs text-gray-500">Status
          <select className="select w-full text-sm mt-1" value={f.status} onChange={e => set('status', e.target.value)}>
            {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-2 pt-1">
        <button onClick={save} disabled={busy || !f.userId || !f.scheduledDate} className="btn-primary text-sm px-4 py-2 disabled:opacity-40">{busy ? 'Menyimpan...' : 'Simpan'}</button>
        <button onClick={onClose} className="btn-outline text-sm px-4 py-2">Batal</button>
        {initial.id && <button onClick={remove} disabled={busy} className="ml-auto text-sm text-red-600">Hapus</button>}
      </div>
    </Modal>
  )
}

function AutoForm({ queue, onClose, onSaved }) {
  // Awalnya terpilih: semua yang belum dijadwalkan, kecuali Owner
  const [picked, setPicked] = useState(() => new Set(queue.filter(u => !u.next && u.role !== 'OWNER').map(u => u.id)))
  const [start, setStart] = useState('')
  const [weeks, setWeeks] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const preview = start
    ? queue.filter(u => picked.has(u.id)).map((u, i) => ({ userId: u.id, name: u.name, scheduledDate: addDaysYmd(start, i * weeks * 7) }))
    : []
  const toggle = id => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })

  async function save() {
    setBusy(true); setError('')
    try {
      await send('/api/sharing-sessions', 'POST', { items: preview.map(({ userId, scheduledDate }) => ({ userId, scheduledDate })) })
      onSaved()
    } catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <Modal title="Buat Giliran Otomatis" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-gray-500">Tanggal sesi pertama
          <input type="date" className="input w-full text-sm mt-1" value={start} onChange={e => setStart(e.target.value)} />
        </label>
        <label className="block text-xs text-gray-500">Frekuensi
          <select className="select w-full text-sm mt-1" value={weeks} onChange={e => setWeeks(Number(e.target.value))}>
            <option value={1}>Tiap minggu</option>
            <option value={2}>Tiap 2 minggu</option>
            <option value={4}>Tiap 4 minggu</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-gray-500">Peserta ({picked.size}), urut sesuai giliran</p>
      <div className="border border-gray-200 rounded-lg max-h-40 overflow-y-auto divide-y divide-gray-50">
        {queue.map(u => (
          <label key={u.id} className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700">
            <input type="checkbox" checked={picked.has(u.id)} onChange={() => toggle(u.id)} />
            {u.name}
          </label>
        ))}
      </div>
      {preview.length > 0 && (
        <div className="bg-brand-50 rounded-lg p-3 text-xs text-gray-700 max-h-40 overflow-y-auto space-y-1">
          {preview.map(p => (
            <p key={p.userId}>
              {longDate(p.scheduledDate)}: <b>{p.name}</b>
              {offNote(p.scheduledDate) && <span className="text-red-700"> (libur: {offNote(p.scheduledDate)})</span>}
            </p>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={busy || !preview.length} className="btn-primary text-sm px-4 py-2 disabled:opacity-40">{busy ? 'Menyimpan...' : `Simpan ${preview.length} jadwal`}</button>
        <button onClick={onClose} className="btn-outline text-sm px-4 py-2">Batal</button>
      </div>
    </Modal>
  )
}

export default function SharingCalendar({ canManage }) {
  const [sessions, setSessions] = useState([])
  const [users, setUsers] = useState([])
  const [month, setMonth] = useState(() => todayYmd().slice(0, 7))
  const [form, setForm] = useState(null)
  const [auto, setAuto] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    fetch('/api/sharing-sessions').then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { setSessions(d); setError('') })
      .catch(() => setError('Jadwal gagal dimuat'))
  }, [])

  useEffect(() => {
    load()
    if (canManage) fetch('/api/team').then(r => r.ok ? r.json() : []).then(d => setUsers([...d].sort((a, b) => a.name.localeCompare(b.name))))
  }, [load, canManage])

  const [y, m] = month.split('-').map(Number)
  const grid = monthGrid(y, m - 1)
  const shift = n => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7))
  const inMonth = sessions.filter(s => ymdOfSession(s).startsWith(month))
  const queue = rotation(users, sessions)
  const today = todayYmd()
  const saved = () => { setForm(null); setAuto(false); load() }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-700">Jadwal Sharing Session</h2>
        {canManage && (
          <div className="flex gap-2">
            <button onClick={() => setForm({})} className="btn-primary text-xs px-3 py-1.5">+ Jadwalkan</button>
            <button onClick={() => setAuto(true)} className="btn-outline text-xs px-3 py-1.5">Giliran otomatis</button>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100">
          <button aria-label="Bulan sebelumnya" onClick={() => shift(-1)} className="px-3 py-1 text-gray-500">‹</button>
          <p className="text-sm font-semibold text-gray-800">{MONTHS_ID[m - 1]} {y}</p>
          <button aria-label="Bulan berikutnya" onClick={() => shift(1)} className="px-3 py-1 text-gray-500">›</button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-gray-400 border-b border-gray-100">
          {DAYS_ID.map((d, i) => <div key={d} className={`py-1 ${i === 0 || i === 6 ? 'text-red-700' : ''}`}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {grid.weeks.flatMap(w => w.days).map(day => {
            const items = sessions.filter(s => ymdOfSession(s) === day.ymd && s.status !== 'CANCELLED')
            return (
              <div key={day.ymd} className={`min-h-[3.75rem] min-w-0 border-b border-r border-gray-50 p-0.5 ${day.inMonth ? '' : 'bg-gray-50/60'}`}>
                {canManage
                  ? <button aria-label={`Jadwalkan ${longDate(day.ymd)}`} onClick={() => setForm({ date: day.ymd })}
                      title={calendarHoliday(day.ymd) || undefined} className={`w-full text-left text-xs px-1 rounded hover:bg-brand-50 ${dayColor(day, today)}`}>{day.day}</button>
                  : <p title={calendarHoliday(day.ymd) || undefined} className={`text-xs px-1 ${dayColor(day, today)}`}>{day.day}</p>}
                {day.inMonth && calendarHoliday(day.ymd) && <p className="hidden truncate px-1 text-[11px] leading-tight text-red-700 sm:block">{calendarHoliday(day.ymd)}</p>}
                {items.map(s => {
                  const cls = `block w-full truncate text-left text-[11px] leading-tight px-1 py-0.5 mt-0.5 rounded border ${STATUS_COLOR[s.status]}`
                  return canManage
                    ? <button key={s.id} onClick={() => setForm(s)} className={cls}>{firstName(s.user?.name)}</button>
                    : <span key={s.id} className={cls}>{firstName(s.user?.name)}</span>
                })}
              </div>
            )
          })}
        </div>
        <MonthHolidays days={grid.weeks.flatMap(w => w.days)} className="space-y-0.5 px-3 py-2" />
      </div>

      {inMonth.length === 0
        ? <p className="text-center py-4 text-sm text-gray-400">Tidak ada jadwal di bulan ini</p>
        : (
          <div className="space-y-2">
            {inMonth.map(s => (
              <div key={s.id} className="bg-white border border-gray-200 rounded-xl p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800">{s.user?.name}</p>
                  <p className="text-xs text-gray-500">{longDate(ymdOfSession(s))}</p>
                  {s.topic && <p className="text-xs text-gray-600 mt-0.5">{s.topic}</p>}
                  {s.notes && <p className="text-xs text-gray-400 mt-0.5">{s.notes}</p>}
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full border shrink-0 ${STATUS_COLOR[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                {canManage && <button onClick={() => setForm(s)} className="text-xs text-brand-600 underline shrink-0">Ubah</button>}
              </div>
            ))}
          </div>
        )}

      {canManage && queue.length > 0 && (
        <details className="bg-white border border-gray-200 rounded-xl">
          <summary className="px-4 py-3 text-sm font-semibold text-gray-700 cursor-pointer">Urutan giliran</summary>
          <ol className="px-4 pb-3 divide-y divide-gray-50">
            {queue.map((u, i) => (
              <li key={u.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-800">{i + 1}. {u.name}</span>
                <span className="text-xs text-gray-400 text-right">
                  {u.next ? `Dijadwalkan ${longDate(u.next)}` : u.last ? `Terakhir ${longDate(u.last)}` : 'Belum pernah'}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}

      {form && <SessionForm initial={form} users={users} onClose={() => setForm(null)} onSaved={saved} />}
      {auto && <AutoForm queue={queue} onClose={() => setAuto(false)} onSaved={saved} />}
    </div>
  )
}
