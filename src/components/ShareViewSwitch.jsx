'use client'

const OPTIONS = [
  { value: 'share', label: 'Layar share' },
  { value: 'gallery', label: 'Galeri' },
]

// Pilihan tampilan saat ada peserta lain yang share layar. Di HP jadi baris sendiri di bawah bar atas.
export default function ShareViewSwitch({ view, onChange, className = '' }) {
  return (
    <div role="group" aria-label="Tampilan share layar" className={`shrink-0 rounded-lg bg-white/10 p-0.5 text-xs font-semibold text-white ${className}`}>
      {OPTIONS.map(o => (
        <button key={o.value} type="button" aria-pressed={view === o.value} onClick={() => onChange(o.value)}
          className={`min-h-[36px] flex-1 whitespace-nowrap rounded-md px-3 sm:min-h-[28px] ${view === o.value ? 'bg-white text-ink' : 'hover:bg-white/10'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
