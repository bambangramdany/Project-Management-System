'use client'
import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Popup yang terbuka paling akhir ada di ujung array; hanya dia yang menanggapi Esc dan Tab.
const openStack = []

// Taruh sebagai anak pertama panel popup: Esc menutup, Tab berputar di dalam panel,
// dan fokus kembali ke tombol pembuka saat popup ditutup.
export default function DialogKeyboard({ onClose }) {
  const markerRef = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const panel = markerRef.current?.parentElement
    if (!panel) return
    const opener = document.activeElement
    const token = {}
    openStack.push(token)

    if (!panel.contains(document.activeElement)) {
      const first = panel.querySelector(FOCUSABLE)
      if (first) first.focus()
      else {
        if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1')
        panel.focus()
      }
    }

    function onKeyDown(e) {
      if (openStack[openStack.length - 1] !== token) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current?.()
        return
      }
      if (e.key !== 'Tab') return
      const items = Array.from(panel.querySelectorAll(FOCUSABLE)).filter(el => el.offsetParent !== null)
      if (items.length === 0) { e.preventDefault(); return }
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const i = openStack.indexOf(token)
      if (i !== -1) openStack.splice(i, 1)
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus()
    }
  }, [])

  return <span ref={markerRef} hidden />
}
