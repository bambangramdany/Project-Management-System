'use client'
import Link from 'next/link'

// Pintu masuk uji coba meeting briefing di app (halaman Tugas). Tombol Zoom tetap ada selama tes.
export default function BriefingInAppCard() {
  return (
    <Link
      href="/briefing"
      className="flex items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-white px-4 py-3 shadow-sm transition-colors hover:bg-brand-50">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-brand-800">Briefing di app (uji coba)</p>
        <p className="mt-0.5 text-xs text-gray-500">Meeting suara, kamera, dan share screen tanpa Zoom</p>
      </div>
      <span className="shrink-0 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-bold text-white">Buka</span>
    </Link>
  )
}
