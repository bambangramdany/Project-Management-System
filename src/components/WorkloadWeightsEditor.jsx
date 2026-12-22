'use client'
import { useState } from 'react'
import clsx from 'clsx'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import LoadError from '@/components/LoadError'
import { STATUS_LABEL, STATUS_PIPELINE } from '@/lib/constants'

/** Pengaturan bobot skor per fase project. Khusus Owner dan Direktur. */
export default function WorkloadWeightsEditor({ onSaved }) {
  const [open, setOpen] = useState(false)
  const [weights, setWeights] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null) // 'saved' | 'error'

  const load = () => {
    setLoadError(false)
    fetch('/api/workload/weights')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(setWeights)
      .catch(() => setLoadError(true))
  }

  const toggle = () => {
    if (!open && !weights) load()
    setOpen(!open)
  }

  const setWeight = (status, key, value) => {
    setWeights(w => ({ ...w, [status]: { ...w[status], [key]: value } }))
    setResult(null)
  }

  const save = async e => {
    e.preventDefault()
    setSaving(true)
    setResult(null)
    try {
      const res = await fetch('/api/workload/weights', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(weights),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setWeights(await res.json())
      setResult('saved')
      onSaved?.()
    } catch {
      setResult('error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card overflow-hidden">
      <h2>
        <button type="button" onClick={toggle} aria-expanded={open}
          className="w-full flex items-center gap-4 px-4 sm:px-5 py-3.5 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500">
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-gray-900">Pengaturan skor</span>
            <span className="block text-[13px] text-gray-500">Bobot tiap fase project untuk PIC dan anggota</span>
          </span>
          <ChevronDownIcon className={clsx('w-4 h-4 shrink-0 text-gray-500 transition-transform duration-200 ease-out motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h2>
      {open && (
        <div className="px-4 sm:px-5 py-4 border-t border-gray-200">
          {loadError ? <LoadError what="pengaturan skor" onRetry={load} className="py-4" /> : !weights ? (
            <p className="text-sm text-gray-600">Memuat pengaturan skor...</p>
          ) : (
            <form onSubmit={save} className="max-w-xl">
              <p className="text-sm text-gray-600 mb-4">
                Skor seseorang adalah jumlah bobot semua project aktifnya. PIC memakai bobot PIC, anggota lain yang terlibat memakai bobot anggota.
              </p>
              <table className="w-full table-fixed text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th scope="col" className="w-[44%] pb-2 font-semibold">Fase</th>
                    <th scope="col" className="pb-2 font-semibold">PIC</th>
                    <th scope="col" className="pb-2 pl-3 font-semibold">Anggota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 border-t border-gray-200">
                  {STATUS_PIPELINE.map(status => (
                    <tr key={status}>
                      <th scope="row" className="py-1.5 pr-3 text-left font-medium text-gray-900">{STATUS_LABEL[status]}</th>
                      {[['picWeight', 'PIC'], ['memberWeight', 'anggota']].map(([key, name], i) => (
                        <td key={key} className={clsx('py-1.5', i === 1 && 'pl-3')}>
                          <input
                            type="number" step="0.5" min="0" inputMode="decimal"
                            aria-label={`Bobot ${name} fase ${STATUS_LABEL[status]}`}
                            className="input tabular-nums"
                            value={weights[status]?.[key] ?? 0}
                            onChange={e => setWeight(status, key, e.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center gap-3 mt-4">
                <button type="submit" disabled={saving} className="btn-primary min-h-[44px]">{saving ? 'Menyimpan...' : 'Simpan bobot'}</button>
                <p role="status" className={clsx('text-sm font-medium', result === 'error' ? 'text-red-700' : 'text-green-800')}>
                  {result === 'saved' && 'Bobot tersimpan, skor tim sudah dihitung ulang.'}
                  {result === 'error' && 'Bobot belum tersimpan. Cek koneksi lalu coba lagi.'}
                </p>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
