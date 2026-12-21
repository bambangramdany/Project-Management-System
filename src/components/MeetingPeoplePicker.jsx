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
  const [query, setQuery] = useState('')
  const { userIds, divisi } = value

  useEffect(() => {
    fetch('/api/team').then(r => (r.ok ? r.json() : [])).then(list => setTeam(Array.isArray(list) ? list : [])).catch(() => {})
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? team.filter(u => (u.name || '').toLowerCase().includes(q)) : team
  }, [team, query])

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
    <div className="space-y-3">
      <div>
        <p className="label">Undang satu divisi</p>
        <div className="flex flex-wrap gap-1.5">
          {DIVISI_OPTIONS.map(([key, label]) => (
            <button key={key} type="button" onClick={() => toggle('divisi', key)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${divisi.includes(key) ? 'border-brand-700 bg-brand-700 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
              {DIVISION_LABEL[key] || label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="label">Atau pilih orang</p>
        <input className="input" value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari nama" aria-label="Cari nama" />
        <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-gray-200">
          {filtered.map(u => {
            const locked = already(u.id) || viaDivisi(u.id)
            const checked = locked || userIds.includes(u.id)
            return (
              <label key={u.id} className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0">
                <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggle('userIds', u.id)} className="h-4 w-4" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-900">{u.name}</span>
                  <span className="block truncate text-xs text-gray-500">
                    {already(u.id) ? 'Sudah diundang' : (u.jobTitle || DIVISION_LABEL[u.divisi] || '')}
                  </span>
                </span>
              </label>
            )
          })}
          {filtered.length === 0 && <p className="px-3 py-2 text-sm text-gray-500">Tidak ada nama yang cocok.</p>}
        </div>
        <p className="mt-1.5 text-xs text-gray-500">{count} orang baru akan diundang dan dapat notifikasi.</p>
      </div>
    </div>
  )
}
