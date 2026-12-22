'use client'
import { useState } from 'react'
import Dialog from '@/components/Dialog'
import { PROJECT_LOCATIONS } from '@/lib/constants'
import { followEndDate } from '@/lib/followEndDate'
import { arrangeSchedule, dayKey, formatDayRange, formatWeekdays, relativeDay, todayKey } from '@/lib/eventDates'

const OTHER = '__other'
const EMPTY = { label: '', location: '', locationCustom: '', startDate: '', endDate: '', notes: '' }

function toForm(d) {
  const listed = !d.location || PROJECT_LOCATIONS.includes(d.location)
  return {
    label: d.label || '',
    location: listed ? (d.location || '') : OTHER,
    locationCustom: listed ? '' : d.location,
    startDate: dayKey(d.startDate),
    endDate: dayKey(d.endDate),
    notes: d.notes || '',
  }
}

const nameOf = d => d.label || d.location || 'Pelaksanaan'
const placeOf = d => (d.label && d.location && d.location !== d.label ? `Lokasi: ${d.location}` : '')
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1)

/** Panel "Jadwal pelaksanaan": jadwal berjalan atau terdekat ditonjolkan, sisanya jadi baris ringkas. */
export default function ProjectSchedule({ project, dates, canEdit, onEditProject, onSaved }) {
  const [editing, setEditing] = useState(null) // jadwal yang diedit, atau {} untuk jadwal baru
  const today = todayKey()

  // Project tanpa Tanggal Pelaksanaan memakai tanggal mulai dan selesai project.
  const own = dates.length === 0 && project.startDate
    ? [{ id: 'project', startDate: project.startDate, endDate: project.endDate }]
    : dates
  const { featured, others, dayNumber, totalDays } = arrangeSchedule(own, today)
  const edit = d => (d.id === 'project' ? onEditProject() : setEditing(d))
  const running = featured && featured.start <= today

  return (
    <section id="jadwal-pelaksanaan" aria-labelledby="judul-jadwal">
      <div className="flex items-center justify-between min-h-[44px]">
        <h2 id="judul-jadwal" className="text-base font-bold text-gray-900">Jadwal pelaksanaan</h2>
        {canEdit && (
          <button type="button" onClick={() => setEditing({})} className="min-h-[44px] px-2 rounded-lg text-sm font-semibold text-brand-600 hover:bg-brand-50">
            Tambah
          </button>
        )}
      </div>

      {own.length === 0 && (
        <p className="text-sm text-gray-500">
          Belum ada tanggal event.{canEdit && ' Tambah jadwal supaya project ini muncul di Kalender.'}
        </p>
      )}

      {featured && (
        <div className="mt-1 rounded-2xl bg-ink p-5 text-white">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {running
                ? (totalDays > 1 ? `Hari ini, hari ke-${dayNumber} dari ${totalDays}` : 'Hari ini')
                : capitalize(relativeDay(featured.start, featured.end, today))}
            </p>
            {canEdit && (
              <button type="button" onClick={() => edit(featured)} aria-label={`Edit jadwal ${nameOf(featured)}`} className="-my-3 -mr-2 min-h-[44px] px-2 rounded-lg text-sm font-semibold text-brand-200 hover:text-white">
                Edit
              </button>
            )}
          </div>
          <FeaturedDate start={featured.start} end={featured.end} />
          <p className="mt-2.5 text-base font-bold break-words">{nameOf(featured)}</p>
          <p className="text-sm text-brand-200">{[formatWeekdays(featured.start, featured.end), placeOf(featured)].filter(Boolean).join('. ')}</p>
          {featured.notes && <p className="mt-1 text-sm text-brand-200 break-words">{featured.notes}</p>}
        </div>
      )}

      {others.length > 0 && (
        <ul className="divide-y divide-gray-200 border-b border-gray-200">
          {others.map(d => (
            <li key={d.id} className="flex items-center gap-3 py-3 pl-1">
              <div className="flex-1 min-w-0">
                <p className="text-base font-bold text-gray-900">{formatDayRange(d.start, d.end, { month: 'short' })}</p>
                <p className="text-sm font-medium text-gray-800 break-words">{nameOf(d)}</p>
                <p className="text-sm text-gray-500 break-words">
                  {[`${formatWeekdays(d.start, d.end)}, ${relativeDay(d.start, d.end, today)}`, placeOf(d), d.notes].filter(Boolean).join('. ')}
                </p>
              </div>
              {canEdit && (
                <button type="button" onClick={() => edit(d)} aria-label={`Edit jadwal ${nameOf(d)}`} className="min-h-[44px] px-2 rounded-lg text-sm font-semibold text-brand-600 hover:bg-brand-50">
                  Edit
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <ScheduleDialog
          projectId={project.id}
          date={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onSaved() }}
        />
      )}
    </section>
  )
}

function FeaturedDate({ start, end }) {
  if (start.slice(0, 7) !== end.slice(0, 7)) {
    return <p className="mt-3.5 text-2xl font-extrabold leading-tight tracking-tight">{formatDayRange(start, end)}</p>
  }
  const days = start === end ? Number(start.slice(8)) : `${Number(start.slice(8))}–${Number(end.slice(8))}`
  const month = new Date(start).toLocaleDateString('id-ID', { timeZone: 'UTC', month: 'long' })
  return (
    <p className="mt-3.5 text-[2.75rem] font-extrabold leading-none tracking-tight tabular-nums">
      {days} <span className="text-lg font-semibold tracking-normal">{month}</span>
    </p>
  )
}

function ScheduleDialog({ projectId, date, onClose, onSaved }) {
  const [form, setForm] = useState(() => (date ? toForm(date) : EMPTY))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))
  const url = `/api/projects/${projectId}/dates${date ? `/${date.id}` : ''}`

  async function send(options, failed) {
    setSaving(true)
    setError('')
    const res = await fetch(url, options).catch(() => null)
    if (res?.ok) { onSaved(); return }
    setSaving(false)
    setError(failed)
  }

  function save(e) {
    e.preventDefault()
    if (form.endDate && form.endDate < form.startDate) { setError('Tanggal selesai tidak boleh sebelum tanggal mulai.'); return }
    send({
      method: date ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: form.label.trim(),
        location: form.location === OTHER ? form.locationCustom.trim() : form.location,
        startDate: form.startDate,
        endDate: form.endDate || null,
        notes: form.notes.trim(),
      }),
    }, 'Jadwal belum tersimpan. Coba lagi.')
  }

  return (
    <Dialog
      title={date ? 'Edit jadwal' : 'Tambah jadwal'}
      onClose={onClose}
      footer={confirmDelete ? (
        <>
          <p className="mr-auto text-sm font-medium text-gray-800">Hapus jadwal ini?</p>
          <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary min-h-[44px]">Batal</button>
          <button type="button" disabled={saving} onClick={() => send({ method: 'DELETE' }, 'Jadwal belum terhapus. Coba lagi.')} className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50">
            Ya, hapus
          </button>
        </>
      ) : (
        <>
          {date && <button type="button" onClick={() => setConfirmDelete(true)} className="mr-auto min-h-[44px] text-sm font-semibold text-red-700 hover:underline">Hapus jadwal</button>}
          <button type="button" onClick={onClose} className="btn-secondary min-h-[44px]">Batal</button>
          <button type="submit" form="form-jadwal" disabled={saving} className="btn-primary min-h-[44px]">{saving ? 'Menyimpan...' : 'Simpan'}</button>
        </>
      )}
    >
      <form id="form-jadwal" onSubmit={save} className="space-y-3">
        <div>
          <label htmlFor="jadwal-label" className="label">Nama jadwal</label>
          <input id="jadwal-label" className="input" placeholder="cth. Jakarta, Day 1" value={form.label} onChange={set('label')} />
        </div>
        <div>
          <label htmlFor="jadwal-lokasi" className="label">Lokasi</label>
          <select id="jadwal-lokasi" className="select" value={form.location} onChange={set('location')}>
            <option value="">Pilih kota</option>
            {PROJECT_LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
            <option value={OTHER}>Lainnya (ketik manual)</option>
          </select>
          {form.location === OTHER && (
            <input aria-label="Nama kota atau lokasi" className="input mt-2" placeholder="Nama kota atau lokasi" value={form.locationCustom} onChange={set('locationCustom')} />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="jadwal-mulai" className="label">Tanggal mulai</label>
            <input id="jadwal-mulai" type="date" required className="input" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value, endDate: followEndDate(f.startDate, e.target.value, f.endDate) }))} />
          </div>
          <div className="min-w-0">
            <label htmlFor="jadwal-selesai" className="label">Tanggal selesai</label>
            <input id="jadwal-selesai" type="date" className="input" min={form.startDate || undefined} value={form.endDate} onChange={set('endDate')} />
          </div>
        </div>
        <div>
          <label htmlFor="jadwal-catatan" className="label">Catatan (opsional)</label>
          <input id="jadwal-catatan" className="input" value={form.notes} onChange={set('notes')} />
        </div>
        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      </form>
    </Dialog>
  )
}
