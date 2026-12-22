import Link from 'next/link'
import { ChevronLeftIcon } from '@heroicons/react/24/outline'

/** Panel jadwal dan pintu masuk ruang, dipakai detail meeting dan Morning Briefing. day = hasil dayTitle(). */
export default function RoomCard({ day, start, end, children }) {
  return (
    <div className="card p-5">
      <p className="text-sm font-semibold text-ink">{day.name}, <span className="font-normal text-gray-600">{day.date}</span></p>
      <p className="mt-1 text-[32px] font-extrabold leading-10 tracking-tight tabular-nums text-ink">
        {start}<span className="ml-2 text-sm font-normal tracking-normal text-gray-600">sampai {end} WIB</span>
      </p>
      {children}
    </div>
  )
}

export function BackLink({ href, children }) {
  return (
    <Link href={href} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand-600 hover:underline sm:min-h-0">
      <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />{children}
    </Link>
  )
}
