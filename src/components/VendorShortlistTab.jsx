'use client'
/**
 * Tab Vendor pada Project Detail: daftar vendor yang terlibat, lengkap dengan tier,
 * rate dari database vendor, dan seberapa sering bekerja sama dengan WTM.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { VENDOR_TIER_COLOR } from '@/lib/constants'
import DialogKeyboard from '@/components/DialogKeyboard'

function TierBadge({ tier }) {
  if (!tier) return null
  const badge = VENDOR_TIER_COLOR[tier]?.badge ?? 'bg-gray-500 text-white'
  return <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${badge}`}>Tier {tier}</span>
}

const rp = n => `Rp ${Number(n).toLocaleString('id-ID')}`

function rateText({ priceMin, priceMax }) {
  if (priceMin && priceMax) return priceMin === priceMax ? rp(priceMin) : `${rp(priceMin)} – ${rp(priceMax)}`
  if (priceMin) return `Mulai ${rp(priceMin)}`
  if (priceMax) return `Sampai ${rp(priceMax)}`
  return null
}

const describe = v => [v.vendorType, v.subCategory, v.city].filter(Boolean).join(' · ')

function VendorPickerPopup({ takenIds, onPick, onClose }) {
  const [q, setQ] = useState('')
  const [vendors, setVendors] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const latest = useRef('')

  const search = useCallback(async query => {
    latest.current = query
    setLoading(true)
    const res = await fetch(`/api/vendors?${new URLSearchParams({ q: query })}`)
    const data = res.ok ? await res.json() : []
    if (latest.current !== query) return // hasil ketikan lama diabaikan
    setVendors(data)
    setLoading(false)
  }, [])

  useEffect(() => { search('') }, [search])

  async function pick(vendor) {
    setBusy(true)
    try { await onPick(vendor) } finally { setBusy(false) }
  }

  const options = vendors.filter(v => !takenIds.has(v.id)).slice(0, 30)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-label="Tambah vendor" className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col">
        <DialogKeyboard onClose={onClose} />
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-gray-100">
          <p className="font-bold text-gray-900 text-sm">Tambah vendor</p>
          <button aria-label="Tutup" onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <div className="px-4 pt-3">
          <input aria-label="Cari vendor" className="input w-full" placeholder="Cari nama vendor, kota…" value={q}
            onChange={e => { setQ(e.target.value); search(e.target.value) }} autoFocus />
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1">
          {loading && <p className="text-xs text-gray-400 text-center py-4">Mencari…</p>}
          {!loading && options.length === 0 && <p className="text-xs text-gray-400 text-center py-4">Tidak ditemukan</p>}
          {!loading && options.map(v => (
            <button key={v.id} onClick={() => pick(v)} disabled={busy}
              className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-brand-50 border border-transparent hover:border-brand-200">
              <span className="flex items-center gap-2">
                <span className="text-sm font-semibold text-gray-900 truncate">{v.name}</span>
                <TierBadge tier={v.qualityTier} />
              </span>
              <span className="block text-xs text-gray-500">{describe(v)}</span>
            </button>
          ))}
        </div>
        <p className="px-4 py-3 border-t border-gray-100 text-xs text-gray-500">
          Vendor belum terdaftar? <Link href="/vendors" className="text-brand-600 hover:underline">Tambah di database vendor</Link>
        </p>
      </div>
    </div>
  )
}

export default function VendorShortlistTab({ project }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [picking, setPicking] = useState(false)
  const url = `/api/projects/${project.id}/vendor-list`

  const load = useCallback(async () => {
    const res = await fetch(url)
    if (res.ok) setData(await res.json())
    else setError('Daftar vendor gagal dimuat. Muat ulang halaman.')
  }, [url])

  useEffect(() => { load() }, [load])

  async function change(target, options, failMessage) {
    setError('')
    const res = await fetch(target, options)
    if (!res.ok) setError((await res.json().catch(() => ({}))).error || failMessage)
    await load()
  }

  async function add(vendor) {
    await change(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vendorId: vendor.id }),
    }, 'Vendor gagal ditambahkan')
    setPicking(false)
  }

  function remove(vendor) {
    if (!window.confirm(`Hapus ${vendor.name} dari daftar vendor project ini?`)) return
    change(`${url}?vendorId=${encodeURIComponent(vendor.id)}`, { method: 'DELETE' }, 'Vendor gagal dihapus')
  }

  if (!data) return <div className={`text-center py-10 ${error ? 'text-red-600' : 'text-gray-400'}`}>{error || 'Memuat data…'}</div>

  const { vendors, showPrices, canEdit } = data

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500">{vendors.length} vendor terlibat</p>
        {canEdit && <button onClick={() => setPicking(true)} className="btn-primary">+ Tambah vendor</button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {vendors.length === 0 ? (
        <div className="card p-8 text-center text-gray-400">Belum ada vendor untuk project ini.</div>
      ) : (
        <ul className="card divide-y divide-gray-100">
          {vendors.map(v => (
            <li key={v.id} className="p-4 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-gray-900 truncate">{v.name}</span>
                  <TierBadge tier={v.qualityTier} />
                  {v.scorecardAvg != null && <span className="text-xs font-semibold text-amber-600 whitespace-nowrap">★ {v.scorecardAvg.toFixed(1)}</span>}
                </div>
                <p className="text-xs text-gray-500">{describe(v)}</p>
                {v.budgetLabels.length > 0 && <p className="text-xs text-gray-500 truncate">Di budget: {v.budgetLabels.join(', ')}</p>}
              </div>
              <div className="sm:w-52">
                <p className="text-sm font-semibold text-gray-900">
                  {v.projectCount > 0 ? `${v.projectCount} project bersama WTM` : 'Belum ada project deal'}
                </p>
                {v.projectCount > 0 && <p className="text-xs text-gray-500 truncate" title={v.projectNames.join(', ')}>Terakhir: {v.projectNames[0]}</p>}
              </div>
              {showPrices && (
                <div className="sm:w-56 sm:text-right">
                  <p className="text-sm font-semibold text-gray-900 tabular-nums">{rateText(v) || <span className="font-normal text-gray-400">Rate belum diisi</span>}</p>
                  {v.priceNote && <p className="text-xs text-gray-500">{v.priceNote}</p>}
                </div>
              )}
              {canEdit && (
                <div className="sm:w-16 sm:text-right">
                  {v.removable && <button onClick={() => remove(v)} className="text-xs text-red-600 hover:underline">Hapus</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {picking && <VendorPickerPopup takenIds={new Set(vendors.map(v => v.id))} onPick={add} onClose={() => setPicking(false)} />}
    </div>
  )
}
