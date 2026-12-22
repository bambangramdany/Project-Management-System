'use client'
import { useEffect, useRef, useState } from 'react'
import { MEETING_EMOJIS } from '@/components/useMeetingEmoji'

// Tombol emoji di bar atas ruang meeting. Pilihannya turun ke bawah dan menutup sendiri setelah dipilih.
export function MeetingEmojiButton({ onSend, cooling, disabled }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    const onDown = e => { if (!rootRef.current?.contains(e.target)) setOpen(false) }
    // Ketukan di dalam ruang Jitsi (iframe) hanya terlihat sebagai jendela kehilangan fokus
    const onBlur = () => setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('blur', onBlur)
    }
  }, [open])
  return (
    <div ref={rootRef} className="shrink-0">
      <button type="button" onClick={() => setOpen(v => !v)} disabled={disabled} aria-expanded={open} aria-label="Kirim emoji" title="Kirim emoji"
        className="shrink-0 rounded-lg bg-white/10 px-2 py-1 text-[13px] leading-[17px] hover:bg-white/20 disabled:opacity-50 sm:px-2.5 sm:py-1.5">
        <span aria-hidden="true">😀</span>
      </button>
      {open && (
        <div role="group" aria-label="Pilih emoji" className="absolute right-3 top-full z-30 flex rounded-xl bg-ink p-1 shadow-lg ring-1 ring-white/20">
          {MEETING_EMOJIS.map(m => (
            <button key={m.key} type="button" disabled={cooling} aria-label={m.label} title={m.label} onClick={() => { onSend(m.key); setOpen(false) }}
              className="h-11 w-11 rounded-lg text-2xl hover:bg-white/10 disabled:opacity-40">
              <span aria-hidden="true">{m.emoji}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Emoji yang melayang di atas ruang meeting, dengan nama pengirimnya.
export function MeetingEmojiLayer({ floating }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {floating.map(f => (
        <div key={f.id} className="meeting-emoji absolute bottom-24 flex flex-col items-center" style={{ left: `${f.left}%` }}>
          <span className="text-5xl leading-none">{f.emoji}</span>
          <span className="mt-1 max-w-[110px] truncate rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">{f.name}</span>
        </div>
      ))}
    </div>
  )
}
