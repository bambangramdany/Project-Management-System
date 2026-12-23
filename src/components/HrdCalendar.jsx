'use client'
import { Fragment, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { setHrdCalendar } from '@/lib/holidays'

const CACHE_KEY = 'hrd-holidays'
let applied = '[]'

/** Pasang bila isinya beda dari yang sedang dipakai. true = ada perubahan. */
function apply(json) {
  if (!json || json === applied) return false
  setHrdCalendar(JSON.parse(json))
  applied = json
  return true
}

/** Ambil kalender HRD untuk browser; halaman digambar ulang hanya bila isinya berubah. */
export default function HrdCalendar({ children }) {
  const { status } = useSession()
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (status !== 'authenticated') return
    let active = true
    const update = json => { if (active && apply(json)) setVersion(v => v + 1) }
    try { update(localStorage.getItem(CACHE_KEY)) } catch { /* penyimpanan diblokir */ }
    fetch('/api/holidays')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data) return
        const json = JSON.stringify(data.holidays)
        update(json)
        try { localStorage.setItem(CACHE_KEY, json) } catch { /* penyimpanan diblokir */ }
      })
      .catch(() => {})
    return () => { active = false }
  }, [status])

  return <Fragment key={version}>{children}</Fragment>
}
