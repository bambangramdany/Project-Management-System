// Kerangka halaman Tugas Saya.
// Layar lebar: pekerjaan di kolom kiri; absensi, agenda minggu ini, dan rekap bulan ini di kolom kanan.
// HP: satu kolom. Bagian "Hari ini" berada di atas tugas selama hari kerja belum
// dikonfirmasi selesai (dayDone=false), karena di situ tombol briefing dan konfirmasi berada. Bagian "Minggu ini" selalu mengikuti tepat di bawah "Hari ini".
export function Section({ title, aside, children, className = '' }) {
  return (
    <section className={`min-w-0 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-bold leading-relaxed text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function PageHeading({ title, children }) {
  return (
    <header>
      <h1 className="text-2xl sm:text-[28px] sm:leading-9 font-extrabold tracking-tight text-ink">{title}</h1>
      <p className="mt-1 text-sm sm:text-[15px] leading-6 text-gray-600">{children}</p>
    </header>
  )
}

export default function MyTasksLayout({ heading, event, today, week, dayDone, tasks, team, month }) {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-9">
      {heading}
      <div className="mt-6 flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-12">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-10">
          {event && <div className="order-1 min-w-0 space-y-4">{event}</div>}
          <div className="order-3 min-w-0 space-y-10">{tasks}</div>
          {team && <div className="order-4 min-w-0 space-y-10">{team}</div>}
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-9">
          <div className={`${dayDone ? 'order-5' : 'order-2'} min-w-0 lg:order-none`}>{today}</div>
          {week && <div className={`${dayDone ? 'order-5' : 'order-2'} min-w-0 lg:order-none`}>{week}</div>}
          <div className="order-6 min-w-0 lg:order-none">{month}</div>
        </div>
      </div>
    </main>
  )
}
