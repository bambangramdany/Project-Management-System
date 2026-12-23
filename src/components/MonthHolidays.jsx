import { calendarHoliday } from '@/lib/holidays'
import { MONTHS_ID } from '@/lib/eventCalendar'

/** Daftar hari libur di bulan itu; namanya tidak muat di kotak tanggal pada layar kecil. */
export default function MonthHolidays({ days, className }) {
  const list = days.filter(d => d.inMonth && calendarHoliday(d.ymd))
  if (list.length === 0) return null
  return (
    <ul aria-label="Hari libur bulan ini" className={className}>
      {list.map(d => (
        <li key={d.ymd} className="text-xs text-gray-600">
          <span className="font-semibold text-red-700">{d.day} {MONTHS_ID[+d.ymd.slice(5, 7) - 1].slice(0, 3)}</span> {calendarHoliday(d.ymd)}
        </li>
      ))}
    </ul>
  )
}
