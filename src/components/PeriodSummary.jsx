// Panel ringkasan di atas tab penilaian: pilih bulan, progres di tengah, info tambahan di kanan.
export default function PeriodSummary({ id, label, period, onPeriodChange, aside, children }) {
  return (
    <section className="rounded-2xl bg-ink-800 text-white px-6 py-6 sm:px-8 flex flex-wrap items-center gap-x-14 gap-y-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-brand-200">{label}</label>
        <input
          id={id}
          type="month"
          value={period}
          onChange={e => e.target.value && onPeriodChange(e.target.value)}
          className="min-h-[44px] rounded-[10px] border border-white/25 bg-white/10 px-3.5 text-base font-semibold text-white [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        />
      </div>
      <div className="flex-1 basis-80 min-w-0 flex flex-col gap-3">{children}</div>
      {aside}
    </section>
  )
}

/** Angka besar + bar per item. segments: 0 selesai, 1 sebagian, 2 belum dimulai. */
export function SummaryProgress({ done, total, unit, segments, note }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="text-5xl leading-none font-extrabold tracking-tight">
          {done}<span className="text-2xl font-semibold text-brand-300">/{total}</span>
        </span>
        <span className="text-[15px] text-brand-200">{unit}</span>
      </div>
      <div className="flex gap-1.5" aria-hidden="true">
        {[...segments].sort((a, b) => a - b).map((s, i) => (
          <div key={i} className={`h-2 flex-1 rounded ${s === 0 ? 'bg-brand-300' : s === 1 ? 'bg-amber-400' : 'bg-white/15'}`} />
        ))}
      </div>
      <p className="text-[13px] text-brand-200">{note}</p>
    </>
  )
}
