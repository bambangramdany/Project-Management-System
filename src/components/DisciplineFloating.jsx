'use client'
import { useEffect, useRef, useState } from 'react'
import { TrophyIcon, XMarkIcon } from '@heroicons/react/24/outline'
import DialogKeyboard from '@/components/DialogKeyboard'
import { MORNING_DEADLINE_LABEL } from '@/lib/checkinTime'

const DIV_BADGE = {
  EVENT:        { label: 'EO',  color: 'bg-blue-100 text-blue-700' },
  CREATIVE:     { label: 'CR',  color: 'bg-violet-100 text-violet-700' },
  PH:           { label: 'PH',  color: 'bg-amber-100 text-amber-700' },
  FINANCE_HRGA: { label: 'FN',  color: 'bg-emerald-100 text-emerald-700' },
}

// Jarak geser ke bawah (px) yang menutup panel di HP.
const SWIPE_CLOSE_PX = 80

// Tombol trofi yang menempel di tepi kanan layar. Diklik membuka panel Disiplin Tim:
// di HP naik dari bawah, di laptop muncul dari kanan.
export default function DisciplineFloating({ currentUserId }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const startY = useRef(null)

  const monthLabel = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })

  function load() {
    if (data || loading) return
    setLoading(true)
    const period = new Date().toISOString().slice(0, 7)
    fetch(`/api/daily-checkin/leaderboard?period=${period}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setData(d) })
      .finally(() => setLoading(false))
  }

  function openPanel() {
    setOpen(true)
    load()
  }

  function close() {
    setOpen(false)
    setDragY(0)
    setDragging(false)
    startY.current = null
  }

  // Halaman di belakang panel tidak ikut ter-scroll selama panel terbuka.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  function onTouchStart(e) {
    startY.current = e.touches[0].clientY
    setDragging(true)
  }
  function onTouchMove(e) {
    if (startY.current == null) return
    setDragY(Math.max(0, e.touches[0].clientY - startY.current))
  }
  function onTouchEnd() {
    if (dragY > SWIPE_CLOSE_PX) close()
    else setDragY(0)
    setDragging(false)
    startY.current = null
  }

  const myRank = data?.rows ? data.rows.findIndex(r => r.userId === currentUserId) : -1
  // Skor Pagi dan Sore tertinggi bulan ini. Semua yang seri ikut ditandai; nilai 0 tidak ditandai.
  const bestMorning = data?.rows?.length ? Math.max(...data.rows.map(r => r.morningScore)) : 0
  const bestEvening = data?.rows?.length ? Math.max(...data.rows.map(r => r.eveningScore)) : 0

  return (
    <>
      <button type="button" onClick={openPanel}
        aria-label={`Disiplin Tim ${monthLabel}`} aria-haspopup="dialog" title="Disiplin Tim"
        className="fixed z-[35] top-[40%] w-11 h-[52px] flex items-center justify-center rounded-l-2xl bg-ink text-white shadow-[0_2px_10px_rgba(12,37,50,0.25)] hover:bg-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 print:hidden"
        style={{ right: 'env(safe-area-inset-right)' }}>
        <TrophyIcon className="w-6 h-6" aria-hidden="true" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 print:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={close} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-labelledby="disiplin-tim-title"
            className="absolute inset-x-0 bottom-0 max-h-[80vh] rounded-t-2xl lg:inset-x-auto lg:right-0 lg:top-0 lg:bottom-0 lg:max-h-none lg:w-[400px] lg:rounded-none lg:rounded-l-2xl bg-white flex flex-col shadow-xl"
            style={{
              transform: dragY ? `translateY(${dragY}px)` : undefined,
              transition: dragging ? 'none' : 'transform 150ms ease-out',
              paddingBottom: 'env(safe-area-inset-bottom)',
            }}>
            <DialogKeyboard onClose={close} />
            <div className="shrink-0 touch-none lg:pt-[env(safe-area-inset-top)]"
              onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
              <div className="lg:hidden w-10 h-1 rounded-full bg-gray-300 mx-auto mt-2" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3 px-4 pt-2 pb-3 border-b border-gray-100">
                <div className="min-w-0">
                  <h2 id="disiplin-tim-title" className="text-sm font-bold text-gray-800">Disiplin Tim · {monthLabel}</h2>
                  <p className="text-xs text-gray-500 flex items-center gap-2">
                    {data && !loading ? `${data.rows.length} orang` : 'Peringkat check-in bulan ini'}
                    {myRank >= 0 && (
                      <span className="font-bold px-2 py-0.5 rounded-full bg-brand-100 text-brand-700">Kamu #{myRank + 1}</span>
                    )}
                  </p>
                </div>
                <button type="button" onClick={close} aria-label="Tutup"
                  className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100">
                  <XMarkIcon className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain">
              {loading && <p className="text-xs text-gray-500 text-center py-6">Memuat...</p>}
              {!loading && !data && (
                <p className="text-xs text-gray-500 text-center py-6">Data belum bisa dimuat. Tutup lalu buka lagi untuk mencoba.</p>
              )}
              {data && (
                <>
                  <div className="sticky top-0 bg-white flex items-center px-4 py-1.5 text-xs text-gray-500 font-semibold border-b border-gray-100">
                    <span className="w-6 shrink-0">#</span>
                    <span className="flex-1">Nama</span>
                    <span className="w-8 text-center text-brand-500">Pagi</span>
                    <span className="w-8 text-center text-amber-700">Sore</span>
                    <span className="w-8 text-right font-bold text-gray-500">Skor</span>
                  </div>
                  <div className="divide-y divide-gray-50">
                    {data.rows.map((row, i) => {
                      const isMe = row.userId === currentUserId
                      const div = DIV_BADGE[row.divisi] || { label: '-', color: 'bg-gray-100 text-gray-500' }
                      const scoreColor = row.avgScore >= 75 ? 'text-green-600' : row.avgScore >= 50 ? 'text-amber-500' : 'text-red-600'
                      return (
                        <div key={row.userId}
                          className={`flex items-center px-4 py-2 ${isMe ? 'bg-brand-50' : ''}`}>
                          <span className="w-6 shrink-0 text-xs text-gray-500">{i + 1}</span>
                          <div className="flex-1 min-w-0 flex items-center gap-1.5">
                            <span className={`text-sm font-medium truncate ${isMe ? 'text-brand-700 font-semibold' : 'text-gray-800'}`}>
                              {row.name.split(' ')[0]}
                            </span>
                            <span className={`text-xs font-bold px-1 py-0.5 rounded ${div.color} shrink-0`}>{div.label}</span>
                            {isMe && <span className="text-xs text-brand-500 shrink-0">kamu</span>}
                          </div>
                          <span className="w-8 text-center text-xs tabular-nums text-brand-500">
                            {bestMorning > 0 && row.morningScore === bestMorning
                              ? <span title="Pagi terbaik" className="inline-block min-w-[26px] px-1 py-0.5 rounded-full bg-brand-600 text-white font-bold">{row.morningScore}<span className="sr-only">, Pagi terbaik</span></span>
                              : row.morningScore}
                          </span>
                          <span className="w-8 text-center text-xs tabular-nums text-amber-500">
                            {bestEvening > 0 && row.eveningScore === bestEvening
                              ? <span title="Sore terbaik" className="inline-block min-w-[26px] px-1 py-0.5 rounded-full bg-amber-800 text-white font-bold">{row.eveningScore}<span className="sr-only">, Sore terbaik</span></span>
                              : row.eveningScore}
                          </span>
                          <span className={`w-8 text-right text-sm font-black tabular-nums ${scoreColor}`}>{row.avgScore}</span>
                        </div>
                      )
                    })}
                  </div>
                  {(bestMorning > 0 || bestEvening > 0) && (
                    <p className="text-xs text-gray-500 text-center pt-3 border-t border-gray-100 flex items-center justify-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-full bg-brand-600 text-white font-bold">Pagi</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-800 text-white font-bold">Sore</span>
                      <span>= skor tertinggi bulan ini</span>
                    </p>
                  )}
                  <p className={`text-xs text-gray-500 text-center py-3 ${bestMorning > 0 || bestEvening > 0 ? '' : 'border-t border-gray-100'}`}>
                    {data.workDays} hari kerja · Pagi ≤{MORNING_DEADLINE_LABEL} = 100 · Sore 17–21 = 100 · Terlambat = 50
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
