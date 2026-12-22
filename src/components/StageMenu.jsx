'use client'
import { useEffect, useRef, useState } from 'react'
import Dialog from '@/components/Dialog'
import { STATUS_LABEL } from '@/lib/constants'
import { dayKey, formatDayRange, todayKey } from '@/lib/eventDates'

const CLOSED = ['FAILED', 'CANCELED']

/** Tombol "Pindah stage": pilih stage tujuan, lalu konfirmasi sebelum disimpan. */
export default function StageMenu({ status, pipeline, endDate, saving, onChange }) {
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState(null)
  const wrapRef = useRef(null)
  const buttonRef = useRef(null)

  useEffect(() => {
    if (!open) return
    function onPointer(e) { if (!wrapRef.current?.contains(e.target)) setOpen(false) }
    function onKey(e) { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus() } }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const stages = pipeline.filter(s => !CLOSED.includes(s))
  const closed = CLOSED.includes(status)
  const current = stages.indexOf(status)
  // Stage berikutnya di atas, lalu stage sebelumnya dari yang paling dekat.
  const choices = current < 0 ? stages : [...stages.slice(current + 1), ...stages.slice(0, current).reverse()]

  function hint(s) {
    if (closed) return 'pulihkan'
    if (current < 0) return ''
    const i = stages.indexOf(s)
    return i === current + 1 ? 'berikutnya' : i < current ? 'mundur' : ''
  }

  function pick(s) {
    setOpen(false)
    buttonRef.current?.focus()
    setTarget(s)
  }

  const lastDay = dayKey(endDate)
  const eventNotOver = !!target && lastDay >= todayKey() && !CLOSED.includes(target)
    && stages.indexOf(target) > stages.indexOf('EVENT_DAY')

  return (
    <div ref={wrapRef} className="relative flex-1 sm:flex-none">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(v => !v)}
        disabled={saving}
        aria-expanded={open}
        className="btn-primary w-full min-h-[44px]"
      >
        {closed ? 'Pulihkan project' : 'Pindah stage'}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 z-20 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-gray-200 bg-white p-2 shadow-xl">
          {choices.map(s => (
            <button
              key={s}
              type="button"
              onClick={() => pick(s)}
              className={`w-full min-h-[44px] px-3 rounded-lg flex items-center justify-between gap-3 text-left text-sm text-gray-900 hover:bg-brand-50 ${hint(s) === 'berikutnya' ? 'font-bold' : 'font-medium'}`}
            >
              {STATUS_LABEL[s]}
              <span className="text-xs font-medium text-gray-500">{hint(s)}</span>
            </button>
          ))}
          {!closed && (
            <div className="mt-2 pt-2 border-t border-gray-200">
              <p className="px-3 py-1 text-xs text-gray-500">Tutup project</p>
              <div className="grid grid-cols-2">
                <button type="button" onClick={() => pick('FAILED')} className="min-h-[44px] px-3 rounded-lg text-left text-sm font-semibold text-red-700 hover:bg-red-50">Failed</button>
                <button type="button" onClick={() => pick('CANCELED')} className="min-h-[44px] px-3 rounded-lg text-left text-sm font-semibold text-gray-700 hover:bg-gray-100">Canceled</button>
              </div>
            </div>
          )}
        </div>
      )}

      {target && (
        <Dialog
          title={CLOSED.includes(target) ? `Tutup project sebagai ${STATUS_LABEL[target]}?` : `Pindah ke ${STATUS_LABEL[target]}?`}
          onClose={() => setTarget(null)}
          footer={
            <>
              <button type="button" onClick={() => setTarget(null)} className="btn-secondary min-h-[44px]">Batal</button>
              <button
                type="button"
                onClick={() => { onChange(target); setTarget(null) }}
                className={CLOSED.includes(target)
                  ? 'min-h-[44px] px-4 rounded-xl text-sm font-semibold text-white bg-red-700 hover:bg-red-800'
                  : 'btn-primary min-h-[44px]'}
              >
                {CLOSED.includes(target) ? 'Tutup project' : 'Pindahkan'}
              </button>
            </>
          }
        >
          <p className="text-sm text-gray-600">
            {eventNotOver && `Event belum selesai, tanggal terakhirnya ${formatDayRange(lastDay)}. `}
            Stage sekarang {STATUS_LABEL[status] || status}.
            {CLOSED.includes(target) && ' Kamu masih bisa memulihkannya jika salah.'}
          </p>
        </Dialog>
      )}
    </div>
  )
}
