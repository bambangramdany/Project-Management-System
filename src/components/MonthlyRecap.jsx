'use client'
import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import * as XLSX from 'xlsx'
import { useSession } from 'next-auth/react'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import LoadError from '@/components/LoadError'
import { DIVISION_LABEL } from '@/lib/constants'
import { todayWIBStr } from '@/lib/holidays'
import { ATTENTION, attentionReasons } from '@/lib/monthlyRecap'
import { defaultDivisiFor, sortByHierarchy } from '@/lib/teamGroups'

const divisionLabel = d => DIVISION_LABEL[d] || (d === 'MARKETING' ? 'Marketing' : d === '-' ? 'Tanpa divisi' : d)
const sortTeam = list => sortByHierarchy(list, r => ({ role: r.role, divisi: r.divisi === '-' ? null : r.divisi }))
const monthLabel = month => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateLabel = ymd => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const shiftMonth = (month, n) => {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
const sum = (list, key) => list.reduce((n, r) => n + r[key], 0)
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1)
const pct = n => (n === null ? '–' : `${n}%`)

const MAX_FLAGGED = 6 // nama di kotak "perlu perhatian"; sisanya cukup disebut jumlahnya

// Arah pertama saat kolom diklik: yang paling perlu dilihat ada di atas.
const SORTS = [
  { key: 'nama', label: 'Nama', dir: 1 },
  { key: 'completionRate', label: 'Tugas selesai', dir: 1 },
  { key: 'terlambat', label: 'Terlambat', dir: -1 },
  { key: 'updateCompliance', label: 'Kepatuhan update', dir: 1 },
]

function sortRows(rows, sort) {
  if (!sort) return rows
  return [...rows].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key]
    if (x === null || y === null) return (x === null) - (y === null) // tanpa data selalu di bawah
    return (typeof x === 'string' ? x.localeCompare(y, 'id') : x - y) * sort.dir
  })
}

// Merah hanya untuk angka yang memenuhi syarat "perlu perhatian".
function tones(r) {
  const enoughDays = r.hariKerja >= ATTENTION.minWorkDays
  const bad = 'text-red-700 font-bold'
  return {
    done: enoughDays && r.totalTugas > 0 && r.selesai === 0 ? bad : 'text-gray-900',
    late: r.terlambat >= ATTENTION.lateTasks ? bad : r.terlambat > 0 ? 'text-gray-900 font-semibold' : 'text-gray-500',
    update: enoughDays && r.updateCompliance < ATTENTION.updateRate ? bad : 'text-gray-900',
  }
}

function Bar({ value, className = 'bg-brand-600', size = 'h-1.5' }) {
  return (
    <div aria-hidden="true" className={clsx('flex-1 rounded-full bg-brand-100 overflow-hidden', size)}>
      <div className={clsx('h-full rounded-full', className)} style={{ width: `${Math.min(100, value || 0)}%` }} />
    </div>
  )
}

function StatusCounts({ r }) {
  const blockers = [[r.delayed, 'delayed'], [r.hold, 'hold'], [r.problem, 'problem']].filter(([n]) => n > 0)
  if (!r.onTrack && !blockers.length) return <span className="text-gray-500">Belum ada</span>
  return (
    <>
      {r.onTrack > 0 && <div>{r.onTrack} on track</div>}
      {blockers.length > 0 && <div className="font-semibold text-orange-800">{blockers.map(([n, label]) => `${n} ${label}`).join(', ')}</div>}
    </>
  )
}

function exportExcel(data) {
  const rows = sortTeam(data.recap).map(r => ({
    'Nama': r.nama,
    'Jabatan': r.jabatan,
    'Divisi': divisionLabel(r.divisi),
    'Total Tugas': r.totalTugas,
    'Selesai': r.selesai,
    'Belum Selesai': r.belumSelesai,
    'Terlambat': r.terlambat,
    'Penyelesaian (%)': r.completionRate,
    'Hari Kerja': r.hariKerja,
    'Hari Dengan Update': r.hariUpdate,
    'Kepatuhan Update (%)': r.updateCompliance,
    'On Track': r.onTrack,
    'Delayed': r.delayed,
    'Hold': r.hold,
    'Problem': r.problem,
    'Done (Update)': r.doneUpdates,
  }))
  const ws = XLSX.utils.json_to_sheet(rows)
  ws['!cols'] = [22, 22, 18, 12, 10, 14, 12, 18, 12, 20, 22, 10, 10, 10, 10, 14].map(wch => ({ wch }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, `Rekap ${monthLabel(data.month)}`)
  XLSX.writeFile(wb, `Rekap-Tim-${data.month}.xlsx`)
}

export default function MonthlyRecap() {
  const currentMonth = todayWIBStr().slice(0, 7)
  const [month, setMonth] = useState(currentMonth)
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  const { data: session } = useSession()
  const [divisi, setDivisi] = useState(null) // null = belum dipilih, ikut divisi pengguna
  const [sort, setSort] = useState(null)
  const [onlyFlagged, setOnlyFlagged] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    setData(null)
    setError(false)
    fetch(`/api/workload/monthly-recap?month=${month}`, { signal: ctrl.signal })
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(setData)
      .catch(() => { if (!ctrl.signal.aborted) setError(true) })
    return () => ctrl.abort()
  }, [month, reload])

  const team = useMemo(() => sortTeam(data?.recap || []).map(r => ({ ...r, reasons: attentionReasons(r) })), [data])
  const divisions = [...new Set(team.map(r => r.divisi))]
  const chosenDivisi = divisi ?? defaultDivisiFor(session?.user)
  const activeDivisi = divisions.includes(chosenDivisi) ? chosenDivisi : ''
  const scope = team.filter(r => !activeDivisi || r.divisi === activeDivisi)
  const flagged = scope.filter(r => r.reasons.length).sort((a, b) => b.terlambat - a.terlambat || b.reasons.length - a.reasons.length)
  const only = onlyFlagged && flagged.length > 0
  const groups = divisions
    .map(d => {
      const all = scope.filter(r => r.divisi === d)
      return { divisi: d, all, rows: sortRows(all.filter(r => !only || r.reasons.length), sort) }
    })
    .filter(g => g.rows.length)

  const done = sum(scope, 'selesai')
  const total = sum(scope, 'totalTugas')
  const updateSlots = sum(scope, 'hariKerja')
  const avgUpdate = updateSlots ? Math.round((sum(scope, 'hariUpdate') / updateSlots) * 100) : null

  const chooseDivisi = d => { setDivisi(d); setOnlyFlagged(false) }
  // Klik 1: arah awal, klik 2: dibalik, klik 3: kembali ke urutan hierarki.
  const toggleSort = s => setSort(cur => (cur?.key !== s.key ? { key: s.key, dir: s.dir } : cur.dir === s.dir ? { key: s.key, dir: -s.dir } : null))

  return (
    <div className="space-y-4 text-sm text-gray-900 tabular-nums">
      <p className="text-gray-500 min-h-[1.25rem]">
        {data && (data.asOf < `${data.month}-01`
          ? 'Bulan ini belum dimulai.'
          : data.month === currentMonth
            ? `Data sampai ${dateLabel(data.asOf)}. Sudah berjalan ${data.workdays} dari ${data.totalWorkdays} hari kerja, hari libur tidak dihitung.`
            : `Posisi akhir ${monthLabel(data.month)}, ${data.workdays} hari kerja, hari libur tidak dihitung.`)}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center bg-white border border-brand-200 rounded-xl w-full sm:w-auto">
          <button type="button" aria-label="Bulan sebelumnya" onClick={() => setMonth(m => shiftMonth(m, -1))}
            className="w-11 h-11 flex items-center justify-center text-brand-600 rounded-xl hover:bg-brand-50">
            <ChevronLeftIcon className="w-4 h-4" aria-hidden="true" />
          </button>
          <span aria-live="polite" className="flex-1 min-w-[9rem] text-center font-semibold">{monthLabel(month)}</span>
          <button type="button" aria-label="Bulan berikutnya" onClick={() => setMonth(m => shiftMonth(m, 1))} disabled={month >= currentMonth}
            className="w-11 h-11 flex items-center justify-center text-brand-600 rounded-xl hover:bg-brand-50 disabled:opacity-30 disabled:cursor-not-allowed">
            <ChevronRightIcon className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {divisions.length > 1 && (
          <>
            <div role="group" aria-label="Divisi" className="hidden md:flex flex-wrap gap-2">
              {['', ...divisions].map(d => (
                <button key={d || 'all'} type="button" aria-pressed={activeDivisi === d} onClick={() => chooseDivisi(d)}
                  className={clsx('min-h-[44px] px-4 rounded-xl border font-semibold transition-colors',
                    activeDivisi === d ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-brand-200 text-brand-700 hover:bg-brand-50')}>
                  {d ? divisionLabel(d) : 'Semua divisi'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 w-full md:hidden">
              <select aria-label="Divisi" className="select min-h-[44px]" value={activeDivisi} onChange={e => chooseDivisi(e.target.value)}>
                <option value="">Semua divisi</option>
                {divisions.map(d => <option key={d} value={d}>{divisionLabel(d)}</option>)}
              </select>
              <select aria-label="Urutkan" className="select min-h-[44px]" value={sort?.key || ''}
                onChange={e => { const s = SORTS.find(x => x.key === e.target.value); setSort(s ? { key: s.key, dir: s.dir } : null) }}>
                <option value="">Urut jabatan</option>
                {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          </>
        )}

        <button type="button" onClick={() => exportExcel(data)} disabled={!data?.recap?.length}
          className="btn-secondary min-h-[44px] w-full sm:w-auto sm:ml-auto disabled:opacity-50 disabled:cursor-not-allowed">
          Export Excel
        </button>
      </div>

      {error && <div className="card"><LoadError what="rekap bulanan" onRetry={() => setReload(n => n + 1)} /></div>}
      {!data && !error && <div role="status" className="text-center py-12 text-gray-500">Memuat rekap {monthLabel(month)}...</div>}
      {data && !team.length && <div className="card py-10 px-5 text-center text-gray-500">Belum ada anggota tim aktif untuk direkap.</div>}

      {data && team.length > 0 && (
        <>
          <section aria-label="Ringkasan" className="card overflow-hidden grid lg:grid-cols-[2fr_3fr]">
            <div className="p-5 sm:p-6 flex flex-col justify-center gap-6">
              <div>
                <p className="text-gray-500">Tugas selesai</p>
                <p className="text-4xl sm:text-5xl font-bold text-ink mt-0.5 mb-3">
                  {done} <span className="text-lg font-medium text-gray-500">dari {total}</span>
                </p>
                <div className="flex"><Bar value={total ? (done / total) * 100 : 0} size="h-2" /></div>
              </div>
              <div className="flex flex-wrap gap-x-10 gap-y-3">
                <div><p className="text-2xl font-bold text-ink">{sum(scope, 'terlambat')}</p><p className="text-gray-500">tugas terlambat</p></div>
                <div><p className="text-2xl font-bold text-ink">{pct(avgUpdate)}</p><p className="text-gray-500">rata-rata kepatuhan update</p></div>
              </div>
            </div>
            <div className="p-5 sm:p-6 bg-brand-100/70">
              <div className="flex flex-wrap items-center justify-between gap-2 min-h-[44px]">
                <h2 className="text-base font-bold">{flagged.length ? `${flagged.length} orang perlu perhatian` : 'Tidak ada yang perlu perhatian'}</h2>
                {flagged.length > 0 && (
                  <button type="button" aria-pressed={only} onClick={() => setOnlyFlagged(!only)} className="btn-secondary min-h-[44px]">
                    {only ? 'Tampilkan semua orang' : 'Tampilkan mereka saja'}
                  </button>
                )}
              </div>
              {flagged.length > 0 && (
                <ul className="mt-2">
                  {flagged.slice(0, MAX_FLAGGED).map(r => (
                    <li key={r.userId} className="flex gap-4 py-2 border-t border-brand-200">
                      <strong className="w-24 shrink-0 break-words">{r.nama}</strong>
                      <span className="text-gray-700">{capitalize(r.reasons.join(', '))}</span>
                    </li>
                  ))}
                  {flagged.length > MAX_FLAGGED && (
                    <li className="py-2 border-t border-brand-200 text-gray-700">
                      Dan {flagged.length - MAX_FLAGGED} orang lainnya, tandanya angka merah di daftar bawah.
                    </li>
                  )}
                </ul>
              )}
              <p className="mt-3 text-[13px] text-gray-500">
                Muncul bila terlambat {ATTENTION.lateTasks} tugas atau lebih. Setelah {ATTENTION.minWorkDays} hari kerja, juga bila belum ada tugas selesai atau update di bawah {ATTENTION.updateRate}%.
              </p>
            </div>
          </section>

          {groups.map(g => (
            <section key={g.divisi} aria-label={divisionLabel(g.divisi)} className="card overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 sm:px-5 pt-4 pb-2">
                <h2 className="text-base font-bold">{divisionLabel(g.divisi)}</h2>
                <span className="text-[13px] text-gray-500">
                  {g.all.length} orang, {sum(g.all, 'selesai')} dari {sum(g.all, 'totalTugas')} tugas selesai, {sum(g.all, 'terlambat')} terlambat
                </span>
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[720px] table-fixed">
                  <thead>
                    <tr className="border-b border-gray-100 text-[13px] text-gray-500">
                      {SORTS.map((s, i) => (
                        <th key={s.key} scope="col" aria-sort={sort?.key === s.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}
                          className={clsx('px-3 font-semibold', ['w-[22%] pl-5 text-left', 'w-[25%] text-left', 'w-[12%] text-right', 'w-[25%] pl-9 text-left'][i])}>
                          <button type="button" onClick={() => toggleSort(s)} className="min-h-[36px] font-semibold hover:text-ink whitespace-nowrap">
                            {s.label}{sort?.key === s.key && <span aria-hidden="true"> {sort.dir > 0 ? '↑' : '↓'}</span>}
                          </button>
                        </th>
                      ))}
                      <th scope="col" className="w-[16%] px-3 pr-5 text-left font-semibold">Status dari update</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {g.rows.map(r => {
                      const tone = tones(r)
                      return (
                        <tr key={r.userId} className="hover:bg-gray-50">
                          <th scope="row" className="pl-5 pr-3 py-2.5 text-left font-normal">
                            <div className="font-semibold break-words">{r.nama}</div>
                            <div className="text-[13px] text-gray-500 break-words">{r.jabatan}</div>
                          </th>
                          <td className="px-3 py-2.5">
                            {r.totalTugas === 0 ? <span className="text-gray-500">Tidak ada tugas</span> : (
                              <div className="flex items-center gap-3">
                                <span className="w-14 shrink-0 text-right font-semibold">{r.selesai}/{r.totalTugas}</span>
                                <Bar value={r.completionRate} />
                                <span className={clsx('w-11 shrink-0 text-right', tone.done)}>{pct(r.completionRate)}</span>
                              </div>
                            )}
                          </td>
                          <td className={clsx('px-3 py-2.5 text-right', tone.late)}>{r.terlambat}</td>
                          <td className="pl-9 pr-3 py-2.5">
                            <div className="flex items-center gap-3">
                              <span className="w-[4.5rem] shrink-0 whitespace-nowrap">{r.hariUpdate}/{r.hariKerja} hari</span>
                              <Bar value={r.updateCompliance} className="bg-brand-400" />
                              <span className={clsx('w-11 shrink-0 text-right', tone.update)}>{pct(r.updateCompliance)}</span>
                            </div>
                          </td>
                          <td className="px-3 pr-5 py-2.5"><StatusCounts r={r} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden px-4 pb-1 divide-y divide-gray-100 border-t border-gray-100">
                {g.rows.map(r => {
                  const tone = tones(r)
                  return (
                    <li key={r.userId} className="py-3 text-[13px]">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 text-gray-500"><strong className="text-sm font-semibold text-gray-900">{r.nama}</strong> {r.jabatan}</p>
                        {r.terlambat > 0 && <span className={clsx('shrink-0', tone.late)}>{r.terlambat} terlambat</span>}
                      </div>
                      <div className="grid grid-cols-2 gap-4 mt-2">
                        <div>
                          <div className="flex justify-between mb-1"><span className="text-gray-500">Selesai</span><span className={clsx('font-semibold', tone.done)}>{r.totalTugas ? `${r.selesai}/${r.totalTugas}` : '–'}</span></div>
                          <div className="flex"><Bar value={r.completionRate} /></div>
                        </div>
                        <div>
                          <div className="flex justify-between mb-1"><span className="text-gray-500">Update</span><span className={clsx('font-semibold', tone.update)}>{r.hariUpdate}/{r.hariKerja} hari</span></div>
                          <div className="flex"><Bar value={r.updateCompliance} className="bg-brand-400" /></div>
                        </div>
                      </div>
                      {(r.delayed + r.hold + r.problem) > 0 && <div className="mt-2"><StatusCounts r={{ ...r, onTrack: 0 }} /></div>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}

          <p className="text-[13px] text-gray-500">Status dihitung per update, jadi satu tugas bisa tercatat beberapa kali. Update di hari libur tidak menambah hari update.</p>
        </>
      )}
    </div>
  )
}
