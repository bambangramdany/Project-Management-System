'use client'
import { useState } from 'react'
import { MAX_TEXT } from '@/lib/waSlots'

// Ubah teks satu pesan grup, pratinjau, simpan, dan nyala/mati.
export default function WaMessageEditor({ id, message, post, onConfig }) {
  const [draft, setDraft] = useState(null) // { field: teks } saat sedang diubah
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const saved = Object.fromEntries(message.fields.map(f => [f.name, f.value]))

  async function run(name, fn) {
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError(e.message) }
    setBusy('')
  }

  const toggle = () => run('toggle', async () => {
    onConfig((await post({ action: 'message-save', key: id, input: { ...saved, enabled: !message.enabled } })).config)
  })
  const showPreview = () => run('preview', async () => {
    setPreview((await post({ action: 'message-preview', key: id, input: draft })).text)
  })
  const save = () => run('save', async () => {
    onConfig((await post({ action: 'message-save', key: id, input: { ...draft, enabled: message.enabled } })).config)
    setDraft(null); setPreview('')
  })
  function change(name, value) { setDraft(d => ({ ...d, [name]: value })); setPreview('') }

  return (
    <div className="py-1 space-y-2">
      {!message.enabled && <p className="font-semibold text-red-700">Dimatikan, tidak dikirim ke grup</p>}
      {!draft ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={() => { setDraft(saved); setError('') }} className="btn-secondary">Ubah teks</button>
          <button type="button" disabled={!!busy} onClick={toggle} className="btn-secondary">
            {busy === 'toggle' ? 'Menyimpan...' : message.enabled ? 'Matikan' : 'Nyalakan'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {message.fields.map(f => (
            <div key={f.name}>
              <label className="label" htmlFor={`wa-${id}-${f.name}`}>{f.label}</label>
              <textarea id={`wa-${id}-${f.name}`} rows={4} maxLength={MAX_TEXT} className="input text-base sm:text-sm"
                value={draft[f.name]} onChange={e => change(f.name, e.target.value)} />
              {f.hint && <p className="text-xs text-gray-500">{f.hint}</p>}
              {f.default && draft[f.name] !== f.default && (
                <button type="button" onClick={() => change(f.name, f.default)} className="text-sm font-semibold text-brand-700 py-2">Kembalikan ke bawaan</button>
              )}
            </div>
          ))}
          <p className="text-xs text-gray-500">Judul, daftar nama, angka, tanggal, dan link diisi otomatis.</p>
          {preview && <pre className="whitespace-pre-wrap break-words font-sans text-gray-800 bg-gray-50 rounded-xl p-3">{preview}</pre>}
          <div className="flex flex-wrap gap-2">
            {preview
              ? <button type="button" disabled={!!busy} onClick={save} className="btn-primary">{busy === 'save' ? 'Menyimpan...' : 'Simpan'}</button>
              : <button type="button" disabled={!!busy} onClick={showPreview} className="btn-primary">{busy === 'preview' ? 'Menyusun...' : 'Lihat pratinjau'}</button>}
            <button type="button" disabled={!!busy} onClick={() => { setDraft(null); setPreview(''); setError('') }} className="btn-secondary">Batal</button>
          </div>
        </div>
      )}
      {error && <p className="text-red-600" role="alert">{error}</p>}
    </div>
  )
}
