'use client'
import { useId } from 'react'
import clsx from 'clsx'
import DialogKeyboard from '@/components/DialogKeyboard'

/** Popup standar: judul, isi, dan baris tombol. Esc dan klik di luar panel memanggil onClose. */
export default function Dialog({ title, onClose, wide = false, footer, children }) {
  const titleId = useId()
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-ink/50 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={e => e.stopPropagation()}
        className={clsx('w-full max-h-[90dvh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl shadow-xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
      >
        <DialogKeyboard onClose={onClose} />
        <h2 id={titleId} className="px-5 pt-5 text-lg font-bold text-gray-900">{title}</h2>
        <div className="px-5 pt-3 pb-5 overflow-y-auto overscroll-contain">{children}</div>
        <div
          className="px-5 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-end gap-2"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
        >
          {footer}
        </div>
      </div>
    </div>
  )
}
