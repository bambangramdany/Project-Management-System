import clsx from 'clsx'

export const quotaAlert = q => q.devices >= q.limit - 5

/** Perkiraan kuota JaaS paket gratis (25 perangkat per bulan), dari lib/jaasUsage.js. */
export default function JaasQuota({ q }) {
  const over = q.devices >= q.limit
  const near = !over && quotaAlert(q)
  const pct = Math.min(100, Math.round((q.devices / q.limit) * 100))
  const [y, m] = q.month.split('-').map(Number)
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const since = q.since ? new Date(q.since).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : null
  return (
    <section aria-labelledby="judul-kuota" className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="judul-kuota" className="text-base font-bold text-ink">Perkiraan kuota meeting, {monthLabel}</h2>
        <p className="text-sm tabular-nums text-gray-600">
          <strong className={clsx('text-xl font-extrabold tracking-tight', over ? 'text-red-700' : near ? 'text-amber-800' : 'text-ink')}>{q.devices}</strong> dari {q.limit} perangkat, {q.people} orang
        </p>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-[5px] bg-gray-200" role="progressbar" aria-labelledby="judul-kuota" aria-valuemin={0} aria-valuemax={q.limit} aria-valuenow={Math.min(q.devices, q.limit)}>
        <div className={clsx('h-full', over ? 'bg-red-600' : near ? 'bg-amber-500' : 'bg-brand-600')} style={{ width: `${pct}%` }} />
      </div>
      {over && <p className="mt-3 text-sm font-semibold text-red-700">Sudah mencapai batas {q.limit} perangkat paket gratis JaaS bulan ini. Cek angka resminya di console JaaS.</p>}
      {near && <p className="mt-3 text-sm font-semibold text-amber-800">Sudah dekat batas {q.limit} perangkat paket gratis JaaS bulan ini.</p>}
      <p className="mt-3 max-w-[75ch] text-[13px] leading-5 text-gray-600">
        Dihitung dari perangkat yang masuk Morning Briefing atau meeting lain bulan ini. Satu orang terhitung lebih dari 1 kalau masuk dari HP dan laptop, atau dari browser berbeda.
        {' '}Angka resmi ada di console JaaS, menu Activity.{since && ` Perkiraan ini mulai dicatat ${since}.`}
      </p>
    </section>
  )
}
