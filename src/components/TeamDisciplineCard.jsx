'use client'
import { useState } from 'react'
import clsx from 'clsx'

// Urutan = urutan potongan batang dari kiri
const SEGMENTS = [
  { key: 'onTime', legend: 'Tepat waktu', short: 'tepat', swatch: 'bg-brand' },
  { key: 'excused', legend: 'Izin disetujui', short: 'izin', swatch: 'bg-brand-300' },
  { key: 'late', legend: 'Terlambat (nilai 50%)', short: 'telat', swatch: 'bg-amber-600' },
  { key: 'early', legend: 'Laporan sebelum 17:00 (nilai 0)', short: 'sebelum 17:00', swatch: 'bg-[repeating-linear-gradient(135deg,#565D6A_0_2px,#fff_2px_5px)]' },
  { key: 'missed', legend: 'Tidak check-in', short: 'kosong', swatch: 'bg-gray-200' },
]

// Cuti sepanjang periode atau belum jatuh tempo: API memberi workDays 1 sebagai pembagi
const hasDays = r => SEGMENTS.some(s => r.morning[s.key] > 0 || r.evening[s.key] > 0)
const scoreText = v => (v >= 80 ? 'text-emerald-700' : v >= 55 ? 'text-amber-700' : 'text-red-700')

function Session({ label, data }) {
  const parts = SEGMENTS.filter(s => data[s.key] > 0)
  return (
    <div className="grid grid-cols-[2.25rem_3rem_minmax(0,1fr)] md:grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-2 md:gap-x-3">
      <span className="text-xs text-gray-500 md:sr-only">{label}</span>
      {parts.length ? (
        <>
          <span className={clsx('text-base font-bold text-right tabular-nums', scoreText(data.score))}>{data.score}%</span>
          <span aria-hidden="true" className="flex gap-px h-2 rounded overflow-hidden">
            {parts.map(s => <span key={s.key} className={s.swatch} style={{ flex: data[s.key] }} />)}
          </span>
          <span className="col-start-3 md:col-start-2 text-xs text-gray-500 mt-1">
            {parts.map(s => `${data[s.key]} ${s.short}`).join(' · ')}
          </span>
        </>
      ) : (
        <span className="col-span-2 text-xs text-gray-500">Tidak ada hari yang dinilai</span>
      )}
    </div>
  )
}

/** Rekap check-in pagi & laporan sore tim. `data` = respons /api/daily-checkin/team. */
export default function TeamDisciplineCard({ data, period, onPeriodChange }) {
  const [open, setOpen] = useState(false)
  const ready = data && data.period === period
  // Yang paling perlu ditindaklanjuti di atas; nilai sama tetap urut hierarki
  const rows = ready ? [...data.summary].sort((a, b) => (a.morning.score + a.evening.score) - (b.morning.score + b.evening.score)) : []
  const manyDivisions = new Set(rows.map(r => r.divisi)).size > 1
  const legend = SEGMENTS.filter(s => rows.some(r => r.morning[s.key] > 0 || r.evening[s.key] > 0))

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="flex items-center gap-2 text-left flex-1 min-w-[14rem]">
          <svg className={clsx('w-4 h-4 shrink-0 text-gray-500 transition-transform', open && 'rotate-180')} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
          <span>
            <span className="block text-sm font-semibold text-ink-800">Disiplin Harian Tim</span>
            <span className="block text-xs text-gray-500">Diurutkan dari yang paling perlu ditindaklanjuti. Hari ini dihitung setelah batas waktunya lewat.</span>
          </span>
        </button>
        <input type="month" aria-label="Bulan disiplin" className="input w-auto" value={period}
          onChange={e => { if (e.target.value) onPeriodChange(e.target.value) }} />
      </div>

      {open && (
        <div className="px-4 pb-3 border-t border-gray-100">
          {!ready ? (
            <p className="text-sm text-gray-500 pt-3">Memuat data...</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-gray-500 pt-3">Belum ada data check-in untuk periode {period}.</p>
          ) : (
            <>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 py-3 text-xs text-gray-500">
                {legend.map(s => (
                  <li key={s.key} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={clsx('w-3.5 h-2 rounded-sm', s.swatch)} />{s.legend}
                  </li>
                ))}
              </ul>
              <div aria-hidden="true" className="hidden md:grid md:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-8 pb-1.5 border-b border-gray-300 text-xs text-gray-500">
                <span>Nama</span>
                <span>Pagi, batas 08:10</span>
                <span>Sore, 17:00 sampai 21:00</span>
              </div>
              <ul>
                {rows.map(r => (
                  <li key={r.userId} className="grid gap-2 md:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-8 md:items-center py-3 border-b border-gray-100 last:border-0">
                    <div>
                      <p className="text-sm font-semibold text-ink-800">{r.userName}</p>
                      <p className="text-xs text-gray-500">{manyDivisions && `${r.divisi || r.role} · `}{hasDays(r) ? `${r.workDays} hari kerja` : 'Belum ada hari yang dinilai'}</p>
                    </div>
                    <Session label="Pagi" data={r.morning} />
                    <Session label="Sore" data={r.evening} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
