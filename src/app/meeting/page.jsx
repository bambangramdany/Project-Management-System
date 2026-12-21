'use client'
import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import MeetingPeoplePicker from '@/components/MeetingPeoplePicker'

export const dynamic = 'force-dynamic'

const DURATIONS = [30, 60, 90, 120]
function todayWIB() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

function formatWhen(iso) {
  const d = new Date(iso)
  const day = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  return `${day}, ${time} WIB`
}

function durationLabel(min) {
  if (min < 60) return `${min} menit`
  return min % 60 ? `${Math.floor(min / 60)} jam ${min % 60} menit` : `${min / 60} jam`
}

export default function MeetingPage() {
  const { status: authStatus } = useSession()
  const router = useRouter()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    if (authStatus === 'unauthenticated') router.push('/login')
  }, [authStatus, router])

  const load = useCallback(async () => {
    setError('')
    try {
      const r = await fetch('/api/meetings')
      if (!r.ok) throw new Error()
      setData(await r.json())
    } catch {
      setError('Daftar meeting gagal dimuat. Coba muat ulang halaman.')
    }
  }, [])

  useEffect(() => { if (authStatus === 'authenticated') load() }, [authStatus, load])

  if (authStatus !== 'authenticated') return null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <h1 className="text-xl font-bold text-gray-900">Meeting</h1>

        <Link href="/briefing" className="card flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900">Morning Briefing WTM</p>
            <p className="mt-0.5 text-xs text-gray-500">Setiap hari kerja pukul 08.00 WIB</p>
          </div>
          <span className="shrink-0 rounded-xl bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white">Buka</span>
        </Link>

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-gray-800">Meeting lain</h2>
            {data?.canCreate && !showForm && (
              <button type="button" onClick={() => setShowForm(true)} className="btn-primary">Buat meeting</button>
            )}
          </div>

          {showForm && <CreateForm onCancel={() => setShowForm(false)} onCreated={() => { setShowForm(false); load() }} />}

          {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          {!data && !error && <p className="text-center text-sm text-gray-500">Memuat…</p>}
          {data && data.meetings.length === 0 && (
            <p className="card p-4 text-sm text-gray-500">
              Belum ada meeting lain untukmu hari ini atau ke depan.
            </p>
          )}
          {data?.meetings.map(m => (
            <Link key={m.id} href={`/meeting/${m.id}`} className="card flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-gray-900">{m.title}</p>
                <p className="mt-0.5 text-xs text-gray-500">{formatWhen(m.startAt)} · {durationLabel(m.durationMin)}{m.presentasi ? ' · Mode Presentasi' : ''}</p>
                <p className="mt-0.5 text-xs text-gray-500">{m.participantCount} peserta · dibuat {m.isCreator ? 'kamu' : m.createdByName}</p>
              </div>
              {m.open
                ? <span className="shrink-0 rounded-xl bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white">Masuk</span>
                : <span className="shrink-0 text-xs font-semibold text-gray-400">Belum dibuka</span>}
            </Link>
          ))}
        </section>
      </main>
    </div>
  )
}

function CreateForm({ onCancel, onCreated }) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayWIB())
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
      if (!r.ok) throw new Error(d.error || 'Gagal membuat meeting.')
      onCreated()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      <div>
        <label className="label" htmlFor="m-title">Judul</label>
        <input id="m-title" className="input" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="Contoh: Koordinasi event Daikin" required />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-3 sm:col-span-1">
          <label className="label" htmlFor="m-date">Tanggal</label>
          <input id="m-date" type="date" className="input" value={date} onChange={e => setDate(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="m-time">Jam (WIB)</label>
          <input id="m-time" type="time" className="input" value={time} onChange={e => setTime(e.target.value)} required />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="m-dur">Durasi</label>
          <select id="m-dur" className="select" value={durationMin} onChange={e => setDurationMin(Number(e.target.value))}>
            {DURATIONS.map(d => <option key={d} value={d}>{durationLabel(d)}</option>)}
          </select>
        </div>
      </div>

      <label className="flex items-start gap-2 rounded-xl border border-gray-200 bg-white p-3">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={presentasi} onChange={e => setPresentasi(e.target.checked)} />
        <span>
          <span className="block text-sm font-semibold text-gray-800">Tampilkan Mode Presentasi</span>
          <span className="block text-xs text-gray-600">Papan progres pekerjaan per tahap project, seperti di Morning Briefing. Dipimpin Direksi, PM, atau Producer.</span>
        </span>
      </label>

      <MeetingPeoplePicker value={people} onChange={setPeople} />

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Menyimpan…' : 'Simpan meeting'}</button>
        <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary">Batal</button>
      </div>
    </form>
  )
}
