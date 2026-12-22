'use client'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'

export const dynamic = 'force-dynamic'

function todayWIB() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

const DIV_LABEL = { EVENT: 'Event', PH: 'PH', MARKETING: 'Marketing', FINANCE_HRGA: 'Finance & HRGA', CREATIVE: 'Creative' }

// Baris sudah urut per divisi lalu jabatan dari server; di sini hanya dipotong per divisi
function groupByDivisi(rows = []) {
  const groups = []
  for (const r of rows) {
    const key = r.divisi || ''
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.rows.push(r)
    else groups.push({ key, label: DIV_LABEL[key] || 'Tanpa divisi', rows: [r] })
  }
  return groups
}

// Perkiraan kuota JaaS paket gratis (25 perangkat per bulan), dari lib/jaasUsage.js
function JaasQuota({ q }) {
  const over = q.devices >= q.limit
  const near = !over && q.devices >= q.limit - 5
  const pct = Math.min(100, Math.round((q.devices / q.limit) * 100))
  const [y, m] = q.month.split('-').map(Number)
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const since = q.since ? new Date(q.since).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : null
  const bar = over ? 'bg-red-600' : near ? 'bg-amber-500' : 'bg-brand-600'
  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-gray-800">Perkiraan kuota meeting · {monthLabel}</p>
        <p className="text-sm text-gray-700">
          <span className={`text-lg font-bold tabular-nums ${over ? 'text-red-700' : near ? 'text-amber-700' : 'text-gray-900'}`}>{q.devices} / {q.limit}</span> perangkat
          <span className="text-gray-500"> · {q.people} orang</span>
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuemin={0} aria-valuemax={q.limit} aria-valuenow={q.devices}>
        <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      {over && <p className="mt-2 text-sm font-semibold text-red-700">Sudah mencapai batas 25 perangkat paket gratis JaaS bulan ini. Cek angka resminya di console JaaS.</p>}
      {near && <p className="mt-2 text-sm font-semibold text-amber-800">Sudah dekat batas 25 perangkat paket gratis JaaS bulan ini.</p>}
      <p className="mt-2 text-xs text-gray-500">
        Dihitung dari perangkat yang masuk Morning Briefing atau Meeting lain bulan ini. Satu orang terhitung lebih dari 1 kalau masuk dari HP dan laptop, atau dari browser berbeda.
        {' '}Angka resmi ada di console JaaS, menu Activity.{since ? ` Perkiraan ini mulai dicatat ${since}.` : ''}
      </p>
    </section>
  )
}

const EXCUSE_OPTIONS = [
  { value: '', label: 'Mangkir' },
  { value: 'EVENT', label: 'Event' },
  { value: 'SHOOTING', label: 'Shooting' },
  { value: 'SAKIT', label: 'Sakit' },
  { value: 'IZIN', label: 'Izin' },
  { value: 'LAINNYA', label: 'Lainnya' },
]
// Untuk yang hadir briefing: tanda bebas batas laporan sore 21:00
const AFTER_OPTIONS = [
  { value: '', label: 'Tanpa event/shooting' },
  { value: 'EVENT', label: 'Event hari ini' },
  { value: 'SHOOTING', label: 'Shooting hari ini' },
]
// Otomatis dari aplikasi HRD, hanya tampil sebagai pilihan bila memang itu statusnya
const AWAY_OPTION = { value: 'AWAY', label: 'Cuti/ganti hari' }
const excuseLabel = v => [...EXCUSE_OPTIONS, AWAY_OPTION].find(o => o.value === (v || ''))?.label || 'Mangkir'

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

// Status karyawan. Yang tidak hadir: HRD dan Owner bisa mengganti Mangkir ke Event, Shooting, dll.
// Yang hadir: bisa ditandai Event/Shooting bila berangkat setelah briefing.
function StatusCell({ row, date, canEdit, onSaved }) {
  const [status, setStatus] = useState(row.excuse?.status || '')
  const [note, setNote] = useState(row.excuse?.note || '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  async function save(nextStatus, nextNote) {
    setSaving(true)
    setErr('')
    try {
      const r = await fetch('/api/briefing/excuse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: row.userId, date, status: nextStatus || null, note: nextStatus ? nextNote : '' }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Gagal menyimpan')
      onSaved(d.excuse || null)
    } catch (e) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  const away = status === 'AWAY'
  const options = row.present ? AFTER_OPTIONS : away ? [AWAY_OPTION, ...EXCUSE_OPTIONS.filter(o => o.value)] : EXCUSE_OPTIONS

  if (!canEdit) {
    if (row.present && !row.excuse) return null
    return row.excuse
      ? <p className="text-xs font-semibold text-gray-700">{excuseLabel(row.excuse.status)}{row.excuse.note ? <span className="font-normal text-gray-500"> · {row.excuse.note}</span> : null}</p>
      : <p className="text-xs font-semibold text-red-700">Mangkir</p>
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={row.present ? `Event atau shooting setelah briefing, ${row.name}` : `Status ${row.name}`}
        value={status}
        disabled={saving}
        onChange={e => { setStatus(e.target.value); save(e.target.value, note) }}
        className={`rounded-lg border px-2 py-1 text-xs font-semibold ${status ? 'border-gray-300 text-gray-800' : row.present ? 'border-gray-200 text-gray-500' : 'border-red-200 text-red-700'}`}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {status && !away && (
        <input
          type="text"
          aria-label={`Catatan ${row.name}`}
          placeholder="Catatan (opsional)"
          maxLength={200}
          value={note}
          disabled={saving}
          onChange={e => setNote(e.target.value)}
          onBlur={() => { if (note !== (row.excuse?.note || '')) save(status, note) }}
          className={`${row.present ? 'w-full' : 'min-w-0 flex-1'} rounded-lg border border-gray-300 px-2 py-1 text-xs`}
        />
      )}
      {err && <p className="w-full text-xs text-red-700">{err}</p>}
    </div>
  )
}

function fmtDay(date) {
  return new Date(date + 'T00:00:00+07:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
}

export default function BriefingRekapPage() {
  const { status: authStatus } = useSession()
  const router = useRouter()
  const [from, setFrom] = useState(todayWIB())
  const [to, setTo] = useState(todayWIB())
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (authStatus === 'unauthenticated') router.push('/login')
  }, [authStatus, router])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const r = await fetch(`/api/briefing/rekap?from=${from}&to=${to}`)
      if (r.status === 403) throw new Error('Rekap hanya untuk Direksi, HRD, dan Finance.')
      if (!r.ok) throw new Error('Rekap gagal dimuat.')
      setData(await r.json())
    } catch (e) {
      setError(e.message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => { if (authStatus === 'authenticated') load() }, [authStatus, load])

  if (authStatus !== 'authenticated') return null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-gray-900">Rekap Kehadiran Briefing</h1>
            <p className="text-xs text-gray-500">Dari meeting briefing di app. Jam dalam WIB.</p>
          </div>
          <Link href="/briefing" className="text-sm font-semibold text-brand-700 hover:underline">Ke ruang briefing</Link>
        </div>

        <div className="card flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs font-semibold text-gray-600">
            Dari
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="input mt-1 block" />
          </label>
          <label className="text-xs font-semibold text-gray-600">
            Sampai
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className="input mt-1 block" />
          </label>
          <a
            href={`/api/briefing/rekap/export?from=${from}&to=${to}`}
            className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700">
            Unduh Excel
          </a>
        </div>

        {data?.jaas && <JaasQuota q={data.jaas} />}

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {loading && <p className="text-center text-sm text-gray-500">Memuat…</p>}

        {data && !loading && data.days.length === 0 && (
          <p className="card p-6 text-center text-sm text-gray-500">Belum ada yang masuk briefing di app pada tanggal ini.</p>
        )}

        {data && !loading && data.days.map(day => (
          <section key={day.date} className="card overflow-hidden">
            <div className="flex items-center justify-between border-b bg-gray-50 px-4 py-2">
              <p className="text-sm font-semibold text-gray-800">{fmtDay(day.date)}</p>
              <p className="text-xs text-gray-600">{day.hadir.length} hadir · {day.tidakHadir.length} tidak hadir</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="px-4 py-2 font-semibold">Nama</th>
                    <th className="px-2 py-2 font-semibold">Masuk</th>
                    <th className="px-2 py-2 font-semibold">Keluar</th>
                    <th className="px-2 py-2 font-semibold">Menit</th>
                    <th className="px-4 py-2 font-semibold">Perangkat</th>
                  </tr>
                </thead>
                <tbody>
                  {groupByDivisi(day.rows).map(g => (
                    <Fragment key={g.key || 'none'}>
                      <tr className="border-t bg-gray-100">
                        <th colSpan={5} scope="colgroup" className="px-4 py-1.5 text-left text-xs font-bold text-gray-700">
                          {g.label} <span className="font-normal text-gray-500">· {g.rows.filter(r => r.present).length}/{g.rows.length} hadir</span>
                        </th>
                      </tr>
                      {g.rows.map(r => r.present ? (
                        <tr key={r.userId} className="border-t">
                          <td className="px-4 py-2">
                            <p className="font-medium text-gray-800">{r.name}</p>
                            {r.jobTitle && <p className="text-xs text-gray-500">{r.jobTitle}</p>}
                            <div className="mt-1">
                              <StatusCell
                                row={r}
                                date={day.date}
                                canEdit={!!data.canEditExcuse}
                                onSaved={excuse => setData(d => patchExcuse(d, day.date, r.userId, excuse))}
                              />
                            </div>
                          </td>
                          <td className="px-2 py-2 tabular-nums">{r.joinTime}</td>
                          <td className="px-2 py-2 tabular-nums">{r.leaveTime}</td>
                          <td className="px-2 py-2 tabular-nums">{r.minutes}</td>
                          <td className="px-4 py-2 text-gray-600">{r.devices}{r.sessions > 1 ? ` · masuk ${r.sessions}x` : ''}</td>
                        </tr>
                      ) : (
                        <tr key={r.userId} className="border-t bg-red-50/40">
                          <td className="px-4 py-2">
                            <p className="text-gray-700">{r.name}</p>
                            {r.jobTitle && <p className="text-xs text-gray-500">{r.jobTitle}</p>}
                          </td>
                          <td colSpan={4} className="px-2 py-2">
                            <StatusCell
                              row={r}
                              date={day.date}
                              canEdit={!!data.canEditExcuse}
                              onSaved={excuse => setData(d => patchExcuse(d, day.date, r.userId, excuse))}
                            />
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </main>
    </div>
  )
}
