'use client'
import { useRef, useState } from 'react'

const fmtSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/**
 * Kotak pilih file: klik untuk memilih, atau tarik (drag) file ke kotak.
 * File terpilih tampil dengan tombol ✕ Hapus (salah pilih) — tidak perlu menutup form.
 *  value     — File | null
 *  onChange  — (File | null) => void
 *  accept    — mis. "application/pdf,.pdf"
 *  types     — daftar MIME yang diterima (cek saat drag, karena `accept` hanya berlaku di dialog)
 *  maxBytes  — batas ukuran (opsional)
 *  onError   — (pesan) => void
 */
export default function FileDrop({ value, onChange, accept, types, maxBytes, label = 'Pilih file', hint, onError, disabled = false }) {
  const inputRef = useRef(null)
  const [over, setOver] = useState(false)

  const take = (file) => {
    if (!file) return
    if (types && types.length && !types.includes(file.type)) {
      onError?.(`Jenis file tidak didukung (${file.name})`)
      return
    }
    if (maxBytes && file.size > maxBytes) {
      onError?.(`File terlalu besar (${fmtSize(file.size)}) — maks ${fmtSize(maxBytes)}`)
      return
    }
    onError?.('')
    onChange(file)
  }
  const clear = () => {
    onChange(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div>
      <input ref={inputRef} type="file" accept={accept} className="hidden" disabled={disabled}
        aria-label={label}
        onChange={e => { take(e.target.files?.[0] || null); e.target.value = '' }} />
      {value ? (
        <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2">
          <span className="text-lg" aria-hidden>📎</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-gray-800 truncate">{value.name}</p>
            <p className="text-[11px] text-gray-500">{fmtSize(value.size)}</p>
          </div>
          <button type="button" disabled={disabled} onClick={() => inputRef.current?.click()}
            className="text-xs text-indigo-600 hover:underline shrink-0">Ganti</button>
          <button type="button" disabled={disabled} onClick={clear}
            className="text-xs px-2 py-1 rounded-md border border-red-200 text-red-600 hover:bg-red-50 shrink-0">✕ Hapus</button>
        </div>
      ) : (
        <button type="button" disabled={disabled}
          onClick={() => inputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); if (!disabled) setOver(true) }}
          onDragEnter={e => { e.preventDefault(); if (!disabled) setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files?.[0] || null) }}
          className={`w-full rounded-lg border-2 border-dashed px-3 py-4 text-center transition-colors ${over ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 hover:border-indigo-300 hover:bg-gray-50'} disabled:opacity-50`}>
          <p className="text-xs font-medium text-gray-700">{over ? 'Lepaskan file di sini' : <>Tarik file ke sini atau <span className="text-indigo-600 underline">{label.toLowerCase()}</span></>}</p>
          {hint && <p className="text-[11px] text-gray-400 mt-0.5">{hint}</p>}
        </button>
      )}
    </div>
  )
}
