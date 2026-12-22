'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import Navbar from '@/components/Navbar'
import BriefingRekapDay from '@/components/BriefingRekapDay'
import JaasQuota, { quotaAlert } from '@/components/JaasQuota'
import { PageHeading } from '@/components/MyTasksLayout'
import { BackLink } from '@/components/RoomCard'
import { dayWIB } from '@/lib/meetingTime'

export const dynamic = 'force-dynamic'

const DAY_MS = 24 * 3600 * 1000

function periods() {
  const now = Date.now()
  const today = dayWIB(now)
  return [
    { label: 'Hari ini', from: today, to: today },
    { label: '7 hari terakhir', from: dayWIB(now - 6 * DAY_MS), to: today },
    { label: 'Bulan ini', from: `${today.slice(0, 7)}-01`, to: today },
  ]
}

function patchExcuse(data, date, userId, excuse) {
  if (!data) return data
  return {
    ...data,
    days: data.days.map(day => day.date !== date ? day : {
      ...day,
      rows: day.rows.map(r => (r.userId === userId ? { ...r, excuse } : r)),
    }),
  }
}

export default function BriefingRekapPage() {
  const { status: authStatus } = useSession()
  const router = useRouter()
  const [range, setRange] = useState(() => { const t = dayWIB(Date.now()); return { from: t, to: t } })
  const [data, setData] = useState(null)
  const [error, setError] = useState(null) // { message, forbidden }
  const [loading, setLoading] = useState(true)
  const requestRef = useRef(0)
  const { from, to } = range

  useEffect(() => {
    if (authStatus === 'unauthenticated') router.push('/login')
  }, [authStatus, router])

  const load = useCallback(async () => {
    if (!from || !to) return
    const request = ++requestRef.current // jawaban lama diabaikan bila tanggal sudah diganti lagi
    setLoading(true)
    setError(null)
    try {
      const r = await fetch(`/api/briefing/rekap?from=${from}&to=${to}`)
      const d = r.ok ? await r.json() : null
      if (request !== requestRef.current) return
      setData(d)
      if (r.status === 403) setError({ message: 'Rekap hanya untuk Direksi, HRD, dan Finance.', forbidden: true })
      else if (!r.ok) setError({ message: 'Rekap gagal dimuat.' })
    } catch {
      if (request !== requestRef.current) return
      setData(null)
      setError({ message: 'Rekap gagal dimuat. Cek koneksi internet lalu coba lagi.' })
    }
    setLoading(false)
  }, [from, to])

  useEffect(() => { if (authStatus === 'authenticated') load() }, [authStatus, load])

  if (authStatus !== 'authenticated') return null

  const quota = data?.jaas && <JaasQuota q={data.jaas} />
  const alertQuota = !!data?.jaas && quotaAlert(data.jaas)
  const days = data ? [...data.days].reverse() : []

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
        <BackLink href="/briefing">Morning Briefing</BackLink>
        <div className="mt-2">
          <PageHeading title="Rekap Kehadiran Briefing">Dicatat otomatis saat masuk ruang briefing di aplikasi. Jam dalam WIB.</PageHeading>
        </div>

        {!error?.forbidden && <Filter range={range} onChange={setRange} />}

        <div className="mt-6 space-y-6">
          {error && (
            <p role="alert" className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-red-700">
              {error.message}
              {!error.forbidden && <button type="button" onClick={load} className="min-h-[44px] font-semibold text-brand-600 underline">Coba lagi</button>}
            </p>
          )}
          {alertQuota && quota}
          {loading && <p role="status" className="text-sm text-gray-600">Memuat rekap…</p>}
          {data && !loading && days.length === 0 && (
            <p className="card px-4 py-6 text-sm text-gray-600 sm:px-5">Belum ada yang masuk briefing di aplikasi pada tanggal ini. Pilih tanggal lain untuk melihat rekapnya.</p>
          )}
          {data && !loading && days.map(day => (
            <BriefingRekapDay key={day.date} day={day} canEdit={!!data.canEditExcuse}
              onSaved={(date, userId, excuse) => setData(d => patchExcuse(d, date, userId, excuse))} />
          ))}
          {!alertQuota && quota}
        </div>
      </main>
    </div>
  )
}

function Filter({ range, onChange }) {
  const { from, to } = range
  return (
    <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Periode">
        {periods().map(p => {
          const active = p.from === from && p.to === to
          return (
            <button key={p.label} type="button" aria-pressed={active} onClick={() => onChange({ from: p.from, to: p.to })}
              className={clsx('min-h-[44px] rounded-xl border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                active ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-200 bg-white text-gray-700 hover:bg-brand-50')}>
              {p.label}
            </button>
          )
        })}
      </div>
      <div className="grid w-full grid-cols-2 gap-3 sm:w-auto">
        <div>
          <label className="label" htmlFor="r-from">Dari</label>
          <input id="r-from" type="date" value={from} onChange={e => onChange({ from: e.target.value, to })} className="input min-h-[44px]" />
        </div>
        <div>
          <label className="label" htmlFor="r-to">Sampai</label>
          <input id="r-to" type="date" value={to} onChange={e => onChange({ from, to: e.target.value })} className="input min-h-[44px]" />
        </div>
      </div>
      <a href={`/api/briefing/rekap/export?from=${from}&to=${to}`} className="btn-secondary inline-flex min-h-[44px] items-center sm:ml-auto">Unduh Excel</a>
    </div>
  )
}
