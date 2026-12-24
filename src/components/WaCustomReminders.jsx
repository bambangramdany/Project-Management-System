'use client'
import { useState } from 'react'
import { CUSTOM_DAYS, CUSTOM_SLOTS, MAX_CUSTOM, MAX_NAME, MAX_TEXT } from '@/lib/waSlots'

const EMPTY = { name: '', text: '', days: [1, 2, 3, 4, 5], slot: '09.00', enabled: true }
const daysLabel = days => (days.length === 5 ? 'Senin sampai Jumat' : CUSTOM_DAYS.filter(([d]) => days.includes(d)).map(([, l]) => l).join(', '))

// Pengingat buatan sendiri ke grup WA: teks, hari, dan jam.
export default function WaCustomReminders({ items, post, onConfig }) {
  const [form, setForm] = useState(null)
  const [preview, setPreview] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(fn) {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e.message) }
    setBusy(false)
  }
  const set = patch => { setForm(f => ({ ...f, ...patch })); setPreview('') }
  const open = item => { setForm(item); setPreview(''); setError(''); setConfirmDelete(null) }
  const showPreview = () => run(async () => setPreview((await post({ action: 'custom-preview', input: form })).text))
  const save = () => run(async () => {
    onConfig((await post({ action: 'custom-save', input: form })).config)
    setForm(null); setPreview('')
  })
  const toggle = c => run(async () => onConfig((await post({ action: 'custom-save', input: { ...c, enabled: !c.enabled } })).config))
  const remove = id => run(async () => {
    onConfig((await post({ action: 'custom-delete', id })).config)
    setConfirmDelete(null)
  })

  return (
    <div className="card p-4 sm:p-5 space-y-3">
      <div>
        <h2 className="text-base font-semibold text-gray-900">Pengingat sendiri ke grup</h2>
        <p className="text-sm text-gray-500">Dikirim ke grup terpilih pada hari dan jam yang kamu pilih. Hari libur dilewati.</p>
      </div>

      {items.length > 0 && (
        <ul className="divide-y divide-gray-100">
          {items.map(c => (
            <li key={c.id} className="py-3 text-sm space-y-1">
              <p className="font-semibold text-gray-900 break-words">{c.name}</p>
              <p className="text-gray-700">{daysLabel(c.days)}, {c.slot}</p>
              <p className="text-gray-600 whitespace-pre-wrap break-words">{c.text}</p>
              {!c.enabled && <p className="font-semibold text-red-700">Dimatikan</p>}
              {!form && (confirmDelete === c.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-gray-700">Hapus pengingat ini?</span>
                  <button type="button" disabled={busy} onClick={() => remove(c.id)} className="btn-primary">Ya, hapus</button>
                  <button type="button" disabled={busy} onClick={() => setConfirmDelete(null)} className="btn-secondary">Batal</button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => open(c)} className="btn-secondary">Ubah</button>
                  <button type="button" disabled={busy} onClick={() => toggle(c)} className="btn-secondary">{c.enabled ? 'Matikan' : 'Nyalakan'}</button>
                  <button type="button" disabled={busy} onClick={() => setConfirmDelete(c.id)} className="text-red-600 px-2 py-2 hover:underline">Hapus</button>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}

      {!form && (items.length < MAX_CUSTOM
        ? <button type="button" disabled={busy} onClick={() => open(EMPTY)} className="btn-primary">Tambah pengingat</button>
        : <p className="text-sm text-gray-600">Sudah {MAX_CUSTOM} pengingat. Hapus satu untuk menambah.</p>)}

      {form && (
        <div className="space-y-3 border-t border-gray-100 pt-3">
          <div>
            <label className="label" htmlFor="wa-custom-name">Judul</label>
            <input id="wa-custom-name" className="input text-base sm:text-sm" maxLength={MAX_NAME} value={form.name} onChange={e => set({ name: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="wa-custom-text">Isi pesan</label>
            <textarea id="wa-custom-text" rows={4} maxLength={MAX_TEXT} className="input text-base sm:text-sm" value={form.text} onChange={e => set({ text: e.target.value })} />
          </div>
          <fieldset>
            <legend className="label">Hari</legend>
            <div className="flex flex-wrap gap-x-4">
              {CUSTOM_DAYS.map(([d, l]) => (
                <label key={d} className="flex items-center gap-2 py-2 text-sm text-gray-800">
                  <input type="checkbox" className="w-5 h-5" checked={form.days.includes(d)}
                    onChange={e => set({ days: e.target.checked ? [...form.days, d] : form.days.filter(x => x !== d) })} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor="wa-custom-slot">Jam (WIB)</label>
            <select id="wa-custom-slot" className="select text-base sm:text-sm" value={form.slot} onChange={e => set({ slot: e.target.value })}>
              {CUSTOM_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {preview && <pre className="whitespace-pre-wrap break-words font-sans text-sm text-gray-800 bg-gray-50 rounded-xl p-3">{preview}</pre>}
          <div className="flex flex-wrap gap-2">
            {preview
              ? <button type="button" disabled={busy} onClick={save} className="btn-primary">{busy ? 'Menyimpan...' : 'Simpan'}</button>
              : <button type="button" disabled={busy} onClick={showPreview} className="btn-primary">{busy ? 'Menyusun...' : 'Lihat pratinjau'}</button>}
            <button type="button" disabled={busy} onClick={() => { setForm(null); setPreview(''); setError('') }} className="btn-secondary">Batal</button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  )
}
