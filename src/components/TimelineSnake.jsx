'use client'
import { useState, useEffect, useRef } from 'react'

// Lebar minimum satu titik; jumlah kolom mengikuti lebar kartu (HP minimal 2).
const MIN_CELL = 190
const MAX_COLS = 6

/**
 * Timeline "ular": baris 1 kiri → kanan, mentok turun, baris 2 kanan → kiri, dst.
 * Urutan DOM tetap kronologis; posisi visual diatur lewat grid-column.
 */
export default function TimelineSnake({ items, renderDot, renderBody }) {
  const ref = useRef(null)
  const [cols, setCols] = useState(0)

  useEffect(() => {
    const el = ref.current
    const measure = () => setCols(Math.min(MAX_COLS, Math.max(2, Math.floor(el.clientWidth / MIN_CELL))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={ref} className="px-2 py-3">
      {cols > 0 && (
        <ol className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {items.map((item, i) => {
            const row = Math.floor(i / cols)
            const pos = i % cols
            const reversed = row % 2 === 1
            const col = reversed ? cols - 1 - pos : pos
            const hasPrevInRow = pos > 0
            const hasNextInRow = pos < cols - 1 && i < items.length - 1
            const turns = pos === cols - 1 && i < items.length - 1
            return (
              <li key={item.id} className="relative flex flex-col items-center px-3 pt-2 pb-5"
                style={{ gridRowStart: row + 1, gridColumnStart: col + 1 }}>
                {/* garis antar titik dalam satu baris (titik ada di y = 18px) */}
                {hasPrevInRow && <span aria-hidden className={`absolute top-[17px] h-0.5 w-1/2 bg-gray-200 ${reversed ? 'right-0' : 'left-0'}`} />}
                {hasNextInRow && <span aria-hidden className={`absolute top-[17px] h-0.5 w-1/2 bg-gray-200 ${reversed ? 'left-0' : 'right-0'}`} />}
                {/* belokan turun ke baris berikutnya, lewat tepi luar kolom */}
                {turns && (
                  <span aria-hidden className={`absolute top-[17px] h-[calc(100%+2px)] border-y-2 border-gray-200 ${reversed
                    ? 'left-[3px] right-1/2 border-l-2 rounded-l-2xl'
                    : 'right-[3px] left-1/2 border-r-2 rounded-r-2xl'}`} />
                )}
                <div className="relative z-10">{renderDot(item)}</div>
                <div className="relative z-10 mt-2 w-full min-w-0 text-center">{renderBody(item)}</div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
