'use client'
import Link from 'next/link'
import { CheckIcon } from '@heroicons/react/24/outline'

const TEXT = { ok: 'text-gray-500', late: 'font-semibold text-amber-800', izin: 'text-gray-500' }

function statusLabel(status) {
  if (status.kind === 'izin') return 'Izin project'
  const prefix = status.kind === 'late' ? 'Telat' : 'Hadir'
  return status.time ? `${prefix} ${status.time}` : prefix
}

// Pintu masuk Morning Briefing di bagian "Hari ini" halaman Tugas.
// `status` ({ kind, time }) tampil bila kehadiran hari ini sudah tercatat; baris tetap bisa diklik untuk masuk ruang.
export default function BriefingInAppCard({ status = null, holiday = null }) {
  return (
    <Link href="/briefing" className="group flex min-h-[64px] items-center justify-between gap-3 py-2.5">
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-snug text-ink group-hover:underline">Morning Briefing</span>
        <span className={`block text-[13px] leading-5 ${status ? TEXT[status.kind] : 'text-gray-500'}`}>
          {holiday ? `Libur: ${holiday}` : status ? statusLabel(status) : 'Belum hadir'}
        </span>
      </span>
      {status?.kind === 'ok'
        ? <CheckIcon className="h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
        : !status && !holiday && <span className="shrink-0 text-sm font-semibold text-brand-600">Masuk ruang</span>}
    </Link>
  )
}
