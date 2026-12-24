'use client'
import { useState, useEffect, useRef } from 'react'
import { MOM_FILE_ACCEPT, MOM_FILE_MAX_BYTES, MOM_FILE_MIME, MOM_WRITE_ROLES, momFileExt } from '@/lib/momFields'

const fmtDate = d => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

const newPoint = () => ({ key: Math.random().toString(36).slice(2), description: '', detail: '', followUp: '', assigneeId: '', picName: '', external: '', dueDate: '' })
const emptyForm = () => ({ date: '', type: 'CLIENT', title: '', location: '', clientAttendees: '', attendees: [], notes: '', actionItems: [newPoint()], removedItemIds: [] })
const isBlank = p => !p.id && !['description', 'detail', 'followUp', 'assigneeId', 'picName', 'dueDate'].some(k => p[k]?.trim())

const taggedOf = note => { try { return JSON.parse(note.attendees || '[]') } catch { return [] } }
const clientsOf = note => (note.clientAttendees || '').split('\n').map(s => s.trim()).filter(Boolean)

const noteToForm = note => ({
  date: note.date ? String(note.date).slice(0, 10) : '',
  type: note.type || 'CLIENT',
  title: note.title || '',
  location: note.location || '',
  clientAttendees: note.clientAttendees || '',
  attendees: taggedOf(note),
  notes: note.notes || '',
  actionItems: note.actionItems.map(a => ({
    key: a.id, id: a.id, hasTask: !!a.taskId,
    description: a.description || '', detail: a.detail || '', followUp: a.followUp || '',
    assigneeId: a.assigneeId || '', picName: a.picName || '',
    external: !a.picName ? '' : clientsOf(note).includes(a.picName) ? 'list' : 'other',
    dueDate: a.dueDate ? String(a.dueDate).slice(0, 10) : '',
  })),
  removedItemIds: [],
})

function missingFields(form, fileCount) {
  const points = form.actionItems.filter(p => !isBlank(p))
  return [
    !form.title.trim() && 'Agenda',
    !form.date && 'Tanggal',
    !form.location.trim() && 'Lokasi',
    form.type === 'CLIENT' && !form.clientAttendees.trim() && 'Peserta meeting (client)',
    form.attendees.length === 0 && 'Peserta meeting (Watermark)',
    points.some(p => !p.description.trim()) && 'Talking point pada baris yang sudah diisi',
    // kalau notulennya sudah berupa file, talking point boleh kosong
    points.length === 0 && fileCount === 0 && 'Minimal 1 talking point (atau upload file MoM)',
  ].filter(Boolean)
}

async function api(url, options) {
  const res = await fetch(url, options)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Gagal (${res.status})`)
  return data
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

async function uploadFile(base, noteId, file) {
  const url = `${base}/${noteId}/files`
  const meta = { name: file.name, size: file.size }
  const sign = await api(url, json('POST', { action: 'sign', ...meta }))
  const put = await fetch(sign.signedUrl, { method: 'PUT', headers: { 'content-type': sign.contentType }, body: file })
  if (!put.ok) throw new Error(`${file.name}: upload gagal (${put.status})`)
  return api(url, json('POST', { action: 'confirm', path: sign.path, ...meta }))
}

export default function MomSection({ project, session, team, canManage, onProjectUpdated }) {
  const base = `/api/projects/${project.id}/meeting-notes`
  const draftKey = `mom-draft:${session?.user?.id}:${project.id}`
  const [notes, setNotes] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [form, setForm] = useState(null) // null = form tertutup
  const [editingId, setEditingId] = useState(null)
  const [pending, setPending] = useState([]) // File yang belum di-upload
  const [saving, setSaving] = useState(false)
  const [expanded, setExpanded] = useState(null)
  const [restored, setRestored] = useState(false)
  const dirty = useRef(false)

  const canWrite = session && MOM_WRITE_ROLES.includes(session.user?.role)
  const projectPeople = [project.pic, ...(project.members || []).map(m => m.user)].filter(Boolean)
    .filter((u, i, all) => all.findIndex(x => x.id === u.id) === i)
  const nameById = Object.fromEntries([...(team || []), ...projectPeople].map(u => [u.id, u.name]))
  const editingNote = notes.find(n => n.id === editingId)

  async function load() {
    try { setNotes(await api(base)); setLoaded(true) } catch (e) { console.error(e) }
  }
  useEffect(() => { load() }, [project.id])

  // Draf otomatis: ketikan saat meeting tidak hilang kalau pindah tab atau halaman ter-refresh.
  useEffect(() => {
    if (!session?.user?.id) return
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) || 'null')
      if (draft?.form) { setForm(draft.form); setEditingId(draft.editingId); setRestored(true); dirty.current = true }
    } catch {}
  }, [draftKey])
  useEffect(() => {
    if (!form || !dirty.current) return
    try { localStorage.setItem(draftKey, JSON.stringify({ form, editingId })) } catch {}
  }, [form, editingId, draftKey])

  const change = patch => { dirty.current = true; setForm(f => ({ ...f, ...patch })) }
  const changePoint = (key, patch) => { dirty.current = true; setForm(f => ({ ...f, actionItems: f.actionItems.map(p => p.key === key ? { ...p, ...patch } : p) })) }
  const addPoint = () => { dirty.current = true; setForm(f => ({ ...f, actionItems: [...f.actionItems, newPoint()] })) }
  const removePoint = p => {
    if (!isBlank(p) && !confirm('Hapus talking point ini?')) return
    dirty.current = true
    setForm(f => ({ ...f, actionItems: f.actionItems.filter(x => x.key !== p.key), removedItemIds: p.id ? [...f.removedItemIds, p.id] : f.removedItemIds }))
  }
  // Nilai dropdown PIC: id user (internal), "ext:<nama>" (peserta client), atau "other" (ketik nama)
  const pickPic = (key, value) => changePoint(key,
    value === 'other' ? { assigneeId: '', picName: '', external: 'other' }
      : value.startsWith('ext:') ? { assigneeId: '', picName: value.slice(4), external: 'list' }
      : { assigneeId: value, picName: '', external: '' })
  const toggleAttendee = id => change({ attendees: form.attendees.includes(id) ? form.attendees.filter(x => x !== id) : [...form.attendees, id] })

  function open(note) {
    if (form && dirty.current && !confirm('Buang isian MoM yang sedang diketik?')) return
    closeForm()
    setForm(note ? noteToForm(note) : emptyForm())
    setEditingId(note?.id ?? null)
    setTimeout(() => document.getElementById('mom-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  function closeForm() {
    dirty.current = false
    try { localStorage.removeItem(draftKey) } catch {}
    setForm(null); setEditingId(null); setPending([]); setRestored(false)
  }

  function cancel() {
    if (dirty.current && !confirm('Buang isian MoM yang belum disimpan?')) return
    closeForm()
  }

  function pickFiles(e) {
    const picked = [...e.target.files]
    e.target.value = ''
    const bad = picked.find(f => !MOM_FILE_MIME[momFileExt(f.name)] || f.size > MOM_FILE_MAX_BYTES)
    if (bad) { alert(`${bad.name}: hanya PDF, DOC, atau DOCX maksimal ${MOM_FILE_MAX_BYTES / 1024 / 1024} MB.`); return }
    setPending(p => [...p, ...picked])
  }

  async function save() {
    const missing = missingFields(form, pending.length + (editingNote?.files?.length || 0))
    if (missing.length) { alert(`Belum lengkap:\n• ${missing.join('\n• ')}`); return }
    setSaving(true)
    try {
      const payload = {
        ...form,
        clientAttendees: form.type === 'CLIENT' ? form.clientAttendees : '',
        actionItems: form.actionItems.filter(p => !isBlank(p)),
      }
      const note = editingId
        ? await api(`${base}/${editingId}`, json('PATCH', payload))
        : await api(base, json('POST', payload))
      // MoM sudah tersimpan: pindah ke mode edit, supaya kalau upload gagal
      // menekan Simpan lagi tidak membuat MoM dobel.
      setEditingId(note.id)
      setForm(noteToForm(note))
      setNotes(list => [note, ...list.filter(n => n.id !== note.id)])
      for (const file of pending) {
        await uploadFile(base, note.id, file)
        setPending(p => p.filter(f => f !== file))
      }
      closeForm()
      setExpanded(note.id)
    } catch (e) {
      alert(e.message)
    } finally {
      setSaving(false)
      load()
    }
  }

  async function removeNote(noteId) {
    if (!confirm('Hapus catatan meeting ini beserta lampirannya?')) return
    try {
      await api(`${base}/${noteId}`, { method: 'DELETE' })
      if (noteId === editingId) closeForm()
    } catch (e) { alert(e.message) }
    load()
  }

  async function removeFile(noteId, file) {
    if (!confirm(`Hapus lampiran "${file.name}"?`)) return
    try { await api(`${base}/${noteId}/files`, json('DELETE', { path: file.path })) } catch (e) { alert(e.message) }
    load()
  }

  async function convertToTask(noteId, itemId) {
    try {
      await api(`${base}/${noteId}/action-items/${itemId}/convert-task`, { method: 'POST' })
      load(); onProjectUpdated?.()
    } catch (e) { alert(e.message) }
  }

  const fileList = (note, removable) => (note.files || []).map(f => (
    <div key={f.path} className="flex items-center gap-2 text-xs">
      <a href={`${base}/${note.id}/files?path=${encodeURIComponent(f.path)}`} target="_blank" rel="noreferrer"
        className="text-brand-600 hover:underline break-all">📎 {f.name}</a>
      {removable && <button type="button" onClick={() => removeFile(note.id, f)} className="text-red-600 hover:underline shrink-0">Hapus</button>}
    </div>
  ))

  return (
    <div className="card">
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-800">Minutes of Meeting (MoM)</p>
          <p className="text-xs text-gray-400">Catatan rapat klien maupun internal</p>
        </div>
        {canWrite && !form && <button onClick={() => open(null)} className="btn-primary text-xs px-3 py-1.5 shrink-0">+ Tambah MoM</button>}
      </div>

      {form && canWrite && (
        <div id="mom-form" className="border-t border-gray-100 p-4 space-y-4 bg-gray-50">
          {editingId && <p className="text-sm font-semibold text-brand-700">Edit MoM: {editingNote?.title || form.title}</p>}
          {restored && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Draf yang belum disimpan dipulihkan. Lampiran perlu dipilih ulang.</p>}

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <div className="sm:col-span-4">
              <label className="label">Agenda *</label>
              <input aria-label="Agenda" className="input" placeholder="cth: Kick-off Meeting" value={form.title} onChange={e => change({ title: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Tipe</label>
              <select aria-label="Tipe" className="select" value={form.type} onChange={e => change({ type: e.target.value })}>
                <option value="CLIENT">Meeting Klien</option>
                <option value="INTERNAL">Brainstorming Internal</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Tanggal *</label>
              <input aria-label="Tanggal" type="date" className="input" value={form.date} onChange={e => change({ date: e.target.value })} />
            </div>
            <div className="sm:col-span-4">
              <label className="label">Lokasi *</label>
              <input aria-label="Lokasi" className="input" placeholder="cth: Kantor klien, Zoom" value={form.location} onChange={e => change({ location: e.target.value })} />
            </div>
          </div>

          {form.type === 'CLIENT' && (
            <div>
              <label className="label">Peserta meeting (client) * <span className="font-normal text-gray-500">satu nama per baris</span></label>
              <textarea aria-label="Peserta meeting client" className="input min-h-[72px]" placeholder={'cth: Ibu Sari (Corporate Secretary)\nBapak Andi (Procurement)'}
                value={form.clientAttendees} onChange={e => change({ clientAttendees: e.target.value })} />
            </div>
          )}

          <div>
            <label className="label">Peserta meeting (Watermark) * <span className="font-normal text-gray-500">mereka dapat notifikasi & ringkasan MoM</span></label>
            <div className="flex flex-wrap gap-1.5">
              {projectPeople.map(u => {
                const on = form.attendees.includes(u.id)
                return (
                  <button key={u.id} type="button" onClick={() => toggleAttendee(u.id)} aria-pressed={on}
                    className={`text-xs px-2.5 py-1.5 rounded-full border transition-colors ${on ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-brand-300'}`}>
                    {on ? '✓ ' : '@'}{u.name}
                  </button>
                )
              })}
              {form.attendees.filter(id => !projectPeople.some(u => u.id === id)).map(id => (
                <button key={id} type="button" onClick={() => toggleAttendee(id)}
                  className="text-xs px-2.5 py-1.5 rounded-full border bg-brand-600 border-brand-600 text-white">✓ {nameById[id] || 'Anggota'} ✕</button>
              ))}
              <select aria-label="Tambah peserta lain" className="select text-xs w-auto" value="" onChange={e => { if (e.target.value) toggleAttendee(e.target.value) }}>
                <option value="">+ Orang lain…</option>
                {(team || []).filter(u => !projectPeople.some(p => p.id === u.id) && !form.attendees.includes(u.id)).map(u => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <p className="label mb-0">Pembahasan</p>
            {form.actionItems.map((p, idx) => (
              <fieldset key={p.key} className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-500">Poin {idx + 1}{p.hasTask ? ' · sudah jadi task (task tidak ikut berubah)' : ''}</span>
                  {!p.hasTask && <button type="button" onClick={() => removePoint(p)} className="text-xs text-red-600 hover:underline">Hapus</button>}
                </div>
                <input aria-label={`Talking point ${idx + 1}`} className="input text-sm font-medium" placeholder="Talking point" autoFocus={idx > 0 && isBlank(p)}
                  value={p.description} onChange={e => changePoint(p.key, { description: e.target.value })} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <textarea aria-label={`Penjelasan ${idx + 1}`} className="input text-sm min-h-[72px]" placeholder="Penjelasan / rincian"
                    value={p.detail} onChange={e => changePoint(p.key, { detail: e.target.value })} />
                  <textarea aria-label={`Tindak lanjut ${idx + 1}`} className="input text-sm min-h-[72px]" placeholder="Tindak lanjut"
                    value={p.followUp} onChange={e => changePoint(p.key, { followUp: e.target.value })} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <select aria-label={`PIC ${idx + 1}`} className="select text-sm"
                      value={p.external === 'other' ? 'other' : p.external === 'list' ? `ext:${p.picName}` : p.assigneeId}
                      onChange={e => pickPic(p.key, e.target.value)}>
                      <option value="">Pilih PIC...</option>
                      <optgroup label="Watermark">
                        {(team || []).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </optgroup>
                      <optgroup label="Eksternal">
                        {[...new Set([...clientsOf(form), ...(p.external === 'list' ? [p.picName] : [])])].map(name => (
                          <option key={name} value={`ext:${name}`}>{name}</option>
                        ))}
                        <option value="other">Lainnya (vendor, hotel, dll) — ketik nama</option>
                      </optgroup>
                    </select>
                    {p.external === 'other' && (
                      <input aria-label={`Nama PIC eksternal ${idx + 1}`} className="input text-sm" placeholder="cth: Hotel Mulia (Ibu Rina)"
                        value={p.picName} onChange={e => changePoint(p.key, { picName: e.target.value })} />
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-gray-500">
                    Deadline
                    <input type="date" className="input text-sm flex-1" value={p.dueDate} onChange={e => changePoint(p.key, { dueDate: e.target.value })} />
                  </label>
                </div>
              </fieldset>
            ))}
            <button type="button" onClick={addPoint} className="w-full border border-dashed border-gray-300 rounded-xl py-2 text-sm text-brand-600 hover:border-brand-300 hover:bg-white">+ Tambah talking point</button>
          </div>

          <div>
            <label className="label">Catatan tambahan <span className="font-normal text-gray-500">(opsional)</span></label>
            <textarea aria-label="Catatan tambahan" className="input min-h-[60px]" value={form.notes} onChange={e => change({ notes: e.target.value })} />
          </div>

          <div className="space-y-1">
            <p className="label mb-0">File MoM <span className="font-normal text-gray-500">(PDF / DOC / DOCX, maks. {MOM_FILE_MAX_BYTES / 1024 / 1024} MB)</span></p>
            {editingNote && fileList(editingNote, true)}
            {pending.map((f, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-gray-700">
                <span className="break-all">📎 {f.name}</span>
                <button type="button" onClick={() => setPending(p => p.filter(x => x !== f))} className="text-red-600 hover:underline shrink-0">Batal</button>
              </div>
            ))}
            <label className="btn-secondary text-xs px-3 py-1.5 inline-block cursor-pointer">
              + Upload file
              <input type="file" accept={MOM_FILE_ACCEPT} multiple className="sr-only" onChange={pickFiles} />
            </label>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button onClick={save} disabled={saving} className="btn-primary text-sm">{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan MoM'}</button>
            <button onClick={cancel} disabled={saving} className="text-sm text-gray-500 hover:underline">Batal</button>
            <span className="text-xs text-gray-400">Draf tersimpan otomatis di perangkat ini.</span>
          </div>
        </div>
      )}

      {!loaded && <p className="text-sm text-gray-400 text-center py-6">Memuat...</p>}
      {loaded && notes.length === 0 && !form && <p className="text-sm text-gray-400 text-center py-6">Belum ada catatan meeting</p>}
      {notes.map(note => {
        const people = taggedOf(note)
        const clients = clientsOf(note)
        return (
          <div key={note.id} className="border-t border-gray-100">
            <button className="w-full px-4 py-3 text-left flex items-start gap-3 hover:bg-gray-50 transition-colors"
              aria-expanded={expanded === note.id} onClick={() => setExpanded(expanded === note.id ? null : note.id)}>
              <div className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${note.type === 'CLIENT' ? 'bg-sky-400' : 'bg-brand-400'}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-gray-800">{note.title}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${note.type === 'CLIENT' ? 'bg-sky-50 text-sky-600' : 'bg-brand-50 text-brand-600'}`}>{note.type === 'CLIENT' ? 'Klien' : 'Internal'}</span>
                  {note.actionItems.length > 0 && <span className="text-xs text-gray-400">{note.actionItems.length} poin</span>}
                  {note.files?.length > 0 && <span className="text-xs text-gray-400">📎 {note.files.length}</span>}
                </div>
                <p className="text-xs text-gray-400 mt-0.5">{fmtDate(note.date)}{note.location ? ` · ${note.location}` : ''} · oleh {note.createdBy?.name}</p>
              </div>
              <span className="text-gray-300 text-xs">{expanded === note.id ? '▲' : '▼'}</span>
            </button>

            {expanded === note.id && (
              <div className="px-4 pb-4 space-y-3">
                {clients.length > 0 && <p className="text-xs text-gray-600"><span className="font-medium text-gray-500">Peserta client:</span> {clients.join(', ')}</p>}
                {people.length > 0 && <p className="text-xs text-gray-600"><span className="font-medium text-gray-500">Peserta Watermark:</span> {people.map(id => nameById[id] || 'Anggota').join(', ')}</p>}

                {note.actionItems.length > 0 && (
                  <div className="border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100">
                    <div className="hidden md:grid grid-cols-[1.2fr_1.6fr_.8fr_1.4fr_.8fr] gap-3 px-3 py-2 bg-gray-50 text-xs font-semibold text-gray-500">
                      <span>Talking point</span><span>Penjelasan / rincian</span><span>PIC</span><span>Tindak lanjut</span><span>Deadline</span>
                    </div>
                    {note.actionItems.map(a => (
                      <div key={a.id} className="grid grid-cols-1 md:grid-cols-[1.2fr_1.6fr_.8fr_1.4fr_.8fr] gap-1 md:gap-3 px-3 py-2 text-sm text-gray-700">
                        <p className={`font-medium break-words ${a.task?.status === 'DONE' ? 'line-through text-gray-400' : ''}`}>{a.description}</p>
                        <p className="whitespace-pre-wrap break-words">{a.detail || <span className="hidden md:inline text-gray-300">–</span>}</p>
                        <p className="text-xs md:text-sm">{a.assignee || a.picName
                          ? <><span className="md:hidden text-gray-400">PIC: </span>{a.assignee?.name || a.picName}{a.picName && <span className="ml-1 text-xs text-amber-700">(eksternal)</span>}</>
                          : <span className="hidden md:inline text-gray-300">–</span>}</p>
                        <div>
                          {a.followUp ? <p className="whitespace-pre-wrap break-words"><span className="md:hidden text-xs text-gray-400">Tindak lanjut: </span>{a.followUp}</p> : <span className="hidden md:inline text-gray-300">–</span>}
                          {a.taskId
                            ? <span className="text-xs text-green-600">✓ Task dibuat</span>
                            : canManage && <button onClick={() => convertToTask(note.id, a.id)} className="block text-xs text-brand-600 hover:underline">→ Buat Task</button>}
                        </div>
                        <p className="text-xs md:text-sm">{a.dueDate ? <><span className="md:hidden text-gray-400">Deadline: </span>{fmtDate(a.dueDate)}</> : <span className="hidden md:inline text-gray-300">–</span>}</p>
                      </div>
                    ))}
                  </div>
                )}

                {note.notes && (
                  <div className="bg-gray-50 rounded-lg p-3">
                    <p className="text-xs text-gray-500 mb-1 font-medium">Catatan</p>
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{note.notes}</p>
                  </div>
                )}
                {note.files?.length > 0 && <div className="space-y-1">{fileList(note, false)}</div>}
                {canWrite && (
                  <div className="flex gap-4">
                    <button onClick={() => open(note)} className="text-xs text-brand-600 hover:underline">Edit MoM / upload file</button>
                    <button onClick={() => removeNote(note.id)} className="text-xs text-red-600 hover:underline">Hapus catatan ini</button>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
