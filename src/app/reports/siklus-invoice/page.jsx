'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'

const ROLES = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF']

function fmtDate(ymd) {
  if (!ymd) return '—'
  return new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' })
}

function Stat({ label, value, sub, tone = 'text-gray-900' }) {
  return (
    <div className="bg-white rounded-2xl px-4 py-3 border border-gray-100">
      <p className="text-[11px] text-gray-500 font-medium">{label}</p>
      <p className={`text-xl font-black mt-0.5 tabular-nums ${tone}`}>{value ?? '—'}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
    </div>
  )
}

export default function SiklusInvoicePage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [days, setDays] = useState(180)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && !ROLES.includes(session.user.role)) router.push('/my-tasks')
  }, [status, session, router])

  useEffect(() => {
    if (status !== 'authenticated') return
    setLoading(true); setError('')
    fetch(`/api/reports/invoice-cycle?days=${days}`)
      .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Gagal memuat'); return d })
      .then(setData).catch(e => { setData(null); setError(e.message) }).finally(() => setLoading(false))
  }, [status, days])

  const s = data?.summary

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1 text-sm">
              <Link href="/reports" className="text-gray-500 hover:text-gray-700">Laporan Kinerja</Link>
              <span className="text-gray-300">/</span>
              <span className="text-gray-700 font-medium">Siklus Invoice</span>
            </div>
            <h1 className="text-xl font-bold text-gray-900">Siklus Invoice</h1>
            <p className="text-sm text-gray-500 mt-0.5">Event selesai → invoice terbit → lunas. Otomatis dari data sistem.</p>
          </div>
          <select className="select text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>
            <option value={90}>Event 90 hari terakhir</option>
            <option value={180}>Event 180 hari terakhir</option>
            <option value={365}>Event 1 tahun terakhir</option>
          </select>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm">{error}</div>}
        {loading && <div className="bg-white rounded-2xl border border-gray-100 px-6 py-12 text-center text-sm text-gray-500 animate-pulse">Memuat…</div>}

        {!loading && data && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Stat label="Project / quotation" value={s.total} sub="event sudah selesai" />
              <Stat label="Median selesai → terbit" value={s.medianWorkDaysToIssue !== null ? `${s.medianWorkDaysToIssue} hari` : null} sub="hari kerja, invoice yang sudah terbit" />
              <Stat label="Belum terbit" value={s.pendingIssue} tone={s.pendingIssue ? 'text-orange-600' : 'text-gray-900'} sub={`${s.unpaid} terbit tapi belum lunas`} />
              <Stat label="Median terbit → lunas" value={s.medianCalendarDaysToPaid !== null ? `${s.medianCalendarDaysToPaid} hari` : null} sub="hari kalender" />
            </div>

            {s.reasons.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
                <p className="text-xs font-semibold text-gray-700 mb-2">Alasan tertunda (invoice yang belum lunas)</p>
                <div className="flex flex-wrap gap-2">
                  {s.reasons.map(r => (
                    <span key={r.reason} className="text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">{r.reason} · {r.count}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[760px]">
                  <thead><tr className="text-gray-500 border-b border-gray-100">
                    <th className="text-left px-4 py-2 font-medium">Project</th>
                    <th className="px-2 py-2 font-medium">Event selesai</th>
                    <th className="px-2 py-2 font-medium">Invoice terbit</th>
                    <th className="px-2 py-2 font-medium">Lunas</th>
                    <th className="px-2 py-2 font-medium">Selesai → terbit</th>
                    <th className="px-2 py-2 font-medium">Terbit → lunas</th>
                    <th className="text-left px-2 py-2 font-medium">Alasan tertunda</th>
                  </tr></thead>
                  <tbody>
                    {data.rows.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-500">Tidak ada project pada periode ini.</td></tr>
                    )}
                    {data.rows.map(r => (
                      <tr key={r.quotationId} className="border-b border-gray-50 text-center align-top">
                        <td className="text-left px-4 py-2">
                          {r.projectId
                            ? <Link href={`/projects/${r.projectId}`} className="font-semibold text-gray-900 hover:text-violet-700">{r.project}</Link>
                            : <span className="font-semibold text-gray-900">{r.project}</span>}
                          <span className="block text-[11px] text-gray-500">{r.clientName} · {r.quotationNumber}{r.isAddCost ? ' · add cost' : ''}</span>
                        </td>
                        <td className="py-2">{fmtDate(r.eventEnd)}</td>
                        <td className="py-2">{r.issuedAt ? fmtDate(r.issuedAt) : <span className="text-orange-600 font-semibold">Belum</span>}</td>
                        <td className="py-2">{r.paidAt ? fmtDate(r.paidAt) : (r.issuedAt ? <span className="text-gray-500">Belum</span> : '—')}</td>
                        <td className={`py-2 font-semibold ${r.issuePending ? 'text-orange-600' : r.workDaysToIssue > 5 ? 'text-red-600' : 'text-gray-800'}`}>
                          {r.workDaysToIssue !== null ? `${r.workDaysToIssue} hari${r.issuePending ? ' (berjalan)' : ''}` : '—'}
                        </td>
                        <td className="py-2">{r.calendarDaysToPaid !== null ? `${r.calendarDaysToPaid} hari` : '—'}</td>
                        <td className="text-left px-2 py-2 text-gray-700">
                          {r.reason ? <b>{r.reason}</b> : (r.paidAt ? '' : '—')}
                          {r.reasonNote && <span className="block text-gray-600">“{r.reasonNote}”</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <details className="bg-white rounded-2xl border border-gray-100 px-4 py-3 text-[11px] text-gray-600">
              <summary className="cursor-pointer select-none font-semibold text-gray-700">Cara membaca &amp; keterbatasan</summary>
              <ul className="mt-2 space-y-1 list-disc pl-4">
                <li>Satu baris = satu quotation WON (add cost dan sub-quotation tampil terpisah karena invoice-nya terpisah).</li>
                <li>Selesai → terbit dihitung dalam <b>hari kerja</b> (proses internal); terbit → lunas dalam <b>hari kalender</b> (mengikuti termin klien).</li>
                <li>Tanggal terbit memakai tanggal invoice yang diisi di sistem; jika kosong, tanggal invoice dibuat.</li>
                <li>Merah = lebih dari 5 hari kerja dari event selesai sampai invoice terbit (ambang awal, bisa disesuaikan).</li>
                <li>Alasan tertunda diambil dari update terakhir tugas invoice otomatis (status Terlambat/Hold/Bermasalah).</li>
              </ul>
            </details>
          </>
        )}
      </main>
    </div>
  )
}
