'use client'
import { useState } from 'react'
import { MAX_TEXT } from '@/lib/waSlots'
import { MAX_ADDED, PERSONAL_MESSAGES, slotOptions } from '@/lib/waPersonalDefs'

const CHECK_ROW = 'flex min-h-[44px] items-center gap-3 text-sm text-gray-800'
const without = (list, id) => list.filter(x => x !== id)

/** Penerima satu kelompok: centang yang dikirimi, lalu tambah atau kecualikan orang. */
function RecipientGroup({ id, def, value, defaults, people, onChange }) {
  const { off, add } = value
  const person = uid => people.find(p => p.id === uid)
  const known = ids => ids.filter(person)
  const label = uid => `${person(uid).name}${person(uid).hasPhone ? '' : ' (belum ada nomor WA)'}`
  const row = (uid, checked, onToggle) => (
    <label key={uid} className={CHECK_ROW}>
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand-600" checked={checked} onChange={onToggle} />
      <span className="min-w-0 break-words">{label(uid)}</span>
    </label>
  )
  const picker = (name, text, options, onPick) => options.length > 0 && (
    <select aria-label={`${text}: ${def.label}`} id={`${id}-${name}`} className="select min-h-[44px] text-base sm:text-sm" value=""
      onChange={e => e.target.value && onPick(e.target.value)}>
      <option value="">{text}</option>
      {options.map(p => <option key={p.id} value={p.id}>{p.name}{p.hasPhone ? '' : ' (belum ada nomor WA)'}</option>)}
    </select>
  )
  const shown = def.rule ? off : defaults
  const taken = [...shown, ...add]
  const free = people.filter(p => !taken.includes(p.id))
  return (
    <div className="space-y-1">
      <p className="text-sm font-semibold text-gray-900">{def.label}</p>
      {def.rule && <p className="text-sm text-gray-600">Otomatis: {def.rule}</p>}
      {!def.rule && known(defaults).length === 0 && <p className="text-sm text-gray-600">Tidak ada penerima bawaan.</p>}
      {known(shown).map(uid => row(uid, !off.includes(uid), () =>
        onChange({ off: off.includes(uid) ? without(off, uid) : [...off, uid], add })))}
      {known(add).map(uid => row(uid, true, () => onChange({ off, add: without(add, uid) })))}
      <div className="space-y-2">
        {def.rule && picker('off', 'Kecualikan orang', free, uid => onChange({ off: [...off, uid], add }))}
        {def.add && add.length < MAX_ADDED && picker('add', 'Tambah penerima', free, uid => onChange({ off, add: [...add, uid] }))}
      </div>
    </div>
  )
}

// Ubah jam, penerima, dan isi satu pesan WA pribadi terjadwal; pratinjau lalu simpan.
export default function WaPersonalEditor({ id, name, config, post, onConfig }) {
  const def = PERSONAL_MESSAGES[id]
  const saved = config.personal[id]
  const people = config.people
  const defaults = config.recipients[id] || {}
  const [draft, setDraft] = useState(null)
  const [preview, setPreview] = useState(null) // { to, sample, texts }
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function run(kind, fn) {
    setBusy(kind); setError('')
    try { await fn() } catch (e) { setError(e.message) }
    setBusy('')
  }
  const close = () => { setDraft(null); setPreview(null); setError('') }
  const change = patch => { setDraft(d => ({ ...d, ...patch })); setPreview(null) }
  const toggle = () => run('toggle', async () => {
    onConfig((await post({ action: 'personal-save', key: id, input: { ...saved, enabled: !saved.enabled } })).config)
  })
  const showPreview = () => run('preview', async () => setPreview(await post({ action: 'personal-preview', key: id, input: draft })))
  const save = () => run('save', async () => {
    onConfig((await post({ action: 'personal-save', key: id, input: draft })).config)
    close()
  })

  const names = ids => ids.map(uid => people.find(p => p.id === uid)?.name).filter(Boolean)
  const multi = Object.keys(def.groups).length > 1
  const changes = kind => Object.entries(def.groups).flatMap(([g, d]) => {
    const list = names(saved.groups[g][kind])
    return list.length ? [`${list.join(', ')}${multi ? ` (${d.label})` : ''}`] : []
  }).join('; ')

  if (!draft) {
    return (
      <div className="py-1 space-y-2">
        {changes('add') && <p className="text-gray-600">Ditambah: {changes('add')}</p>}
        {changes('off') && <p className="text-gray-600">Tidak dikirim ke: {changes('off')}</p>}
        {!saved.enabled && <p className="font-semibold text-red-700">Dimatikan, tidak dikirim ke WA</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={() => { setDraft(saved); setError('') }} className="btn-secondary" aria-label={`Ubah ${name}`}>Ubah</button>
          <button type="button" disabled={!!busy} onClick={toggle} className="btn-secondary" aria-label={`${saved.enabled ? 'Matikan' : 'Nyalakan'} ${name}`}>
            {busy === 'toggle' ? 'Menyimpan...' : saved.enabled ? 'Matikan' : 'Nyalakan'}
          </button>
        </div>
        {error && <p className="text-red-600" role="alert">{error}</p>}
      </div>
    )
  }

  return (
    <div className="py-2 space-y-5">
      <div>
        <label className="label" htmlFor={`wap-${id}-slot`}>Jam kirim (WIB)</label>
        <select id={`wap-${id}-slot`} className="select min-h-[44px] text-base sm:text-sm" value={draft.slot} onChange={e => change({ slot: e.target.value })}>
          {slotOptions(id).map(s => <option key={s} value={s}>{s}{s === def.slot ? ' (bawaan)' : ''}</option>)}
        </select>
        {def.slotHint && <p className="mt-1 text-xs text-gray-500">{def.slotHint}</p>}
      </div>

      <fieldset className="space-y-3">
        <legend className="label">Dikirim ke</legend>
        {Object.entries(def.groups).map(([g, d]) => (
          <RecipientGroup key={g} id={`wap-${id}-${g}`} def={d} value={draft.groups[g]} defaults={defaults[g] || []} people={people}
            onChange={v => change({ groups: { ...draft.groups, [g]: v } })} />
        ))}
        {def.groupsHint && <p className="text-xs text-gray-500">{def.groupsHint}</p>}
        <p className="text-xs text-gray-500">Yang tidak dicentang tetap mendapat notifikasi di aplikasi.</p>
      </fieldset>

      {def.sections && (
        <fieldset>
          <legend className="label">Bagian isi</legend>
          {Object.entries(def.sections).map(([s, label]) => (
            <label key={s} className={CHECK_ROW}>
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand-600" checked={!draft.hide.includes(s)}
                onChange={() => change({ hide: draft.hide.includes(s) ? without(draft.hide, s) : [...draft.hide, s] })} />
              {label}
            </label>
          ))}
          {def.sectionsHint && <p className="text-xs text-gray-500">{def.sectionsHint}</p>}
        </fieldset>
      )}

      {Object.entries(def.fields).map(([f, d]) => (
        <div key={f}>
          <label className="label" htmlFor={`wap-${id}-${f}`}>{d.label}</label>
          <textarea id={`wap-${id}-${f}`} rows={d.default ? 5 : 2} maxLength={MAX_TEXT} className="input text-base sm:text-sm"
            value={draft.text[f]} onChange={e => change({ text: { ...draft.text, [f]: e.target.value } })} />
          {d.hint && <p className="text-xs text-gray-500">{d.hint}</p>}
          {d.default && draft.text[f] !== d.default && (
            <button type="button" onClick={() => change({ text: { ...draft.text, [f]: d.default } })} className="text-sm font-semibold text-brand-700 py-2">Kembalikan ke bawaan</button>
          )}
        </div>
      ))}

      {preview && (
        <div className="space-y-2" role="status">
          <p className="text-gray-700">
            {preview.sample ? 'Contoh pesan. Nama dan project diisi otomatis.' : preview.to ? `Pesan untuk ${preview.to}, dengan data saat ini:` : 'Tidak ada pesan untuk dikirim dengan pilihan ini.'}
          </p>
          {preview.texts.map((t, i) => <pre key={i} className="whitespace-pre-wrap break-words font-sans text-gray-800 bg-gray-50 rounded-xl p-3">{t}</pre>)}
        </div>
      )}
      {error && <p className="text-red-600" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {preview
          ? <button type="button" disabled={!!busy} onClick={save} className="btn-primary">{busy === 'save' ? 'Menyimpan...' : 'Simpan'}</button>
          : <button type="button" disabled={!!busy} onClick={showPreview} className="btn-primary">{busy === 'preview' ? 'Menyusun...' : 'Lihat pratinjau'}</button>}
        <button type="button" disabled={!!busy} onClick={close} className="btn-secondary">Batal</button>
      </div>
    </div>
  )
}
