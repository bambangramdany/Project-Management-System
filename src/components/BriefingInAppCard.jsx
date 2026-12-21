'use client'
import Link from 'next/link'
import { VideoCameraIcon } from '@heroicons/react/24/outline'

// Warna titik status: hijau = tepat waktu, amber = telat, biru = izin project.
const DOT = { ok: 'bg-green-500', late: 'bg-amber-500', izin: 'bg-blue-500' }
const TEXT = { ok: 'text-green-700', late: 'text-amber-700', izin: 'text-blue-700' }

function statusLabel(status) {
  if (status.kind === 'izin') return 'Izin project'
  const prefix = status.kind === 'late' ? 'Telat' : 'Hadir'
  return status.time ? `${prefix} ${status.time}` : prefix
}

// Pintu masuk Morning Briefing di halaman Tugas. Tampil sebagai ubin, sebaris dengan
// ubin Finance Meeting Mingguan (lihat MeetingRow di my-tasks).
// `status` ({ kind, time }) menggantikan teks "Masuk ruang" bila kehadiran hari ini sudah tercatat.
export default function BriefingInAppCard({ status = null, className = '' }) {
  return (
    <Link
      href="/briefing"
      className={`flex min-h-[64px] items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-3 py-3 transition-colors hover:bg-brand-100 active:bg-brand-100 ${className}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white" aria-hidden="true">
        <VideoCameraIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold leading-tight text-brand-900">Morning Briefing</span>
        {status ? (
          <span className={`mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${TEXT[status.kind]}`}>
            <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${DOT[status.kind]}`} aria-hidden="true" />
            {statusLabel(status)}
          </span>
        ) : (
          <span className="block text-xs text-brand-600">Masuk ruang</span>
        )}
      </span>
    </Link>
  )
}
