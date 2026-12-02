'use client'
import { useEffect, useState } from 'react'
import { TAXONOMIES, OTHER } from '@/lib/taskCategories'

const EMPTY = { categoryGroup: '', categoryDetail: '', categoryOther: '' }

function keyOfGroup(group) {
  return Object.keys(TAXONOMIES).find(k => TAXONOMIES[k].groups[group]) || null
}

/**
 * Pemilih kategori tugas: tombol "sering dipakai" (sekali klik) + dua dropdown.
 *
 * props:
 *   taxonomyKey  daftar default untuk orang yang mengerjakan (dari taxonomyKeyFor)
 *   value        { categoryGroup, categoryDetail, categoryOther }
 *   onChange     (value) => void
 *   recent       [[group, detail], ...] kategori yang sering dipakai user (opsional)
 *   title        judul kecil di atas (opsional)
 */
export default function CategoryPicker({ taxonomyKey, value, onChange, recent = [], title }) {
  const v = { ...EMPTY, ...(value || {}) }
  const [listKey, setListKey] = useState(() => keyOfGroup(v.categoryGroup) || taxonomyKey || 'MANAJEMEN')
  const [showLists, setShowLists] = useState(false)

  // Ikuti perubahan orang yang ditugaskan (form project) selama belum ada pilihan
  useEffect(() => {
    if (!v.categoryGroup && taxonomyKey) setListKey(taxonomyKey)
  }, [taxonomyKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const tax = TAXONOMIES[listKey] || TAXONOMIES.MANAJEMEN
  const details = v.categoryGroup && tax.groups[v.categoryGroup] ? [...tax.groups[v.categoryGroup], OTHER] : []

  // Sering dipakai: riwayat user dulu, lalu default daftar ini; hanya yang valid, maks 3
  const quick = []
  const seen = new Set()
  for (const [g, d] of [...recent, ...tax.quick]) {
    const k = keyOfGroup(g)
    if (!k || !(TAXONOMIES[k].groups[g].includes(d))) continue
    const id = g + '›' + d
    if (seen.has(id)) continue
    seen.add(id); quick.push([g, d])
    if (quick.length === 3) break
  }

  const set = patch => onChange({ ...v, ...patch })

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs font-bold text-violet-800">
          {title || 'Kategori tugas'} <span className="font-medium text-violet-600">· {tax.label}</span>
        </p>
        <button type="button" onClick={() => setShowLists(s => !s)} className="text-[11px] text-violet-700 underline">
          {showLists ? 'tutup' : 'daftar lain'}
        </button>
      </div>

      {showLists && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(TAXONOMIES).map(([k, t]) => (
            <button key={k} type="button"
              onClick={() => { setListKey(k); setShowLists(false); if (k !== listKey) onChange({ ...EMPTY }) }}
              className={`text-[11px] px-2.5 py-1 rounded-full border ${k === listKey ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-gray-700 border-gray-200'}`}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {quick.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-gray-600">Sering dipakai:</span>
          {quick.map(([g, d]) => {
            const on = v.categoryGroup === g && v.categoryDetail === d
            return (
              <button key={g + d} type="button"
                onClick={() => { const k = keyOfGroup(g); if (k) setListKey(k); set({ categoryGroup: g, categoryDetail: d, categoryOther: '' }) }}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${on ? 'bg-violet-100 border-violet-500 text-violet-800 font-semibold' : 'bg-white border-violet-200 text-violet-700 hover:border-violet-400'}`}>
                {g} › {d}
              </button>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] font-semibold text-gray-700">{tax.groupLabel}</span>
          <select className="select w-full mt-1" value={v.categoryGroup}
            onChange={e => set({ categoryGroup: e.target.value, categoryDetail: '', categoryOther: '' })}>
            <option value="">Pilih…</option>
            {Object.keys(tax.groups).map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-semibold text-gray-700">{tax.detailLabel}</span>
          <select className="select w-full mt-1" value={v.categoryDetail} disabled={!v.categoryGroup}
            onChange={e => set({ categoryDetail: e.target.value, categoryOther: '' })}>
            <option value="">{v.categoryGroup ? 'Pilih…' : `Pilih ${tax.groupLabel.toLowerCase()} dulu`}</option>
            {details.map(d => <option key={d} value={d}>{d === OTHER ? 'Lainnya (tulis sendiri)' : d}</option>)}
          </select>
        </label>
      </div>

      {v.categoryDetail === OTHER && (
        <label className="block">
          <span className="text-[11px] font-semibold text-gray-700">Tulis jenisnya (tetap tercatat di bawah “{v.categoryGroup}”)</span>
          <input className="input w-full mt-1" maxLength={120} value={v.categoryOther}
            onChange={e => set({ categoryOther: e.target.value })} placeholder="mis. desain kostum maskot" />
        </label>
      )}
    </div>
  )
}

export function isCategoryComplete(v) {
  return !!(v?.categoryGroup && v?.categoryDetail && (v.categoryDetail !== OTHER || (v.categoryOther || '').trim()))
}
