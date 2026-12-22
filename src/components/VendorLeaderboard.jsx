'use client'
import { useCallback, useEffect, useState } from 'react'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import LoadError from '@/components/LoadError'
import {
  VENDOR_COMPLETENESS, VENDOR_MONTHLY_TARGET, VENDOR_POINT_BASE, VENDOR_POINT_COMPLETE, VENDOR_POINT_MAX, VENDOR_POINT_RATING,
} from '@/lib/vendorScore'

const TOP = 3
const PERIODS = [{ key: 'month', label: 'Bulan ini' }, { key: 'all', label: 'Semua waktu' }]

const ROLE = { PROJECT_OFFICER: 'Project Officer', PRODUCTION: 'Production' }

const detail = (r, period) => [
  period === 'month' ? `${r.vendorCount} dari target ${VENDOR_MONTHLY_TARGET} vendor` : `${r.vendorCount} vendor`,
  r.vendorCount > 0 && `data ${r.completeness}% lengkap`,
  r.ratedCount > 0 && `${r.ratedCount} vendor dinilai`,
].filter(Boolean).join(' · ')

// Papan skor pengisi data vendor. `refreshKey` berubah setiap ada data vendor yang disimpan.
export default function VendorLeaderboard({ refreshKey, onAdd }) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [period, setPeriod] = useState('month')
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const res = await fetch('/api/vendors/leaderboard')
      if (!res.ok) throw new Error()
      setData(await res.json())
    } catch { setFailed(true) }
  }, [])

  useEffect(() => { load() }, [load, refreshKey])

  const rows = data?.[period] ?? []
  const mine = rows.find(r => r.userId === data?.me)
  const scored = rows.filter(r => r.score > 0)
  const shown = open ? rows : scored.slice(0, TOP)
  const monthLabel = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })

  return (
    <section aria-labelledby="skor-vendor-title" className="card mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 id="skor-vendor-title" className="text-sm font-bold text-gray-900">Paling Rajin Isi Vendor</h2>
          <p className="text-xs text-gray-500">
            Tim Project Officer dan Production, {period === 'month' ? monthLabel : 'sejak awal'}
            {mine?.rank && <span className="font-semibold text-brand-700"> · Kamu peringkat {mine.rank} dengan {mine.score} poin</span>}
          </p>
        </div>
        <div role="group" aria-label="Periode skor" className="flex h-11 sm:h-10 shrink-0 rounded-xl border border-brand-200 bg-white p-1">
          {PERIODS.map(p => (
            <button key={p.key} type="button" onClick={() => setPeriod(p.key)} aria-pressed={period === p.key}
              className={`whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${period === p.key ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-brand-50'}`}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {failed && !data ? (
        <LoadError what="skor pengisi data" onRetry={load} className="py-5" />
      ) : !data ? (
        <div role="status" aria-label="Memuat skor pengisi data" className="mx-5 mb-4 h-14 rounded-xl bg-gray-100 animate-pulse" />
      ) : <>
        {scored.length === 0 && <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4">
          <p className="text-sm text-gray-600">
            {period === 'month' ? 'Belum ada yang mengisi bulan ini. Vendor pertama langsung memimpin.' : 'Belum ada Project Officer atau Production yang mengisi.'}
          </p>
          <button type="button" onClick={onAdd} className="btn-secondary min-h-[44px]">Isi vendor pertama</button>
        </div>}
        {shown.length > 0 && <ol className={`border-t border-gray-100 ${open ? 'divide-y divide-gray-100' : 'divide-y divide-gray-100 md:grid md:grid-cols-3 md:divide-y-0 md:divide-x'}`}>
          {shown.map(r => {
            const isMe = r.userId === data.me
            return (
              <li key={r.userId} className={`flex items-center gap-3 px-5 py-3 ${isMe ? 'bg-brand-50' : ''}`}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${r.rank === 1 ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-700'}`}>
                  <span className="sr-only">Peringkat </span>{r.rank ?? '-'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-900">{r.name}{isMe && <span className="font-normal text-brand-700"> (kamu)</span>}</span>
                  <span className="block text-xs text-gray-500">{ROLE[r.role]} · {detail(r, period)}</span>
                  {(r.topScore || r.topCount) && (
                    <span className="block text-xs font-semibold text-brand-700">
                      {[r.topScore && 'Paling rajin', r.topCount && 'Paling banyak isi'].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right text-lg font-bold tabular-nums text-gray-900">
                  {r.score}<span className="text-xs font-normal text-gray-500"> poin</span>
                </span>
              </li>
            )
          })}
        </ol>}
      </>}

      {data && (
        <>
          {open && (
            <div className="border-t border-gray-100 bg-gray-50 px-5 py-3 text-xs text-gray-600 space-y-1">
              <p><span className="font-semibold text-gray-800">+{VENDOR_POINT_BASE} poin</span> untuk tiap vendor baru yang kamu input.</p>
              <p><span className="font-semibold text-gray-800">+{VENDOR_POINT_COMPLETE} poin</span> untuk tiap data yang terisi: {VENDOR_COMPLETENESS.map(c => c.label).join('; ')}. Satu vendor lengkap bernilai {VENDOR_POINT_MAX} poin.</p>
              <p><span className="font-semibold text-gray-800">+{VENDOR_POINT_RATING} poin</span> untuk tiap vendor yang kamu nilai, dihitung satu kali per vendor.</p>
              <p>Poin vendor masuk ke penginputnya, di bulan vendor itu diinput. Vendor dengan nama dan kota yang sama hanya dihitung sekali.</p>
              <p><span className="font-semibold text-gray-800">Paling rajin</span> = poin tertinggi. <span className="font-semibold text-gray-800">Paling banyak isi</span> = vendor terbanyak.</p>
            </div>
          )}
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 border-t border-gray-100 text-xs font-semibold text-brand-700 hover:bg-brand-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500">
            {open ? 'Tutup' : `Lihat semua (${rows.length} orang) dan cara hitung`}
            <ChevronDownIcon aria-hidden="true" className={`h-4 w-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
          </button>
        </>
      )}
    </section>
  )
}
