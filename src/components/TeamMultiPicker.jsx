'use client'
import { useMemo, useState } from 'react'

const DIV_LABEL = { EVENT: 'Event Organizer', CREATIVE: 'Creative', PH: 'Production House', FINANCE_HRGA: 'Finance & HRGA' }
const DIV_ORDER = ['EVENT', 'CREATIVE', 'PH', 'FINANCE_HRGA']

/**
 * Pilih banyak anggota tim sekaligus, dikelompokkan per divisi.
 * props:
 *   team        semua user aktif ({ id, name, jobTitle, role, divisi })
 *   excludeIds  id yang sudah jadi anggota/PIC (tidak ditampilkan)
 *   onAdd       async (ids: string[]) => void
 */
export default function TeamMultiPicker({ team, excludeIds = [], onAdd }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)

  const available = useMemo(() => {
    const ex = new Set(excludeIds)
    return team.filter(u => !ex.has(u.id))
  }, [team, excludeIds])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const g = {}
    for (const u of available) {
      if (q && !`${u.name} ${u.jobTitle || ''} ${u.role || ''}`.toLowerCase().includes(q)) continue
      ;(g[u.divisi || 'LAINNYA'] ||= []).push(u)
    }
    return Object.entries(g).sort(([a], [b]) => {
      const ia = DIV_ORDER.indexOf(a), ib = DIV_ORDER.indexOf(b)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
  }, [available, query])

  const toggle = id => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleGroup = users => setSelected(s => {
    const n = new Set(s)
    const all = users.every(u => n.has(u.id))
    users.forEach(u => all ? n.delete(u.id) : n.add(u.id))
    return n
  })
  const close = () => { setOpen(false); setSelected(new Set()); setQuery('') }

  async function submit() {
    if (!selected.size) return
    setSaving(true)
    try { await onAdd([...selected]) } finally { setSaving(false) }
    close()
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} disabled={!available.length}
        className="w-full card px-4 py-3 text-sm text-gray-500 hover:text-brand-600 text-left hover:bg-brand-50 transition-colors disabled:opacity-50">
        + Tambah anggota tim {available.length ? '' : '(semua sudah terlibat)'}
      </button>
    )
  }

  const nameOf = id => available.find(u => u.id === id)?.name

  return (
    <div className="card p-4 space-y-3 border-2 border-violet-200">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-sm font-bold text-gray-900">Tambah anggota tim</p>
        <input className="input text-sm w-full sm:w-56" placeholder="Cari nama / jabatan…" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
        {groups.length === 0 && <p className="text-xs text-gray-500 py-4 text-center">Tidak ada yang cocok.</p>}
        {groups.map(([div, users]) => {
          const allOn = users.every(u => selected.has(u.id))
          const countOn = users.filter(u => selected.has(u.id)).length
          return (
            <div key={div}>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <p className="text-xs font-bold text-gray-600 uppercase tracking-wide">
                  {DIV_LABEL[div] || div} <span className="font-normal normal-case text-gray-500">· {users.length} orang{countOn ? ` · ${countOn} dipilih` : ''}</span>
                </p>
                <button type="button" onClick={() => toggleGroup(users)} className="text-[11px] text-violet-700 underline shrink-0">
                  {allOn ? 'batal pilih semua' : 'pilih semua'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {users.map(u => {
                  const on = selected.has(u.id)
                  return (
                    <button key={u.id} type="button" onClick={() => toggle(u.id)} aria-pressed={on}
                      className={`text-left px-3 py-2 rounded-xl border text-xs transition-colors ${on ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-gray-200 text-gray-800 hover:border-violet-300'}`}>
                      <span className="font-semibold">{on ? '✓ ' : ''}{u.name}</span>
                      <span className={`block text-[10px] ${on ? 'text-violet-100' : 'text-gray-500'}`}>{u.jobTitle || u.role}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {selected.size > 0 && (
        <p className="text-xs text-gray-600">Dipilih: {[...selected].map(nameOf).filter(Boolean).join(', ')}</p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={close} className="btn-secondary">Batal</button>
        <button type="button" onClick={submit} disabled={!selected.size || saving} className="btn-primary flex-1">
          {saving ? 'Menyimpan…' : selected.size ? `Tambahkan ${selected.size} orang` : 'Pilih anggota dulu'}
        </button>
      </div>
    </div>
  )
}
