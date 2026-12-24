'use client'
import { useState } from 'react'
import Dialog from '@/components/Dialog'
import { CATEGORY_LABEL, EO_CATEGORIES, PH_CATEGORIES } from '@/lib/constants'
import { dayKey } from '@/lib/eventDates'
import { picOptions } from '@/lib/projectPic'
import { followEndDate } from '@/lib/followEndDate'

const CUSTOM = '__CUSTOM__'

/** Satu form untuk nama, kategori, client, PIC, dan tanggal project. Hanya kolom yang berubah yang dikirim. */
export default function ProjectEditDialog({ project, clients, team, hasSchedule, onClose, onSaved }) {
  const categories = project.division === 'PH' ? PH_CATEGORIES : EO_CATEGORIES
  const initial = {
    name: project.name || '',
    category: project.category || '',
    clientId: project.client?.id || '',
    picId: project.pic?.id || '',
    briefDate: dayKey(project.briefDate),
    submitDate: dayKey(project.submitDate),
    submitDate2: dayKey(project.submitDate2),
    startDate: dayKey(project.startDate),
    endDate: dayKey(project.endDate),
  }
  const [form, setForm] = useState(initial)
  const [customCategory, setCustomCategory] = useState('')
  const [round2, setRound2] = useState(!!initial.submitDate2)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  async function save(e) {
    e.preventDefault()
    const next = { ...form, name: form.name.trim(), category: form.category === CUSTOM ? customCategory.trim() : form.category }
    if (!next.name) { setError('Nama project wajib diisi.'); return }
    if (!next.category) { setError('Kategori wajib diisi.'); return }
    if (next.startDate && next.endDate && next.endDate < next.startDate) { setError('Tanggal selesai tidak boleh sebelum tanggal event.'); return }

    const patch = {}
    for (const key of Object.keys(initial)) {
      if (hasSchedule && (key === 'startDate' || key === 'endDate')) continue
      if (next[key] !== initial[key]) patch[key] = next[key] || null
    }
    if (Object.keys(patch).length === 0) { onClose(); return }

    setSaving(true)
    setError('')
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => null)
    if (res?.ok) { onSaved(); return }
    setSaving(false)
    setError('Perubahan belum tersimpan. Coba lagi.')
  }

  return (
    <Dialog
      title="Edit project"
      wide
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary min-h-[44px]">Batal</button>
          <button type="submit" form="form-edit-project" disabled={saving} className="btn-primary min-h-[44px]">{saving ? 'Menyimpan...' : 'Simpan'}</button>
        </>
      }
    >
      <form id="form-edit-project" onSubmit={save} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label htmlFor="edit-nama" className="label">Nama project</label>
          <input id="edit-nama" className="input" value={form.name} onChange={set('name')} />
        </div>
        <div className="col-span-2">
          <label htmlFor="edit-kategori" className="label">Kategori</label>
          <select id="edit-kategori" className="select" value={form.category} onChange={set('category')}>
            {!categories.includes(initial.category) && (
              <option value={initial.category}>{CATEGORY_LABEL[initial.category] || initial.category.replace(/_/g, ' ') || 'Pilih kategori'}</option>
            )}
            {categories.map(k => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}
            <option value={CUSTOM}>Kategori lain (tulis sendiri)</option>
          </select>
          {form.category === CUSTOM && (
            <input aria-label="Nama kategori" className="input mt-2" placeholder="Nama kategori" value={customCategory} onChange={e => setCustomCategory(e.target.value)} />
          )}
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor="edit-client" className="label">Client</label>
          <select id="edit-client" className="select" value={form.clientId} onChange={set('clientId')}>
            <option value="" disabled={!!initial.clientId}>Pilih client</option>
            {project.client && !clients.some(c => c.id === project.client.id) && <option value={project.client.id}>{project.client.name}</option>}
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor="edit-pic" className="label">PIC</label>
          <select id="edit-pic" className="select" value={form.picId} onChange={set('picId')}>
            <option value="">Belum ada PIC</option>
            {picOptions(team, project.division, project.pic).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-brief" className="label">Tanggal brief</label>
          <input id="edit-brief" type="date" className="input" value={form.briefDate} onChange={set('briefDate')} />
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-submit" className="label">Submit proposal{round2 && ' (round 1)'}</label>
          <input id="edit-submit" type="date" className="input" value={form.submitDate} onChange={set('submitDate')} />
          {!round2 && (
            <button type="button" onClick={() => setRound2(true)} className="mt-1 py-1 text-xs text-brand-700 underline">Ada round 2</button>
          )}
        </div>
        {round2 && (
          <div className="col-span-2 sm:col-span-1 sm:col-start-2">
            <label htmlFor="edit-submit2" className="label">Submit proposal (round 2)</label>
            <input id="edit-submit2" type="date" className="input" value={form.submitDate2} onChange={set('submitDate2')} />
            <button type="button" onClick={() => { setRound2(false); setForm(f => ({ ...f, submitDate2: '' })) }} className="mt-1 py-1 text-xs text-gray-500 underline">Hapus round 2</button>
          </div>
        )}
        {hasSchedule ? (
          <p className="col-span-2 text-sm text-gray-500">Tanggal event mengikuti Jadwal pelaksanaan di halaman project.</p>
        ) : (
          <>
            <div className="min-w-0">
              <label htmlFor="edit-mulai" className="label">Tanggal event</label>
              <input id="edit-mulai" type="date" className="input" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value, endDate: followEndDate(f.startDate, e.target.value, f.endDate) }))} />
            </div>
            <div className="min-w-0">
              <label htmlFor="edit-selesai" className="label">Tanggal selesai</label>
              <input id="edit-selesai" type="date" className="input" min={form.startDate || undefined} value={form.endDate} onChange={set('endDate')} />
            </div>
          </>
        )}
        {error && <p role="alert" className="col-span-2 text-sm font-medium text-red-700">{error}</p>}
      </form>
    </Dialog>
  )
}
