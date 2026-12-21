'use client'

// Pop up chat kecil di bagian atas ruang meeting. Satu saja; pesan baru menggantikan yang lama.
export default function JitsiChatToast({ toast, onOpen, onClose }) {
  if (!toast) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
      <div key={toast.key} role="status" className="pointer-events-auto flex max-w-[90%] items-center gap-1 rounded-full bg-black/80 py-1 pl-3 pr-1 text-xs text-white shadow-lg">
        <button type="button" onClick={onOpen} className="min-w-0 truncate text-left" title="Buka chat">
          <span className="font-semibold">{toast.name}:</span> {toast.text}
        </button>
        <button type="button" onClick={onClose} aria-label="Tutup" className="shrink-0 rounded-full px-2 py-1 text-white/70 hover:text-white">
          ×
        </button>
      </div>
    </div>
  )
}
