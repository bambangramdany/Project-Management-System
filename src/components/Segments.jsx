'use client'

/** Pilihan berjejer (satu aktif). options: [[key, label], ...] */
export default function Segments({ value, onChange, options, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 -mx-1 sm:mx-0">
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={`min-h-[44px] px-3 rounded-xl text-[13px] font-semibold text-brand-700 whitespace-nowrap transition-colors ${value === k ? 'bg-brand-100' : 'hover:bg-brand-50'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}
