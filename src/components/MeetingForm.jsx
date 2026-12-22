'use client'
import { useState } from 'react'
import MeetingPeoplePicker from '@/components/MeetingPeoplePicker'
import { DURATIONS, dayWIB, durationLabel } from '@/lib/meetingTime'

const field = 'min-h-[44px]'

export default function MeetingForm({ onCancel, onCreated }) {
  const today = dayWIB(Date.now())
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')
  const [durationMin, setDurationMin] = useState(60)
  const [presentasi, setPresentasi] = useState(false)
  const [people, setPeople] = useState({ userIds: [], divisi: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const r = await fetch('/api/meetings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, date, time, durationMin, presentasi, ...people }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Meeting belum tersimpan. Coba lagi sebentar.')
      onCreated()
    } catch (err) {
      setError(err instanceof TypeError ? 'Meeting belum tersimpan. Cek koneksi internet lalu coba lagi.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby="judul-form" className="card overflow-hidden">
      <h2 id="judul-form" className="px-4 pt-4 text-lg font-bold text-ink sm:px-5 sm:pt-5">Meeting baru</h2>
      <div className="grid gap-x-10 gap-y-6 px-4 py-4 sm:px-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div>
            <label className="label" htmlFor="m-title">Judul</label>
            <input id="m-title" autoFocus className={`input ${field}`} value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="Contoh: Koordinasi event Daikin" required />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="label" htmlFor="m-date">Tanggal</label>
              <input id="m-date" type="date" min={today} className={`input ${field}`} value={date} onChange={e => setDate(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="m-time">Jam mulai (WIB)</label>
              <input id="m-time" type="time" className={`input ${field}`} value={time} onChange={e => setTime(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="m-dur">Durasi</label>
              <select id="m-dur" className={`select ${field}`} value={durationMin} onChange={e => setDurationMin(Number(e.target.value))}>
                {DURATIONS.map(d => <option key={d} value={d}>{durationLabel(d)}</option>)}
              </select>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 border-t border-gray-200 pt-4">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={presentasi} onChange={e => setPresentasi(e.target.checked)} />
            <span>
              <span className="block text-sm font-semibold text-ink">Tampilkan Mode Presentasi</span>
              <span className="mt-0.5 block text-[13px] leading-5 text-gray-600">Papan progres pekerjaan per tahap project, seperti di Morning Briefing. Dipimpin Direksi, PM, atau Producer.</span>
            </span>
          </label>
        </div>
        <MeetingPeoplePicker value={people} onChange={setPeople} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 px-4 py-3.5 sm:px-5">
        <button type="submit" disabled={busy} className={`btn-primary ${field}`}>{busy ? 'Menyimpan…' : 'Simpan dan undang'}</button>
        <button type="button" onClick={onCancel} disabled={busy} className={`btn-secondary ${field}`}>Batal</button>
        {error && <p role="alert" className="basis-full text-sm font-medium text-red-700 sm:basis-auto sm:pl-2">{error}</p>}
      </div>
    </form>
  )
}
