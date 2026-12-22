'use client'
import { useEffect, useMemo, useState } from 'react'
import { DIVISION_LABEL } from '@/lib/constants'

const DIVISI_OPTIONS = [
  ['EVENT', 'Event'], ['PH', 'Production House'], ['CREATIVE', 'Creative'], ['FINANCE_HRGA', 'Finance / HR / GA'], ['MARKETING', 'Marketing'],
]

/**
 * Pilih peserta meeting: per divisi atau per orang.
 * value: { userIds: [], divisi: [] }; exclude: id yang sudah diundang (ditampilkan tercentang, tidak bisa diubah).
 */
export default function MeetingPeoplePicker({ value, onChange, exclude = [] }) {
  const [team, setTeam] = useState([])
  const [loadState, setLoadState] = useState('loading') // loading | ready | error
  const [query, setQuery] = useState('')
  const { userIds, divisi } = value

  useEffect(() => {
    fetch('/api/team').then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(list => { setTeam(Array.isArray(list) ? list : []); setLoadState('ready') })
      .catch(() => setLoadState('error'))
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q ? team.filter(u => (u.name || '').toLowerCase().includes(q)) : team
    // Yang sudah diundang di bawah, supaya orang yang masih bisa dipilih langsung terlihat
    return [...list.filter(u => !exclude.includes(u.id)), ...list.filter(u => exclude.includes(u.id))]
  }, [team, query, exclude])

  const toggle = (key, v) => {
    const list = value[key]
    onChange({ ...value, [key]: list.includes(v) ? list.filter(x => x !== v) : [...list, v] })
  }
  const already = id => exclude.includes(id)
  const viaDivisi = id => {
    const u = team.find(x => x.id === id)
    return !!(u?.divisi && divisi.includes(u.divisi))
  }
  const count = new Set([
    ...userIds,
    ...team.filter(u => u.divisi && divisi.includes(u.divisi)).map(u => u.id),
  ].filter(id => !already(id))).size

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <p className="label">Undang per divisi</p>
        <div className="flex flex-wrap gap-1.5">
          {DIVISI_OPTIONS.map(([key, label]) => (
            <button key={key} type="button" onClick={() => toggle('divisi', key)} aria-pressed={divisi.includes(key)}
              className={`min-h-[44px] rounded-xl border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-[36px] ${divisi.includes(key) ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-200 bg-white text-gray-700 hover:bg-brand-50'}`}>
              {DIVISION_LABEL[key] || label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="label">Atau pilih orang</p>
        <input className="input min-h-[44px]" value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari nama" aria-label="Cari nama" />
        <div className="mt-2 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-gray-200">
          {filtered.map(u => {
            const locked = already(u.id) || viaDivisi(u.id)
            const checked = locked || userIds.includes(u.id)
            return (
              <label key={u.id} className={`flex min-h-[44px] items-center gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0 ${locked ? 'bg-gray-50' : 'cursor-pointer hover:bg-gray-50'}`}>
                <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggle('userIds', u.id)} className="h-5 w-5 shrink-0 accent-brand-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-900">{u.name}</span>
                  <span className="block truncate text-xs text-gray-500">
                    {already(u.id) ? 'Sudah diundang' : (u.jobTitle || DIVISION_LABEL[u.divisi] || '')}
                  </span>
                </span>
              </label>
            )
          })}
          {filtered.length === 0 && (
            <p className="px-3 py-3 text-sm text-gray-600">
              {loadState === 'loading' ? 'Memuat daftar karyawan…' : loadState === 'error' ? 'Daftar karyawan gagal dimuat. Tutup lalu buka lagi bagian ini.' : 'Tidak ada nama yang cocok.'}
            </p>
          )}
        </div>
        <p aria-live="polite" className="mt-2 text-[13px] text-gray-600">
          {count > 0 ? `${count} orang akan diundang dan dapat notifikasi.` : 'Belum ada orang yang dipilih.'}
        </p>
      </div>
    </div>
  )
}
