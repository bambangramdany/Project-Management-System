'use client'
import { micIssueText } from '@/lib/micCheck'

// Penjelasan kenapa mikrofon tidak bisa dinyalakan, tampil di bawah bar atas ruang meeting.
export default function MeetingMicHelp({ issue, onRetry, onClose, busy }) {
  const text = micIssueText(issue)
  if (!text) return null
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 bg-orange-50 px-3 py-2 text-orange-900">
      <p className="min-w-0 flex-1 basis-60 text-xs leading-relaxed">
        <span className="font-bold">{text.title}.</span> {text.body}
      </p>
      <div className="flex shrink-0 gap-2">
        {text.retry && (
          <button type="button" onClick={onRetry} disabled={busy} className="min-h-[36px] rounded-lg bg-orange-800 px-3 text-xs font-semibold text-white hover:bg-orange-900 disabled:opacity-50">
            {busy ? 'Menyambung…' : 'Coba lagi'}
          </button>
        )}
        <button type="button" onClick={onClose} className="min-h-[36px] rounded-lg border border-orange-300 px-3 text-xs font-semibold hover:bg-orange-100">Tutup</button>
      </div>
    </div>
  )
}
