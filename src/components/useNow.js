'use client'
import { useEffect, useState } from 'react'

/** Waktu sekarang (ms), diperbarui berkala dan saat tab dibuka lagi. */
export function useNow(everyMs = 15000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, everyMs)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [everyMs])
  return now
}
