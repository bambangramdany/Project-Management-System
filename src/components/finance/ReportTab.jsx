'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import Segments from '@/components/Segments'
import { CATEGORY_LABEL, DIVISION_LABEL } from '@/lib/constants'
import { projectLabel } from '@/lib/projectLabel'
import { ExportButton, Figure, ProportionBar, exportCsv, fmtDate, persen, rupiah, rupiahShort, todayYmd } from './shared'

const PREVIEW = 10
const divName = d => DIVISION_LABEL[d] || d
const label = p => projectLabel({ name: p.projectName }, p.clientName === 'Tanpa Klien' ? '' : p.clientName)

const GROUPS = {
  division: { title: 'Divisi', of: p => [p.division, divName(p.division)] },
  client: { title: 'Klien', of: p => [p.clientId, p.clientName] },
  category: { title: 'Kategori', of: p => [p.category, CATEGORY_LABEL[p.category] || p.category] },
  project: { title: 'Project', of: p => [p.projectId, label(p)] },
}

/**
 * Jumlahkan project. Margin aktual hanya dari project yang biayanya sudah tercatat:
 * project tanpa biaya akan terlihat untung 100%. Hal yang sama berlaku untuk HPP rencana.
 */
function sum(projects) {
  const t = { count: projects.length, value: 0, titipan: 0, hpp: 0, planned: 0, plannedRevenue: 0, cost: 0, costed: 0, costedRevenue: 0, uncostedValue: 0 }
  for (const p of projects) {
    t.value += p.projectValue
    t.titipan += p.projectValue - p.revenueRiil
    if (p.forecastCost > 0) { t.planned++; t.hpp += p.forecastCost; t.plannedRevenue += p.revenueRiil }
    if (p.actualCost > 0) { t.costed++; t.cost += p.actualCost; t.costedRevenue += p.revenueRiil } else t.uncostedValue += p.revenueRiil
  }
  t.margin = t.costedRevenue - t.cost
  return t
}

const SORTS = {
  value: ['Nilai terbesar', (a, b) => b.value - a.value],
  marginHigh: ['Margin terbesar', (a, b) => (b.costed > 0) - (a.costed > 0) || b.margin - a.margin],
  marginLow: ['Margin terkecil', (a, b) => (b.costed > 0) - (a.costed > 0) || a.margin - b.margin],
}

export default function ReportTab({ projects, cashflow }) {
  const [division, setDivision] = useState('all')
  const [group, setGroup] = useState('division')
  const [sort, setSort] = useState('value')
  const [showAll, setShowAll] = useState(false)

  const divisions = useMemo(() => {
    const value = {}
    for (const p of projects) value[p.division] = (value[p.division] || 0) + p.projectValue
    return Object.keys(value).sort((a, b) => value[b] - value[a])
  }, [projects])
  const scoped = useMemo(() => (division === 'all' ? projects : projects.filter(p => p.division === division)), [projects, division])
  const total = useMemo(() => sum(scoped), [scoped])
  const rows = useMemo(() => {
    const map = new Map()
    for (const p of scoped) {
      const [id, name] = GROUPS[group].of(p)
      if (!map.has(id)) map.set(id, { id, name, projects: [] })
      map.get(id).projects.push(p)
    }
    return [...map.values()].map(r => ({ ...r, ...sum(r.projects) })).sort(SORTS[sort][1])
  }, [scoped, group, sort])

  function pickDivision(d) {
    setDivision(d)
    setShowAll(false)
    // Satu divisi dikelompokkan per divisi hanya menghasilkan satu baris
    if (d !== 'all' && group === 'division') setGroup('project')
  }

  if (projects.length === 0) {
    return <p className="card px-5 py-8 text-sm text-gray-500">Belum ada project menang yang nilainya terisi. Laporan muncul setelah nilai project masuk dari HRD.</p>
  }

  const uncosted = total.count - total.costed
  const shown = showAll ? rows : rows.slice(0, PREVIEW)

  return (
    <div className="space-y-8">
      <section aria-label="Ringkasan nilai project" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <p className="text-sm font-semibold text-ink">Nilai project{division !== 'all' && `, ${divName(division)}`}</p>
            <p className="text-[clamp(1.75rem,8.5vw,2.75rem)] leading-tight font-extrabold tracking-tight tabular-nums text-ink">{rupiah(total.value)}</p>
            <p className="text-sm text-gray-500">{total.count} project menang{total.titipan > 0 && `, termasuk titipan klien ${rupiah(total.titipan)}`}</p>
          </div>
          {divisions.length > 1 && (
            <Segments label="Divisi" value={division} onChange={pickDivision} options={[['all', 'Semua divisi'], ...divisions.map(d => [d, divName(d)])]} />
          )}
        </div>
        <ProportionBar
          label={`Biaya tercatat ${rupiah(total.cost)}, margin ${rupiah(total.margin)}, project tanpa biaya ${rupiah(total.uncostedValue)}`}
          parts={[
            { key: 'cost', value: total.cost, color: 'bg-brand' },
            { key: 'margin', value: total.margin, color: 'bg-green-700' },
            { key: 'none', value: total.uncostedValue, color: 'bg-brand-300' },
          ]} />
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-5">
          <Figure dot="bg-brand" label="Biaya tercatat" value={rupiah(total.cost)} note={`Dari ${total.costed} project`} />
          <Figure dot="bg-green-700" label="Margin aktual" value={total.costed ? rupiah(total.margin) : 'Belum bisa dihitung'}
            tone={total.margin < 0 ? 'text-red-700' : 'text-ink'}
            note={total.costed ? `${persen(total.margin, total.costedRevenue)} dari nilai ${total.costed} project itu` : 'Belum ada biaya yang tercatat'} />
          <Figure dot="bg-brand-300" label="Biaya belum tercatat" value={rupiah(total.uncostedValue)}
            note={uncosted ? `Nilai ${uncosted} project, tidak dihitung sebagai margin` : 'Semua project sudah ada biayanya'} />
        </dl>
      </section>

      <section aria-labelledby="laporan-rincian" className="card overflow-hidden">
        <div className="px-4 sm:px-6 pt-4 pb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="laporan-rincian" className="text-lg font-bold tracking-tight text-ink">Rincian per {GROUPS[group].title.toLowerCase()}</h2>
          <Segments label="Kelompokkan menurut" value={group} onChange={g => { setGroup(g); setShowAll(false) }}
            options={Object.entries(GROUPS).filter(([k]) => k !== 'division' || division === 'all').map(([k, g]) => [k, g.title])} />
        </div>
        <div className="px-4 sm:px-6 pb-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-gray-500">
            Urutkan
            <select value={sort} onChange={e => setSort(e.target.value)} className="select w-auto min-h-[44px] font-semibold text-ink">
              {Object.entries(SORTS).map(([k, [text]]) => <option key={k} value={k}>{text}</option>)}
            </select>
          </label>
          <ExportButton onClick={() => exportCsv(`laporan-${group}${division === 'all' ? '' : '-' + division.toLowerCase()}.csv`, rows.map(r => ({
            [GROUPS[group].title]: r.name, JumlahProject: r.count, NilaiProject: r.value,
            HppRencana: r.planned ? r.hpp : '', MarginRencana: r.planned ? r.plannedRevenue - r.hpp : '',
            BiayaAktual: r.costed ? r.cost : '', ProjectAdaBiaya: r.costed, MarginAktual: r.costed ? r.margin : '',
          })))} />
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-gray-200 bg-gray-50 text-[13px] text-gray-500">
              <th scope="col" className="text-left font-semibold pl-4 sm:pl-6 pr-3 py-2.5">{GROUPS[group].title}</th>
              <th scope="col" className="text-right font-semibold px-3 py-2.5">Nilai</th>
              <th scope="col" className="hidden md:table-cell text-right font-semibold px-3 py-2.5">HPP rencana</th>
              <th scope="col" className="hidden md:table-cell text-right font-semibold px-3 py-2.5">Biaya aktual</th>
              <th scope="col" className="text-right font-semibold pl-3 pr-4 sm:pr-6 py-2.5">Margin aktual</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id} className="border-b border-gray-100 last:border-0 align-top">
                <th scope="row" className="text-left font-normal pl-4 sm:pl-6 pr-3 py-3">
                  <RowName row={r} group={group} onDivision={pickDivision} />
                </th>
                <Cell value={r.value} note={<>{persen(r.value, total.value)}<span className="hidden sm:inline"> dari total</span></>} strong />
                <Cell className="hidden md:table-cell" value={r.planned ? r.hpp : null} empty="Belum diisi"
                  note={`Margin ${persen(r.plannedRevenue - r.hpp, r.plannedRevenue)}`} />
                <Cell className="hidden md:table-cell" value={r.costed ? r.cost : null} empty="Belum tercatat"
                  note={group === 'project' ? null : `${r.costed} dari ${r.count} project`} />
                <Cell className="pr-4 sm:pr-6" value={r.costed ? r.margin : null} empty="Menunggu biaya" strong
                  tone={r.margin < 0 ? 'text-red-700' : 'text-green-800'} note={persen(r.margin, r.costedRevenue)} />
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > PREVIEW && (
          <div className="px-4 sm:px-6 py-1.5 border-t border-gray-100">
            <button type="button" onClick={() => setShowAll(v => !v)} className="min-h-[44px] text-sm font-semibold text-brand hover:underline">
              {showAll ? 'Tampilkan lebih sedikit' : `Lihat ${rows.length - PREVIEW} lainnya`}
            </button>
          </div>
        )}
      </section>

      <VendorFunds cashflow={cashflow} />
    </div>
  )
}

function RowName({ row, group, onDivision }) {
  const count = <span className="block text-[13px] text-gray-500">{row.count} project</span>
  if (group === 'project') {
    return <Link href={`/projects/${row.id}`} className="font-semibold text-ink hover:text-brand hover:underline break-words">{row.name}</Link>
  }
  if (group === 'division') {
    return (
      <button type="button" onClick={() => onDivision(row.id)} className="text-left group min-h-[44px]">
        <span className="font-semibold text-ink group-hover:text-brand group-hover:underline">{row.name}</span>
        {count}
      </button>
    )
  }
  return <><span className="font-semibold text-ink break-words">{row.name}</span>{count}</>
}

function Cell({ value, note, empty, strong, tone = 'text-ink', className = '' }) {
  return (
    <td className={`text-right px-3 py-3 tabular-nums ${className}`}>
      {value == null ? <span className="text-[13px] text-gray-500">{empty}</span> : (
        <>
          <span className={`whitespace-nowrap ${strong ? 'font-bold' : 'font-medium'} ${tone}`}>
            <span className="hidden lg:inline">{rupiah(value)}</span><span className="lg:hidden">{rupiahShort(value)}</span>
          </span>
          {note && <span className="block text-[13px] text-gray-500">{note}</span>}
        </>
      )}
    </td>
  )
}

const monthName = m => new Date(m + '-01T00:00:00Z').toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Jadwal kebutuhan dana vendor dari forecast lama. Tidak tampil kalau tidak ada jadwalnya. */
function VendorFunds({ cashflow }) {
  const months = cashflow?.months || []
  const [showPast, setShowPast] = useState(false)
  if (months.length === 0) return null
  const now = todayYmd().slice(0, 7)
  const past = months.filter(m => m.month < now)
  const next = months.filter(m => m.month >= now)
  return (
    <section aria-labelledby="dana-vendor" className="card overflow-hidden">
      <div className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="dana-vendor" className="text-lg font-bold tracking-tight text-ink">Kebutuhan dana vendor</h2>
          <p className="text-sm text-gray-500">Mulai bulan ini: <b className="text-ink tabular-nums">{rupiah(next.reduce((s, m) => s + m.total, 0))}</b></p>
        </div>
        <ExportButton onClick={() => exportCsv('kebutuhan-dana-vendor.csv', months.flatMap(m => m.items.map(it => ({
          Bulan: m.month, Tanggal: it.neededDate?.slice(0, 10), Project: projectLabel(it.project),
          Komponen: it.label, Jumlah: it.amount, Status: it.isActual ? 'Aktual' : 'Forecast',
        }))))} />
      </div>
      {next.length === 0 && <p className="px-4 sm:px-6 py-4 border-t border-gray-100 text-sm text-gray-500">Tidak ada jadwal mulai bulan ini.</p>}
      {next.map(m => <Month key={m.month} month={m} defaultOpen={m === next[0]} />)}
      {past.length > 0 && (
        <div className="border-t border-gray-100">
          <button type="button" aria-expanded={showPast} onClick={() => setShowPast(v => !v)}
            className="w-full text-left px-4 sm:px-6 min-h-[52px] text-sm font-semibold text-brand hover:underline focus-visible:outline-offset-[-3px]">
            {showPast ? 'Sembunyikan' : 'Lihat'} bulan yang sudah lewat ({past.length})
          </button>
          {showPast && [...past].reverse().map(m => <Month key={m.month} month={m} />)}
        </div>
      )}
    </section>
  )
}

function Month({ month, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-t border-gray-100">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="w-full min-h-[52px] px-4 sm:px-6 flex items-center gap-3 text-left text-sm font-semibold text-ink hover:bg-brand-50 focus-visible:outline-offset-[-3px] transition-colors">
        <span className="flex-1">{monthName(month.month)}</span>
        <span className="tabular-nums">{rupiah(month.total)}</span>
        <ChevronDownIcon className={`w-4 h-4 shrink-0 text-brand transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className="px-4 sm:px-6 pb-4 space-y-2.5">
          {month.items.map(it => (
            <li key={it.id} className="flex items-start justify-between gap-4 text-sm">
              <div className="min-w-0">
                <p className="text-ink break-words">{it.label || 'Tanpa nama'}</p>
                <p className="text-[13px] text-gray-500 break-words">{fmtDate(it.neededDate)}, {projectLabel(it.project)}</p>
              </div>
              <p className="shrink-0 text-right font-medium text-ink tabular-nums">
                {rupiah(it.amount)}
                <span className="block text-[13px] font-normal text-gray-500">{it.isActual ? 'Aktual' : 'Forecast'}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
