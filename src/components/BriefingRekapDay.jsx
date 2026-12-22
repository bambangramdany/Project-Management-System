'use client'
import BriefingExcuse from '@/components/BriefingExcuse'
import { DIVISION_LABEL } from '@/lib/constants'

const divisionName = d => DIVISION_LABEL[d] || (d === 'MARKETING' ? 'Marketing' : 'Tanpa divisi')

// Baris sudah urut per divisi lalu jabatan dari server; di sini hanya dipotong per divisi
function groupByDivisi(rows) {
  const groups = []
  for (const r of rows) {
    const key = r.divisi || ''
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.rows.push(r)
    else groups.push({ key, rows: [r] })
  }
  return groups
}

function dayLabel(ymd) {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

const rowGrid = 'grid gap-x-5 gap-y-2.5 px-4 py-3 sm:px-5'

/** Rekap satu tanggal: yang tidak hadir di atas (perlu keterangan), lalu yang hadir per divisi. */
export default function BriefingRekapDay({ day, canEdit, onSaved }) {
  const absent = day.rows.filter(r => !r.present)
  const mangkir = absent.filter(r => !r.excuse).length
  const excuse = r => <BriefingExcuse row={r} date={day.date} canEdit={canEdit} onSaved={x => onSaved(day.date, r.userId, x)} />

  return (
    <section aria-labelledby={`rekap-${day.date}`} className="card overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 pb-4 pt-4 sm:px-5 sm:pt-5">
        <h2 id={`rekap-${day.date}`} className="text-lg font-bold text-ink">{dayLabel(day.date)}</h2>
        <p className="text-sm tabular-nums text-gray-600">
          <strong className="font-bold text-ink">{day.rows.length - absent.length} hadir</strong>, {absent.length} tidak hadir
          {mangkir > 0 && <span className="font-semibold text-red-700"> ({mangkir} mangkir)</span>}
        </p>
      </div>

      {absent.length > 0 && (
        <div className="border-t border-gray-200">
          <h3 className="px-4 pb-1 pt-4 text-sm font-bold text-ink sm:px-5">Tidak hadir</h3>
          <ul className="divide-y divide-gray-100">
            {absent.map(r => (
              <li key={r.userId} className={`${rowGrid} items-center md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]`}>
                <Person row={r} division />
                {excuse(r)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {groupByDivisi(day.rows).map((g, i) => {
        const present = g.rows.filter(r => r.present)
        if (present.length === 0) return null
        return (
          <div key={`${g.key}-${i}`} className="border-t border-gray-200">
            <h3 className="px-4 pb-1 pt-4 text-sm font-bold text-ink sm:px-5">
              {divisionName(g.key)} <span className="font-normal tabular-nums text-gray-600">{present.length} dari {g.rows.length} hadir</span>
            </h3>
            <ul className="divide-y divide-gray-100">
              {present.map(r => (
                <li key={r.userId} className={`${rowGrid} grid-cols-[minmax(0,1fr)_auto] items-center md:grid-cols-[minmax(0,1fr)_11rem_12rem]`}>
                  <Person row={r} />
                  <Attendance row={r} />
                  {(canEdit || r.excuse) && <div className="col-span-full md:col-span-1">{excuse(r)}</div>}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

function Person({ row, division }) {
  const detail = [row.jobTitle, division && divisionName(row.divisi)].filter(Boolean).join(', ')
  return (
    <div className="min-w-0">
      <p className="break-words text-[15px] font-semibold leading-snug text-gray-900">{row.name}</p>
      {detail && <p className="text-[13px] leading-5 text-gray-600">{detail}</p>}
    </div>
  )
}

function Attendance({ row }) {
  return (
    <div className="text-right text-[13px] leading-5 tabular-nums text-gray-600 md:text-left">
      <p><strong className="text-[15px] font-bold leading-snug text-ink">{row.joinTime}</strong> sampai {row.leaveTime}</p>
      <p>{row.minutes} menit{row.sessions > 1 && `, masuk ${row.sessions} kali`}</p>
      {row.devices && <p>{row.devices}</p>}
    </div>
  )
}
