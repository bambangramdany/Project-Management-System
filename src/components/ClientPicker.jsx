'use client'
import { useEffect, useMemo, useState } from 'react'

// Daftar klien dimuat sekali per halaman (dipakai beberapa form).
let cache = null
function loadClients(force = false) {
  if (!cache || force) {
    cache = fetch('/api/clients?simple=1', { cache: force ? 'no-store' : 'default' })
      .then(r => (r.ok ? r.json() : []))
      .catch(() => { cache = null; return [] })
  }
  return cache
}

// "PT. Bank Panin (Persero) Tbk" → "bank panin"
const STOP = new Set(['pt', 'cv', 'tbk', 'persero', 'ud', 'yayasan', 'the', 'co', 'ltd', 'inc', 'indonesia'])
export function normalizeClientName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).join(' ')
}
/** Klien yang namanya mirip — untuk mencegah klien dobel karena beda penulisan. */
export function similarClients(name, clients) {
  const n = normalizeClientName(name)
  if (!n) return []
  const words = n.split(' ').filter(w => w.length >= 4)
  return clients.filter(c => {
    const m = normalizeClientName(c.name)
    if (!m) return false
    if (m === n || (n.length >= 3 && m.includes(n)) || (m.length >= 3 && n.includes(m))) return true
    const mw = new Set(m.split(' '))
    return words.some(w => mw.has(w))
  }).slice(0, 5)
}

/**
 * Pilih klien dari master Klien (bisa diketik untuk mencari). value: { id, name } | null.
 * Klien baru bisa ditambahkan, dengan peringatan bila ada nama yang mirip.
 */
export default function ClientPicker({ value, onChange, label = 'Klien *', hint }) {
  const [clients, setClients] = useState(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(!value)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => { loadClients().then(setClients) }, [])
  useEffect(() => { if (value) setOpen(false) }, [value])

  const list = clients || []
  const filtered = useMemo(() => {
    const n = normalizeClientName(q)
    if (!n) return list
    const parts = n.split(' ')
    return list.filter(c => { const m = normalizeClientName(c.name); return parts.every(p => m.includes(p)) })
  }, [q, list])
  const exact = list.find(c => normalizeClientName(c.name) === normalizeClientName(q))
  const similar = adding ? similarClients(q, list) : []

  const pick = (c) => { onChange(c); setQ(''); setOpen(false); setAdding(false); setErr('') }

  const create = async () => {
    const name = q.trim().replace(/\s+/g, ' ')
    if (name.length < 2) return setErr('Nama klien terlalu pendek')
    setBusy(true); setErr('')
    const res = await fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setErr(d.error || 'Gagal menambah klien')
    const c = { id: d.id, name: d.name }
    setClients(await loadClients(true).then(l => (l.some(x => x.id === c.id) ? l : [...l, c])))
    pick(c)
  }

  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1">{label}</label>
      {value && !open ? (
        <div className="flex items-center justify-between gap-2 input w-full">
          <span className="text-sm text-gray-800 truncate">{value.name}</span>
          <button type="button" onClick={() => { setOpen(true); setQ('') }} className="text-xs text-indigo-600 hover:underline shrink-0">Ganti</button>
        </div>
      ) : (
        <div className="rounded-lg border border-gray-200">
          <input className="input w-full border-0 border-b border-gray-100 rounded-b-none" value={q} autoComplete="off"
            onChange={e => { setQ(e.target.value); setAdding(false); setErr('') }}
            placeholder={clients ? 'Ketik untuk mencari klien…' : 'Memuat daftar klien…'} aria-label="Cari klien" />
          {!adding && (
            <ul className="max-h-48 overflow-y-auto py-1" role="listbox">
              {filtered.slice(0, 50).map(c => (
                <li key={c.id}>
                  <button type="button" onClick={() => pick(c)} className="w-full text-left text-sm px-3 py-1.5 hover:bg-indigo-50">{c.name}</button>
                </li>
              ))}
              {clients && filtered.length === 0 && <li className="text-xs text-gray-400 px-3 py-1.5">Tidak ada klien yang cocok.</li>}
              {filtered.length > 50 && <li className="text-[11px] text-gray-400 px-3 py-1">…ketik lebih spesifik untuk mempersempit</li>}
            </ul>
          )}
          {q.trim().length >= 2 && !exact && !adding && (
            <button type="button" onClick={() => setAdding(true)} className="w-full text-left text-xs px-3 py-2 border-t border-gray-100 text-indigo-700 hover:bg-indigo-50">
              + Tambah klien baru: <strong>{q.trim()}</strong>
            </button>
          )}
          {adding && (
            <div className="p-3 space-y-2 text-xs">
              {similar.length > 0 ? (
                <>
                  <p className="text-amber-800">⚠ Sudah ada klien dengan nama mirip. Apakah maksudnya salah satu ini?</p>
                  <div className="flex flex-col gap-1">
                    {similar.map(c => (
                      <button key={c.id} type="button" onClick={() => pick(c)} className="text-left px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100">
                        Pakai <strong>{c.name}</strong>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-gray-600">Klien <strong>{q.trim()}</strong> akan ditambahkan ke daftar Klien. Gunakan nama resmi seperti di invoice (mis. PT …).</p>
              )}
              <div className="flex gap-2">
                <button type="button" onClick={create} disabled={busy} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-medium disabled:opacity-50">
                  {busy ? 'Menyimpan…' : similar.length ? 'Bukan, tetap buat klien baru' : 'Tambah klien'}
                </button>
                <button type="button" onClick={() => setAdding(false)} className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600">Batal</button>
              </div>
            </div>
          )}
          {value && (
            <button type="button" onClick={() => { setOpen(false); setQ(''); setAdding(false) }} className="w-full text-xs px-3 py-1.5 border-t border-gray-100 text-gray-500 hover:bg-gray-50">
              Batal ganti (tetap {value.name})
            </button>
          )}
        </div>
      )}
      {err && <p className="text-xs text-red-600 mt-1">{err}</p>}
      {hint && <p className="text-[11px] text-gray-500 mt-1">{hint}</p>}
    </div>
  )
}
