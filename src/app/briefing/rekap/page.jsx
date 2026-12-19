'use client'
import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'

export const dynamic = 'force-dynamic'

function todayWIB() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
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
      if (r.status === 403) throw new Error('Rekap hanya untuk Direksi dan HRD.')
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
                  {day.hadir.map(h => (
                    <tr key={h.userId} className="border-t">
                      <td className="px-4 py-2 font-medium text-gray-800">{h.name}</td>
                      <td className="px-2 py-2 tabular-nums">{h.joinTime}</td>
                      <td className="px-2 py-2 tabular-nums">{h.leaveTime}</td>
                      <td className="px-2 py-2 tabular-nums">{h.minutes}</td>
                      <td className="px-4 py-2 text-gray-600">{h.devices}{h.sessions > 1 ? ` · masuk ${h.sessions}x` : ''}</td>
                    </tr>
                  ))}
                  {day.tidakHadir.map(t => (
                    <tr key={t.userId} className="border-t bg-red-50/40">
                      <td className="px-4 py-2 text-gray-700">{t.name}</td>
                      <td colSpan={4} className="px-2 py-2 text-xs font-semibold text-red-700">Tidak hadir</td>
                    </tr>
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
