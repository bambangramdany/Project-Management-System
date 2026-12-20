'use client'
import Link from 'next/link'
import { VideoCameraIcon } from '@heroicons/react/24/outline'

// Pintu masuk Morning Briefing di halaman Tugas. Tampil sebagai ubin, sebaris dengan
// ubin Finance Meeting Mingguan (lihat FinanceMeetingSection di my-tasks).
export default function BriefingInAppCard({ className = '' }) {
  return (
    <Link
      href="/briefing"
      className={`flex min-h-[64px] items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-3 py-3 transition-colors hover:bg-brand-100 active:bg-brand-100 ${className}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white" aria-hidden="true">
        <VideoCameraIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold leading-tight text-brand-900">Morning Briefing</span>
        <span className="block text-xs text-brand-600">Masuk ruang</span>
      </span>
    </Link>
  )
}
