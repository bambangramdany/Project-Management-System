'use client'
import { useId } from 'react'
import DialogKeyboard from '@/components/DialogKeyboard'

export const rupiah = n => (n < 0 ? '-' : '') + 'Rp\u00a0' + Math.abs(Math.round(n || 0)).toLocaleString('id-ID')

/** "Rp 4,55 M" / "Rp 386 jt", untuk ruang sempit di HP. */
export function rupiahShort(n) {
  const abs = Math.abs(n || 0)
  const sign = n < 0 ? '-' : ''
  const num = (v, d) => v.toLocaleString('id-ID', { maximumFractionDigits: d })
  if (abs >= 999_500_000) return `${sign}Rp\u00a0${num(abs / 1e9, 2)}\u00a0M`
  if (abs >= 1e6) return `${sign}Rp\u00a0${num(abs / 1e6, abs < 1e7 ? 1 : 0)}\u00a0jt`
  return rupiah(n)
}

export const persen = (n, d) => (d ? (n / d) * 100 : 0).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%'

// Tanggal disimpan sebagai tengah malam UTC / timestamp, ditampilkan sebagai tanggal WIB
export const ymd = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : '')
export const todayYmd = () => ymd(new Date())
export const dayDiff = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
export const fmtDate = d => (d
  ? new Date(ymd(d) + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  : '')

/** Unduh array objek sebagai CSV. */
export function exportCsv(filename, rows) {
  if (!rows?.length) return
  const headers = Object.keys(rows[0])
  const cell = v => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [headers.join(','), ...rows.map(r => headers.map(h => cell(r[h])).join(','))].join('\n')
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function ExportButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 -mr-2 min-h-[44px] px-2 rounded-xl text-[13px] font-semibold text-brand-700 whitespace-nowrap hover:bg-brand-50 transition-colors">
      Unduh CSV
    </button>
  )
}

/** Bar proporsi. parts: [{ key, value, color }] */
export function ProportionBar({ parts, label }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0)
  return (
    <div role="img" aria-label={label} className="flex gap-[3px] h-3.5 rounded overflow-hidden bg-brand-100">
      {total > 0 && parts.filter(p => p.value > 0).map(p => (
        <div key={p.key} className={`${p.color} min-w-[4px] basis-0`} style={{ flexGrow: p.value / total * 100 }} />
      ))}
    </div>
  )
}

/** Satu angka di bawah bar; `dot` = warna bagiannya di bar. */
export function Figure({ dot, label, value, note, tone = 'text-ink' }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-2 text-sm font-semibold text-ink">
        {dot && <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-[3px] shrink-0 ${dot}`} />}{label}
      </dt>
      <dd className={`text-lg sm:text-[22px] leading-8 font-bold tracking-tight tabular-nums ${tone}`}>{value}</dd>
      {note && <dd className="text-sm text-gray-500">{note}</dd>}
    </div>
  )
}

/** Kolom rupiah: tampil dengan titik ribuan, melaporkan angka polos ("5000000"). */
export function MoneyField({ label, value, onChange, hint, required, placeholder = '0' }) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return (
    <Field label={label} hint={hint} required={required}>
      {props => (
        <input {...props} type="text" inputMode="numeric" className="input min-h-[44px] tabular-nums" placeholder={placeholder}
          value={digits ? Number(digits).toLocaleString('id-ID') : ''} onChange={e => onChange(e.target.value.replace(/\D/g, ''))} />
      )}
    </Field>
  )
}

export function Field({ label, hint, required, className, children }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}{required && ' *'}</label>
      {children({ id, required, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <p id={`${id}-hint`} className="text-xs text-gray-500 mt-1">{hint}</p>}
    </div>
  )
}

export function Dialog({ title, subtitle, onClose, wide, children }) {
  const id = useId()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby={id}
        className={`bg-white rounded-2xl shadow-xl w-full ${wide ? 'max-w-xl' : 'max-w-md'} p-6 space-y-5 max-h-[90vh] overflow-y-auto`}>
        <DialogKeyboard onClose={onClose} />
        <div>
          <h2 id={id} className="text-lg font-bold tracking-tight text-ink">{title}</h2>
          {subtitle && <p className="text-sm text-gray-500 break-words">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}

/** Kirim permintaan, lempar Error berisi pesan server bila gagal. */
export async function send(url, method, body) {
  const res = await fetch(url, {
    method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null)
  if (!res) throw new Error('Tidak ada koneksi. Coba lagi.')
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan. Coba lagi.')
  return data
}
