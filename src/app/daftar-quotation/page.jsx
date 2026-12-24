'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Navbar from '@/components/Navbar'

const formatRupiah = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
const formatAngka = (n) => (n == null ? '-' : Math.round(n).toLocaleString('id-ID'))
const DEAL_LABEL = { pitching: 'Pitching', win: 'Win', lost: 'Lost' }
const COLUMNS = 'lg:grid-cols-[120px_minmax(0,1fr)_128px_152px_240px] lg:gap-x-6 lg:px-6'

const wibDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
const dayMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })

/** Teks tanggal event dan jaraknya dari hari ini (WIB). */
function eventInfo(pm, today) {
  if (!pm?.start) return null
  const start = wibDay(pm.start)
  const end = wibDay(pm.end)
  const days = Math.round((new Date(start) - new Date(today)) / 86400000)
  const years = [...new Set([start.slice(0, 4), end.slice(0, 4)])].join('/')
  return {
    start, end,
    past: end < today,
    // Lintas tahun: formatRange ikut menulis tahun, padahal tahun sudah ada di baris bawahnya
    range: start === end ? dayMonth.format(new Date(pm.start))
      : start.slice(0, 4) === end.slice(0, 4) ? dayMonth.formatRange(new Date(pm.start), new Date(pm.end))
      : `${dayMonth.format(new Date(pm.start))} – ${dayMonth.format(new Date(pm.end))}`,
    years,
    when: end < today ? 'Selesai' : days <= 0 ? 'Berlangsung' : days === 1 ? 'Besok' : `${days} hari lagi`,
  }
}

// Event yang belum selesai di atas (terdekat dulu), lalu yang sudah selesai (terbaru dulu), lalu tanpa tanggal
function byEventDate(a, b) {
  const rank = i => !i.event ? 2 : i.event.past ? 1 : 0
  if (rank(a) !== rank(b)) return rank(a) - rank(b)
  if (rank(a) === 0) return a.event.start.localeCompare(b.event.start)
  if (rank(a) === 1) return b.event.end.localeCompare(a.event.end)
  return 0
}

function Usage({ money }) {
  if (!money) return <p className="text-sm text-gray-500">-</p>
  const { used, paid, hppValue } = money
  const pct = hppValue > 0 ? (used / hppValue) * 100 : null
  const over = pct > 100
  const near = !over && pct >= 90
  const tone = over ? 'text-red-600' : near ? 'text-amber-700' : 'text-brand-600'
  const paidMore = Math.round(paid) > Math.round(used)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-gray-900">{formatRupiah(used)}</span>
        {pct != null && <span className={`font-bold ${tone}`}>{used > 0 && pct < 1 ? '<1' : Math.round(pct)}%</span>}
      </div>
      {pct != null && (
        <div aria-hidden="true" className="my-1.5 h-1.5 rounded-full bg-gray-100 overflow-hidden">
          <div className={`h-full rounded-full ${over ? 'bg-red-600' : near ? 'bg-amber-600' : 'bg-brand-600'}`}
            style={{ width: `${Math.min(100, used > 0 ? Math.max(pct, 1) : 0)}%` }} />
        </div>
      )}
      <p className={`text-xs ${paidMore ? 'font-semibold text-amber-800' : 'text-gray-500'}`}>
        Dibayar {formatAngka(paid)}{paidMore && ', lebih dari terpakai'}
      </p>
    </div>
  )
}

function Row({ item: i }) {
  const { event, pmProject: pm, money } = i
  const meta = [
    i.clientName,
    money?.dealStatus && (DEAL_LABEL[money.dealStatus] || money.dealStatus),
    money?.locked && 'Terkunci',
    !i.isActive && 'Nonaktif',
    i.addCostOf && `Add cost: ${i.addCostOf}`,
  ].filter(Boolean).join(' · ')
  return (
    <li className={`grid grid-cols-2 gap-x-3 gap-y-2 items-center p-4 lg:py-4 border-b border-gray-100 last:border-b-0 ${COLUMNS}`}>
      <div className="order-2 lg:order-none">
        {event ? (
          <>
            <p className="text-sm font-bold text-gray-900">{event.range}</p>
            <p className="text-xs text-gray-500">{event.years} · {event.when}{pm.schedules > 1 && ` · ${pm.schedules} jadwal`}</p>
          </>
        ) : <p className="text-xs text-gray-500">Tanggal belum ada</p>}
      </div>
      <div className="order-1 col-span-2 lg:order-none lg:col-span-1 min-w-0">
        <p className="text-sm font-semibold break-words">
          {pm
            ? <Link href={`/projects/${pm.id}`} className="text-gray-900 hover:text-brand-600 hover:underline">{i.projectName}</Link>
            : <span className="text-gray-900">{i.projectName}</span>}
        </p>
        <p className="text-xs text-gray-500 break-words">{meta}</p>
        <p className="text-xs text-gray-500 break-all">{i.quotationNumber}</p>
        {pm && pm.name.trim().toLowerCase() !== i.projectName.trim().toLowerCase() &&
          <p className="text-xs text-gray-500 break-words">Di PM: {pm.name}</p>}
        {!pm && <p className="mt-1 text-xs font-semibold text-amber-800">Belum terhubung ke project di PM</p>}
        {i.pmMatchCount > 1 && <p className="mt-1 text-xs font-semibold text-amber-800">Nomor ini dipakai {i.pmMatchCount} project</p>}
      </div>
      <div className="order-3 justify-self-end lg:order-none lg:justify-self-start min-w-0">
        {pm?.picName ? (
          <p className="flex items-center gap-2 text-sm text-gray-900">
            <span aria-hidden="true" className="w-7 h-7 shrink-0 rounded-full bg-brand-100 text-brand-700 text-xs font-bold flex items-center justify-center">
              {pm.picName.charAt(0).toUpperCase()}
            </span>
            <span className="sr-only">PIC: </span>{pm.picName}
          </p>
        ) : <p className="text-xs text-gray-500">PIC belum ada</p>}
      </div>
      <div className="order-4 col-span-2 flex justify-between items-baseline lg:order-none lg:col-span-1 lg:block lg:text-right">
        <span className="text-xs text-gray-500 lg:hidden">Penawaran (sebelum PPN)</span>
        <div>
          <p className="text-sm font-bold text-gray-900">{money?.offerValue == null ? '-' : formatRupiah(money.offerValue)}</p>
          {money?.hppValue != null && <p className="text-xs text-gray-500 text-right">HPP {formatAngka(money.hppValue)}</p>}
        </div>
      </div>
      <div className="order-5 col-span-2 lg:order-none lg:col-span-1">
        <p className="text-xs text-gray-500 lg:hidden">Terpakai dari HPP</p>
        <Usage money={money} />
      </div>
    </li>
  )
}

export default function DaftarQuotationPage() {
  const { status } = useSession()
  const router = useRouter()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [unlinkedOnly, setUnlinkedOnly] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status !== 'authenticated') return
    fetch('/api/hrd-projects')
      .then(async r => {
        const body = await r.json()
        if (!r.ok) throw new Error(body.error || 'Gagal memuat')
        setData(body)
      })
      .catch(e => setError(e.message))
  }, [status, router])

  const today = wibDay(Date.now())
  const all = (data?.items || []).map(i => ({ ...i, event: eventInfo(i.pmProject, today) })).sort(byEventDate)
  const unlinked = all.filter(i => !i.pmProject).length
  const q = search.trim().toLowerCase()
  const items = all.filter(i => (!unlinkedOnly || !i.pmProject) && (!q ||
    [i.quotationNumber, i.clientName, i.projectName, i.pmProject?.name, i.pmProject?.picName]
      .some(v => v?.toLowerCase().includes(q))))
  const opexPaid = (data?.opex || []).reduce((s, o) => s + o.paid, 0)
  const opexUsed = (data?.opex || []).reduce((s, o) => s + o.used, 0)

  const chip = (active) => `min-h-[44px] px-4 rounded-xl border text-sm font-semibold ${active
    ? 'bg-ink border-ink text-white' : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400'}`

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-6xl mx-auto px-3 sm:px-6 py-4 lg:py-6 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-x-4">
          <h1 className="text-xl font-bold text-gray-900">Daftar Quotation</h1>
          <p className="text-xs text-gray-500">
            Dari aplikasi HRD, hanya untuk dilihat.
            {data?.syncedAt && ` Terakhir diterima ${new Date(data.syncedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' })} WIB.`}
          </p>
        </div>

        {error && <p role="alert" className="card p-4 text-sm text-red-600">{error}</p>}
        {!error && !data && <p className="card p-4 text-sm text-gray-500">Memuat...</p>}

        {data && (
          <>
            <div className="flex flex-wrap gap-2">
              <div className="basis-full sm:basis-0 sm:flex-1">
                <input type="search" aria-label="Cari quotation" className="input min-h-[44px]" placeholder="Cari project, client, nomor, atau PIC..."
                  value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              <button type="button" aria-pressed={!unlinkedOnly} className={chip(!unlinkedOnly)} onClick={() => setUnlinkedOnly(false)}>Semua · {all.length}</button>
              <button type="button" aria-pressed={unlinkedOnly} className={chip(unlinkedOnly)} onClick={() => setUnlinkedOnly(true)}>Belum terhubung · {unlinked}</button>
            </div>

            {data.opex?.length > 0 && (
              <div className="card p-4">
                <p className="text-sm font-bold text-gray-900">Opex sejak 2027</p>
                <p className="text-xs text-gray-500">Pengajuan budget dan reimburse Opex.</p>
                <dl className="mt-2 grid grid-cols-2 gap-3">
                  <div><dt className="text-xs text-gray-500">Terpakai</dt><dd className="text-sm font-semibold text-gray-900">{formatRupiah(opexUsed)}</dd></div>
                  <div><dt className="text-xs text-gray-500">Sudah dibayar</dt><dd className="text-sm font-semibold text-gray-900">{formatRupiah(opexPaid)}</dd></div>
                </dl>
              </div>
            )}

            {items.length === 0 ? (
              <p className="card p-6 text-center text-sm text-gray-500">
                {data.items.length ? 'Tidak ada yang cocok.' : 'Belum ada data dari HRD.'}
              </p>
            ) : (
              <div className="card overflow-hidden">
                <div aria-hidden="true" className={`hidden lg:grid py-2.5 border-b border-gray-200 text-xs text-gray-500 ${COLUMNS}`}>
                  <span>Tanggal event</span><span>Project</span><span>PIC</span>
                  <span className="text-right">Penawaran (sblm PPN)</span><span>Terpakai dari HPP</span>
                </div>
                <ul className="tabular-nums">
                  {items.map(i => <Row key={i.id} item={i} />)}
                </ul>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
