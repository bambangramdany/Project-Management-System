'use client'
import { useEffect } from 'react'

// Selama di ruang meeting: halaman tidak bisa digulir atau ditarik (efek pantul iPhone),
// supaya ruang meeting tetap diam di layar. Dikembalikan seperti semula saat keluar.
export function useLockPageScroll(active) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return
    const html = document.documentElement
    const body = document.body
    const prev = {
      htmlOverflow: html.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      bodyPosition: body.style.position,
      bodyInset: body.style.inset,
      bodyWidth: body.style.width,
    }
    const scrollY = window.scrollY
    html.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    body.style.overflow = 'hidden'
    body.style.overscrollBehavior = 'none'
    // iPhone Safari baru berhenti memantul bila body dipaku
    body.style.position = 'fixed'
    body.style.inset = '0'
    body.style.width = '100%'
    return () => {
      html.style.overflow = prev.htmlOverflow
      html.style.overscrollBehavior = prev.htmlOverscroll
      body.style.overflow = prev.bodyOverflow
      body.style.overscrollBehavior = prev.bodyOverscroll
      body.style.position = prev.bodyPosition
      body.style.inset = prev.bodyInset
      body.style.width = prev.bodyWidth
      window.scrollTo(0, scrollY)
    }
  }, [active])
}
