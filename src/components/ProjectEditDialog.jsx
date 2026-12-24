'use client'
import { useState } from 'react'
import Link from 'next/link'
import Dialog from '@/components/Dialog'
import TeamChipsGrouped from '@/components/TeamChipsGrouped'
import { CATEGORY_LABEL, EO_CATEGORIES, PH_CATEGORIES, EO_STATUS_PIPELINE, PH_STATUS_PIPELINE, STATUS_LABEL } from '@/lib/constants'
import { dayKey } from '@/lib/eventDates'
import { picOptions, canBePic } from '@/lib/projectPic'
import { followEndDate } from '@/lib/followEndDate'

const CUSTOM = '__CUSTOM__'

const formValues = project => ({
  name: project.name || '',
  division: project.division || 'EVENT',
  status: project.status,
  category: project.category || '',
  clientId: project.client?.id || '',
  picId: project.pic?.id || '',
  briefDate: dayKey(project.briefDate),
  submitDate: dayKey(project.submitDate),
  submitDate2: dayKey(project.submitDate2),
  startDate: dayKey(project.startDate),
  endDate: dayKey(project.endDate),
})
const memberIdsOf = project => (project.members || []).map(m => m.user?.id).filter(Boolean)

/**
 * Satu-satunya form edit project, dipakai di daftar Projects dan halaman detail.
 * Hanya yang diubah yang dikirim, supaya perubahan orang lain tidak tertimpa data lama.
 */
export default function ProjectEditDialog({ project, clients, team, hasSchedule, canDelete = false, onClose, onSaved, onDeleted }) {
  // Dibekukan saat form dibuka: project bisa dimuat ulang di belakang form.
  const [initial] = useState(() => formValues(project))
  const [initialMembers] = useState(() => memberIdsOf(project))
  const [form, setForm] = useState(initial)
  const [memberIds, setMemberIds] = useState(initialMembers)
  const [customCategory, setCustomCategory] = useState('')
  const [round2, setRound2] = useState(!!initial.submitDate2)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  const isPH = form.division === 'PH'
  const categories = isPH ? PH_CATEGORIES : EO_CATEGORIES
  // Nilai di luar daftar divisi ini tetap ditampilkan supaya pilihan tidak terlihat kosong.
  const extraCategories = [...new Set([initial.category, form.category])].filter(c => c !== CUSTOM && !categories.includes(c))
  const pipeline = isPH ? PH_STATUS_PIPELINE : EO_STATUS_PIPELINE
  const stages = [...pipeline, ...new Set([initial.status, form.status])].filter((s, i, all) => all.indexOf(s) === i)
  const savedPic = form.division === initial.division ? project.pic : null

  const addMemberIds = memberIds.filter(id => !initialMembers.includes(id))
  const removeMemberIds = initialMembers.filter(id => !memberIds.includes(id))
  const dirty = addMemberIds.length > 0 || removeMemberIds.length > 0 || Object.keys(initial).some(key => form[key] !== initial[key])

  // PIC mengikuti divisi: yang tidak cocok dikosongkan, dan kembali ke divisi semula memulihkannya.
  function changeDivision(division) {
    setForm(f => {
      const pic = team.find(u => u.id === f.picId) || (project.pic?.id === f.picId ? project.pic : null)
      return { ...f, division, picId: canBePic(pic, division) ? f.picId : division === initial.division ? initial.picId : '' }
    })
  }

  const toggleMember = id => setMemberIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))

  function close() {
    if (saving) return
    if (dirty && !window.confirm('Perubahan belum disimpan. Tutup tanpa menyimpan?')) return
    onClose()
  }

  async function remove() {
    setSaving(true)
    setError('')
    const res = await fetch(`/api/projects/${project.id}`, { method: 'DELETE' }).catch(() => null)
    if (res?.ok) { onDeleted(); return }
    const data = await res?.json().catch(() => null)
    setSaving(false)
    setConfirmDelete(false)
    setError(data?.error || 'Project belum terhapus. Coba lagi.')
  }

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
    if (addMemberIds.length) patch.addMemberIds = addMemberIds
    if (removeMemberIds.length) patch.removeMemberIds = removeMemberIds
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
    setError(res?.status === 403 ? 'Kamu tidak punya akses untuk mengubah project ini.' : 'Perubahan belum tersimpan. Coba lagi.')
  }

  return (
    <Dialog
      title="Edit project"
      wide
      onClose={close}
      footer={confirmDelete ? (
        <>
          <p className="mr-auto text-sm font-medium text-gray-800">Hapus project ini? Tidak bisa dibatalkan.</p>
          <button type="button" onClick={() => setConfirmDelete(false)} disabled={saving} className="btn-secondary min-h-[44px]">Batal</button>
          <button type="button" onClick={remove} disabled={saving} className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50">{saving ? 'Menghapus...' : 'Ya, hapus'}</button>
        </>
      ) : (
        <>
          {error && <p role="alert" className="basis-full text-sm font-medium text-red-700">{error}</p>}
          {canDelete && <button type="button" onClick={() => setConfirmDelete(true)} disabled={saving} className="mr-auto min-h-[44px] text-sm font-semibold text-red-700 hover:underline">Hapus project</button>}
          <button type="button" onClick={close} className="btn-secondary min-h-[44px]">Batal</button>
          <button type="submit" form="form-edit-project" disabled={saving} className="btn-primary min-h-[44px]">{saving ? 'Menyimpan...' : 'Simpan'}</button>
        </>
      )}
    >
      <form id="form-edit-project" onSubmit={save} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label htmlFor="edit-nama" className="label">Nama project</label>
          <input id="edit-nama" className="input" value={form.name} onChange={set('name')} />
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-divisi" className="label">Divisi</label>
          <select id="edit-divisi" className="select" value={form.division} onChange={e => changeDivision(e.target.value)}>
            <option value="EVENT">EO (Event)</option>
            <option value="PH">PH (Production House)</option>
            {!['EVENT', 'PH'].includes(initial.division) && <option value={initial.division}>{initial.division}</option>}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-stage" className="label">Stage</label>
          <select id="edit-stage" className="select" value={form.status} onChange={set('status')}>
            {stages.map(s => <option key={s} value={s}>{STATUS_LABEL[s] || s}</option>)}
          </select>
        </div>
        <div className="col-span-2">
          <label htmlFor="edit-kategori" className="label">Kategori</label>
          <select id="edit-kategori" className="select" value={form.category} onChange={set('category')}>
            {extraCategories.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c] || c.replace(/_/g, ' ') || 'Pilih kategori'}</option>)}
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
            {picOptions(team, form.division, savedPic).map(u => <option key={u.id} value={u.id}>{u.name}{u.jobTitle ? ` (${u.jobTitle})` : ''}</option>)}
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
          <p className="col-span-2 text-sm text-gray-500">Tanggal event mengikuti Jadwal pelaksanaan. <Link href={`/projects/${project.id}`} onClick={onClose} className="text-brand-700 underline">Ubah di halaman project</Link></p>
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
        <div className="col-span-2">
          <p className="label">Anggota tim</p>
          <TeamChipsGrouped users={team} selectedIds={memberIds} onToggle={toggleMember} />
        </div>
      </form>
    </Dialog>
  )
}
