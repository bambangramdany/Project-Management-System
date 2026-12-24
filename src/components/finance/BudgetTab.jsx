'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import Segments from '@/components/Segments'
import LoadError from '@/components/LoadError'
import HrdQuotationInfo from '@/components/HrdQuotationInfo'
import { DIVISION_LABEL, EXPENSE_CATEGORY_LABEL, STATUS_LABEL, WON_STATUSES } from '@/lib/constants'
import { canViewBudget } from '@/lib/rbac'
import { HRD_INPUT_MESSAGE } from '@/lib/hrdInput'
import { projectLabel } from '@/lib/projectLabel'
import { ExportButton, Figure, ProportionBar, exportCsv, fmtDate, persen, rupiah, rupiahShort, send, ymd } from './shared'

const EXPENSE_EDIT_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE']

/** `figures`: angka per project dari laporan, null untuk PM/Producer (mereka melihatnya di rincian). */
export default function BudgetTab({ projects, figures, user, projectId }) {
  // Hanya project yang rinciannya memang boleh dibuka user ini
  const mine = useMemo(() => projects
    .filter(p => (WON_STATUSES.includes(p.status) || p.pitchResult === 'WIN') && canViewBudget(user, p))
    .sort((a, b) => ymd(b.startDate).localeCompare(ymd(a.startDate))), [projects, user])

  if (projectId) return <Detail key={projectId} projectId={projectId} project={projects.find(p => p.id === projectId)} user={user} />
  return <List projects={mine} figures={figures} />
}

function List({ projects, figures }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const rows = projects.map(p => {
    const f = figures?.get(p.id)
    const hpp = f?.forecastCost || 0
    const used = f?.actualCost || 0
    return { p, hpp, used, value: f?.projectValue ?? p.projectValue, over: hpp > 0 && used > hpp, noHpp: hpp === 0 }
  })
  const over = rows.filter(r => r.over)
  const noHpp = rows.filter(r => r.noHpp)
  const q = search.trim().toLowerCase()
  const shown = (filter === 'over' ? over : filter === 'noHpp' ? noHpp : rows).filter(r => !q || projectLabel(r.p).toLowerCase().includes(q))

  return (
    <section aria-labelledby="budget-project" className="card overflow-hidden">
      <div className="px-4 sm:px-6 pt-4 pb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="budget-project" className="text-lg font-bold tracking-tight text-ink">Budget project</h2>
          <p className="text-sm text-gray-500">{HRD_INPUT_MESSAGE}</p>
        </div>
        {figures && rows.length > 0 && (
          <Segments label="Saring project" value={filter} onChange={setFilter}
            options={[['all', `Semua (${rows.length})`], ['over', `Melebihi HPP (${over.length})`], ['noHpp', `Belum ada HPP (${noHpp.length})`]]} />
        )}
      </div>
      {rows.length > 0 && (
        <div className="px-4 sm:px-6 pb-4">
          <input type="search" aria-label="Cari project" placeholder="Cari project atau klien" className="input min-h-[44px]" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      )}
      {shown.length === 0 ? (
        <p className="px-4 sm:px-6 py-6 border-t border-gray-100 text-sm text-gray-500">
          {rows.length === 0 ? 'Belum ada project menang yang budgetnya bisa kamu lihat. PM melihat project tempat ia jadi PIC, direktur melihat project divisinya.'
            : q ? `Tidak ada project yang cocok dengan "${search.trim()}".`
            : filter === 'over' ? 'Tidak ada project yang biayanya melebihi HPP.' : 'Semua project sudah ada HPP-nya.'}
        </p>
      ) : (
        <ul>
          {shown.map(r => (
            <li key={r.p.id} className="border-t border-gray-100">
              <Link href={`/finance?tab=budget&project=${r.p.id}`}
                className="px-4 sm:px-6 py-4 grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_10rem_17rem_1.25rem] items-center gap-x-6 gap-y-2.5 hover:bg-brand-50 focus-visible:outline-offset-[-3px] transition-colors">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-ink break-words">{projectLabel(r.p)}</p>
                  <p className="text-sm text-gray-500">{[DIVISION_LABEL[r.p.division] || r.p.division, STATUS_LABEL[r.p.status] || r.p.status, fmtDate(r.p.startDate)].filter(Boolean).join(', ')}</p>
                </div>
                <p className={`text-right tabular-nums ${r.value ? 'text-[15px] font-bold text-ink' : 'text-sm text-gray-500'}`}>
                  {r.value ? <><span className="hidden sm:inline">{rupiah(r.value)}</span><span className="sm:hidden">{rupiahShort(r.value)}</span></> : 'Belum ada nilai'}
                </p>
                {figures ? <Usage row={r} /> : <span className="hidden md:block" />}
                <ChevronRightIcon className="hidden md:block w-5 h-5 text-brand-400" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Usage({ row: { hpp, used, over } }) {
  return (
    <div className="col-span-2 md:col-span-1">
      {hpp > 0 ? (
        <>
          <div aria-hidden="true" className="h-2 rounded-full bg-brand-100 overflow-hidden">
            <div className={`h-full ${over ? 'bg-red-700' : 'bg-brand'}`} style={{ width: `${Math.min(100, used / hpp * 100)}%` }} />
          </div>
          <p className={`mt-1.5 text-[13px] tabular-nums ${over ? 'font-semibold text-red-700' : 'text-gray-500'}`}>
            {over ? `Lebih ${rupiahShort(used - hpp)} dari HPP ${rupiahShort(hpp)}`
              : used > 0 ? `Terpakai ${persen(used, hpp)} dari HPP ${rupiahShort(hpp)}` : `HPP ${rupiahShort(hpp)}, biaya belum tercatat`}
          </p>
        </>
      ) : (
        <p className="text-[13px] text-gray-500">{used > 0 ? `Biaya ${rupiahShort(used)}, HPP belum ada` : 'HPP belum ada'}</p>
      )}
    </div>
  )
}

function Detail({ projectId, project, user }) {
  const [data, setData] = useState(null)
  const [expenses, setExpenses] = useState([])
  const [error, setError] = useState('') // 'forbidden' | 'load'

  const load = useCallback(async () => {
    setError('')
    const [b, e] = await Promise.all([
      fetch(`/api/projects/${projectId}/budget`).catch(() => null),
      fetch(`/api/projects/${projectId}/expenses`).catch(() => null),
    ])
    if (!b?.ok || !e?.ok) return setError(b?.status === 403 ? 'forbidden' : 'load')
    setData(await b.json())
    setExpenses((await e.json()).expenses || [])
  }, [projectId])
  useEffect(() => { load() }, [load])

  const back = (
    <Link href="/finance?tab=budget" className="-ml-2 px-2 min-h-[44px] inline-flex items-center gap-2 rounded-xl text-sm font-semibold text-brand hover:bg-brand-50">
      <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />Semua project
    </Link>
  )
  if (error === 'forbidden') {
    return <div className="space-y-3">{back}<p className="card px-5 py-8 text-sm text-gray-500">Budget project ini hanya bisa dilihat PIC, direktur divisinya, dan Finance.</p></div>
  }
  if (error) return <div className="space-y-3">{back}<div className="card"><LoadError what="budget project" onRetry={load} /></div></div>
  if (!data) return <div className="space-y-3">{back}<p className="card px-5 py-8 text-sm text-gray-500">Memuat budget project…</p></div>

  const items = data.budgetItems || []
  return (
    <div className="space-y-5">
      <div>
        {back}
        <div className="flex flex-wrap items-start justify-between gap-3 mt-1">
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-ink break-words">{project ? projectLabel(project) : 'Budget project'}</h2>
            {project && <p className="text-sm text-gray-500">{[DIVISION_LABEL[project.division] || project.division, STATUS_LABEL[project.status], fmtDate(project.startDate)].filter(Boolean).join(', ')}</p>}
          </div>
          <Link href={`/projects/${projectId}`} className="btn-secondary min-h-[44px] inline-flex items-center">Buka project</Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_19rem] items-start gap-5">
        <Summary data={data} items={items} />
        <Quotation data={data} projectId={projectId} />
      </div>
      <Items items={items} projectId={projectId} />
      <Expenses expenses={expenses} projectId={projectId} canDelete={EXPENSE_EDIT_ROLES.includes(user.role)} onChanged={load} />
    </div>
  )
}

function Summary({ data, items }) {
  const value = data.projectValue || 0
  const titipan = items.filter(b => b.isTitipan).reduce((s, b) => s + (b.quotedAmount || 0), 0)
  const revenue = value - titipan
  const hpp = data.forecastCost
  const used = data.actualCost
  const over = hpp > 0 && used > hpp
  const planned = revenue - hpp
  const upfront = items.filter(b => b.needsUpfrontFunding).reduce((s, b) => s + (b.quotedAmount || 0), 0)
  const plafon = data.estimasiBudget != null && Math.round(data.estimasiBudget) !== Math.round(hpp) ? data.estimasiBudget : null
  const extra = [
    // includesPpn = true berarti nilai BELUM termasuk PPN (nama kolom lama)
    data.includesPpn && value > 0 && ['Total termasuk PPN 11%', rupiah(value * 1.11)],
    titipan > 0 && ['Titipan klien (di luar margin)', rupiah(titipan)],
    plafon != null && [data.estimasiFromHrd ? 'HPP di HRD' : 'Estimasi budget dari PM', rupiah(plafon)],
    upfront > 0 && ['Kebutuhan modal awal', rupiah(upfront)],
  ].filter(Boolean)

  return (
    <section aria-label="Ringkasan budget" className="card overflow-hidden">
      <div className="px-5 sm:px-7 pt-6 pb-6 space-y-5">
        <div>
          <p className="text-sm font-semibold text-ink">Nilai project</p>
          <p className={value ? 'text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-ink' : 'text-xl font-bold text-gray-500'}>{value ? rupiah(value) : 'Belum ada nilai'}</p>
        </div>
        {hpp > 0 ? (
          <>
            {data.canViewMargin && value > 0 && (
              <ProportionBar label={`HPP ${persen(hpp, revenue)} dari nilai`}
                parts={[{ key: 'hpp', value: hpp, color: 'bg-brand' }, { key: 'margin', value: planned, color: 'bg-green-700' }]} />
            )}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
              <Figure dot="bg-brand" label="HPP rencana" value={rupiah(hpp)} note={value > 0 ? `${persen(hpp, revenue)} dari nilai` : null} />
              {data.canViewMargin && value > 0 && (
                <Figure dot={planned >= 0 ? 'bg-green-700' : 'bg-red-700'} label="Margin rencana" value={rupiah(planned)} note={`${persen(planned, revenue)} dari nilai`}
                  tone={planned >= 0 ? 'text-green-800' : 'text-red-700'} />
              )}
            </dl>
          </>
        ) : <p className="text-sm text-gray-500">HPP belum ada, jadi margin rencana belum bisa dihitung.</p>}
        {extra.length > 0 && (
          <dl className="text-sm space-y-1.5">
            {extra.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-gray-500">{k}</dt><dd className="font-semibold tabular-nums text-ink">{v}</dd></div>)}
          </dl>
        )}
      </div>
      <div className={`border-t border-gray-200 px-5 sm:px-7 pt-5 pb-6 ${over ? 'bg-red-50' : 'bg-gray-50'}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-[15px] font-bold text-ink">Biaya aktual</h3>
          <span className="text-[13px] text-gray-500">{data.costFromHrd ? 'Disinkron dari HRD' : 'Dari catatan lama di PM'}</span>
        </div>
        {used > 0 ? (
          <>
            {hpp > 0 && (
              <div role="img" aria-label={`Terpakai ${persen(used, hpp)} dari HPP`} className="mt-3.5 h-2 rounded-full bg-brand-100 overflow-hidden">
                <div className={`h-full ${over ? 'bg-red-700' : 'bg-brand'}`} style={{ width: `${Math.min(100, used / hpp * 100)}%` }} />
              </div>
            )}
            <dl className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
              <Figure label="Terpakai" value={rupiah(used)} note={hpp > 0 ? `${persen(used, hpp)} dari HPP` : null} />
              {hpp > 0 && <Figure label={over ? 'Melebihi HPP' : 'Sisa HPP'} value={rupiah(Math.abs(hpp - used))} tone={over ? 'text-red-700' : 'text-ink'} />}
              {data.canViewMargin && value > 0 && <Figure label="Margin aktual" value={rupiah(revenue - used)} note={`${persen(revenue - used, revenue)} dari nilai`} tone={revenue >= used ? 'text-green-800' : 'text-red-700'} />}
            </dl>
          </>
        ) : <p className="mt-2 text-sm text-gray-500">Belum ada biaya yang tercatat.</p>}
      </div>
    </section>
  )
}

function Quotation({ data, projectId }) {
  const link = data.hrdLink
  return (
    <section aria-label="Quotation" className="card px-6 py-5">
      <h3 className="text-[15px] font-bold text-ink">Quotation</h3>
      <p className="mt-2 text-sm font-semibold text-ink break-all">{link?.quotationNumber || data.quotationNumber || 'Nomor belum ada'}</p>
      {link && <HrdQuotationInfo projectId={projectId} link={link} fileUrl={data.quotationFileUrl} fileName={data.quotationFileName} buttonOnly />}
      {!link && data.quotationFileUrl && (
        <a href={data.quotationFileUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary mt-3.5 min-h-[44px] flex items-center justify-center text-center">Buka file quotation</a>
      )}
      {!link && !data.quotationFileUrl && <p className="mt-1 text-sm text-gray-500">File diunggah di halaman project.</p>}
    </section>
  )
}

function Items({ items, projectId }) {
  if (items.length === 0) return null
  const total = (k, list = items) => list.reduce((s, b) => s + (b[k] || 0), 0)
  const hasActual = items.some(b => b.actualAmount != null)
  const hasPaid = items.some(b => b.paidTotal > 0)
  return (
    <section aria-labelledby="komponen-forecast" className="card overflow-hidden">
      <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
        <h3 id="komponen-forecast" className="text-lg font-bold tracking-tight text-ink">Komponen forecast ({items.length})</h3>
        <ExportButton onClick={() => exportCsv(`budget-${projectId}.csv`, items.map(b => ({
          Komponen: b.label, Kategori: EXPENSE_CATEGORY_LABEL[b.category] || b.category, Qty: b.qty, HargaSatuan: b.unitPrice, Forecast: b.quotedAmount, Aktual: b.actualAmount,
          Dibayar: b.paidTotal, TanggalDibutuhkan: ymd(b.neededDate), Catatan: b.note,
        })))} />
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-y border-gray-200 bg-gray-50 text-[13px] text-gray-500">
            <th scope="col" className="text-left font-semibold pl-4 sm:pl-6 pr-3 py-2.5">Komponen</th>
            <th scope="col" className="hidden md:table-cell text-right font-semibold px-3 py-2.5">Qty dan harga</th>
            <th scope="col" className="text-right font-semibold pl-3 pr-4 sm:pr-3 py-2.5 sm:last:pr-6">Forecast</th>
            {hasActual && <th scope="col" className="text-right font-semibold pl-3 pr-4 sm:pr-3 py-2.5 sm:last:pr-6">Aktual</th>}
            {hasPaid && <th scope="col" className="hidden sm:table-cell text-right font-semibold pl-3 pr-6 py-2.5">Dibayar</th>}
          </tr>
        </thead>
        <tbody>
          {items.map(b => (
            <tr key={b.id} className="border-b border-gray-100 align-top">
              <th scope="row" className="text-left font-normal pl-4 sm:pl-6 pr-3 py-3">
                <span className="font-semibold text-ink break-words">{b.label || 'Tanpa nama'}</span>
                <span className="block text-[13px] text-gray-500">{[EXPENSE_CATEGORY_LABEL[b.category] || b.category, b.vendorName, b.neededDate && `butuh ${fmtDate(b.neededDate)}`, b.needsUpfrontFunding && 'modal awal'].filter(Boolean).join(', ')}</span>
                {b.note && <span className="block text-[13px] text-gray-500 break-words">{b.note}</span>}
                {b.isTitipan && (
                  <span className="block mt-1 text-[13px] text-amber-900">
                    <b>Titipan klien, di luar margin.</b> {b.titipanNote}
                    {(b.titipanEntries || []).map(t => <span key={t.id} className="block">{t.vendorName}: {rupiah(t.amount)}{t.isPaid ? ', lunas' : ''}{t.note ? `, ${t.note}` : ''}</span>)}
                  </span>
                )}
              </th>
              <td className="hidden md:table-cell text-right px-3 py-3 tabular-nums text-gray-500 whitespace-nowrap">{b.qty != null && b.unitPrice != null ? `${b.qty.toLocaleString('id-ID')} x ${rupiah(b.unitPrice)}` : ''}</td>
              <Money value={b.quotedAmount} strong />
              {hasActual && <Money value={b.actualAmount} tone={b.quotedAmount > 0 && b.actualAmount > b.quotedAmount ? 'text-red-700' : 'text-ink'} />}
              {hasPaid && <Money value={b.paidTotal || null} className="hidden sm:table-cell" />}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-gray-50 font-bold text-ink">
            <th scope="row" className="text-left pl-4 sm:pl-6 pr-3 py-3">Total</th>
            <td className="hidden md:table-cell" />
            <Money value={total('quotedAmount')} strong />
            {hasActual && <Money value={total('actualAmount')} strong />}
            {hasPaid && <Money value={total('paidTotal')} strong className="hidden sm:table-cell" />}
          </tr>
        </tfoot>
      </table>
    </section>
  )
}

function Money({ value, strong, tone = 'text-ink', className = '' }) {
  return (
    <td className={`text-right pl-3 pr-4 sm:pr-3 py-3 sm:last:pr-6 tabular-nums whitespace-nowrap ${strong ? 'font-semibold' : ''} ${tone} ${className}`}>
      {value == null ? <span className="text-gray-500 font-normal">Belum ada</span>
        : <><span className="hidden sm:inline">{rupiah(value)}</span><span className="sm:hidden">{rupiahShort(value)}</span></>}
    </td>
  )
}

function Expenses({ expenses, projectId, canDelete, onChanged }) {
  const [confirmId, setConfirmId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (expenses.length === 0) return null

  async function remove(id) {
    setBusy(true)
    setError('')
    try {
      await send(`/api/projects/${projectId}/expenses?expenseId=${id}`, 'DELETE')
      await onChanged()
      setConfirmId(null)
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  const groups = Object.entries(expenses.reduce((acc, e) => {
    (acc[e.category || 'OPERATIONAL_OTHER'] ||= []).push(e)
    return acc
  }, {})).map(([cat, list]) => ({ cat, list, total: list.reduce((s, e) => s + e.amount, 0) })).sort((a, b) => b.total - a.total)

  return (
    <section aria-labelledby="pengeluaran-langsung" className="card overflow-hidden">
      <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
        <div>
          <h3 id="pengeluaran-langsung" className="text-lg font-bold tracking-tight text-ink">Pengeluaran langsung ({expenses.length})</h3>
          <p className="text-sm text-gray-500">Total <b className="text-ink tabular-nums">{rupiah(expenses.reduce((s, e) => s + e.amount, 0))}</b>, dicatat di PM sebelum pindah ke HRD</p>
        </div>
        <ExportButton onClick={() => exportCsv(`pengeluaran-${projectId}.csv`, expenses.map(e => ({
          Tanggal: ymd(e.date), Deskripsi: e.description, Kategori: EXPENSE_CATEGORY_LABEL[e.category] || e.category,
          Nominal: e.amount, Vendor: e.vendor, Catatan: e.notes, Sumber: e.source, Dicatat: e.createdBy?.name,
        })))} />
      </div>
      {error && <p role="alert" className="px-4 sm:px-6 pb-3 text-sm text-red-700">{error}</p>}
      {groups.map(g => (
        <div key={g.cat}>
          <div className="px-4 sm:px-6 py-2.5 bg-gray-50 border-y border-gray-200 flex justify-between gap-4 text-[13px] font-semibold text-gray-500">
            <h4>{EXPENSE_CATEGORY_LABEL[g.cat] || g.cat}</h4>
            <span className="tabular-nums">{rupiah(g.total)}</span>
          </div>
          <ul className="divide-y divide-gray-100">
            {g.list.map(e => (
              <li key={e.id} className="px-4 sm:px-6 py-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink break-words">{e.description}</p>
                  <p className="text-[13px] text-gray-500 break-words">{[fmtDate(e.date), e.vendor, e.notes, e.createdBy?.name && `dicatat ${e.createdBy.name}`].filter(Boolean).join(', ')}</p>
                </div>
                <div className="flex items-start gap-3">
                  <p className="font-semibold tabular-nums text-ink">{rupiah(e.amount)}</p>
                  {canDelete && confirmId !== e.id && (
                    <button type="button" onClick={() => setConfirmId(e.id)} aria-label={`Hapus ${e.description}`} className="-my-3 min-h-[44px] text-[13px] font-semibold text-red-700 hover:underline">Hapus</button>
                  )}
                </div>
                {confirmId === e.id && (
                  <div className="w-full flex flex-wrap items-center gap-2 pt-1">
                    <p className="text-ink">Hapus pengeluaran ini? Biaya aktual project ikut berkurang.</p>
                    <button type="button" disabled={busy} onClick={() => remove(e.id)} className="min-h-[44px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white font-semibold disabled:opacity-60">{busy ? 'Menghapus…' : 'Hapus'}</button>
                    <button type="button" onClick={() => setConfirmId(null)} className="btn-secondary min-h-[44px]">Tidak jadi</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
