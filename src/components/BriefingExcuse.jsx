'use client'
import { useState } from 'react'
import clsx from 'clsx'

const EXCUSE_OPTIONS = [
  { value: '', label: 'Mangkir' },
  { value: 'EVENT', label: 'Event' },
  { value: 'SHOOTING', label: 'Shooting' },
  { value: 'SAKIT', label: 'Sakit' },
  { value: 'IZIN', label: 'Izin' },
  { value: 'LAINNYA', label: 'Lainnya' },
]
// Untuk yang hadir briefing: tanda bebas batas laporan sore 21:00
const AFTER_OPTIONS = [
  { value: '', label: 'Tanpa event/shooting' },
  { value: 'EVENT', label: 'Event hari ini' },
  { value: 'SHOOTING', label: 'Shooting hari ini' },
]
// Otomatis dari aplikasi HRD, hanya tampil sebagai pilihan bila memang itu statusnya
const AWAY_OPTION = { value: 'AWAY', label: 'Cuti/ganti hari' }
const excuseLabel = v => [...EXCUSE_OPTIONS, AWAY_OPTION].find(o => o.value === (v || ''))?.label || 'Mangkir'

// Status karyawan. Yang tidak hadir: HRD dan Owner bisa mengganti Mangkir ke Event, Shooting, dll.
// Yang hadir: bisa ditandai Event/Shooting bila berangkat setelah briefing.
export default function BriefingExcuse({ row, date, canEdit, onSaved }) {
  const [status, setStatus] = useState(row.excuse?.status || '')
  const [note, setNote] = useState(row.excuse?.note || '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  async function save(nextStatus, nextNote) {
    const before = status
    setStatus(nextStatus)
    setSaving(true)
    setErr('')
    try {
      const r = await fetch('/api/briefing/excuse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: row.userId, date, status: nextStatus || null, note: nextStatus ? nextNote : '' }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Gagal menyimpan')
      if (!nextStatus) setNote('')
      onSaved(d.excuse || null)
    } catch (e) {
      setStatus(before)
      setErr(`Belum tersimpan: ${e instanceof TypeError ? 'cek koneksi internet lalu coba lagi' : e.message}.`)
    } finally {
      setSaving(false)
    }
  }

  if (!canEdit) {
    if (row.present && !row.excuse) return null
    return row.excuse
      ? <p className="text-sm font-semibold text-gray-800">{excuseLabel(row.excuse.status)}{row.excuse.note && <span className="font-normal text-gray-600">, {row.excuse.note}</span>}</p>
      : <p className="text-sm font-semibold text-red-700">Mangkir</p>
  }

  const away = status === 'AWAY'
  const options = row.present ? AFTER_OPTIONS : away ? [AWAY_OPTION, ...EXCUSE_OPTIONS.filter(o => o.value)] : EXCUSE_OPTIONS
  const control = 'min-h-[44px] rounded-xl border bg-white px-3 text-[13px] transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60 md:min-h-[36px]'
  return (
    <div className={clsx('grid gap-2', !row.present && 'md:grid-cols-[10rem_minmax(0,1fr)]')}>
      <select
        aria-label={row.present ? `Event atau shooting setelah briefing, ${row.name}` : `Status ${row.name}`}
        value={status}
        disabled={saving}
        onChange={e => save(e.target.value, note)}
        className={clsx(control, 'w-full font-semibold', status ? 'border-brand-300 text-gray-900' : row.present ? 'border-gray-200 text-gray-500' : 'border-red-300 text-red-700')}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {status && !away && (
        <input
          type="text"
          aria-label={`Catatan ${row.name}`}
          placeholder="Catatan (opsional)"
          maxLength={200}
          value={note}
          disabled={saving}
          onChange={e => setNote(e.target.value)}
          onBlur={() => { if (note !== (row.excuse?.note || '')) save(status, note) }}
          className={clsx(control, 'w-full border-gray-200')}
        />
      )}
      {err && <p role="alert" className="col-span-full text-[13px] font-medium text-red-700">{err}</p>}
    </div>
  )
}
