'use client'
import { useEffect } from 'react'

// iPhone/iPad (dibuka dari home screen): kalau pindah aplikasi saat keyboard terbuka, sekembalinya
// iOS kadang masih menganggap layar terpotong keyboard, sehingga menu bawah melayang di tengah.
// Keyboard ditutup sebelum aplikasi ditinggalkan; saat kembali halaman digeser 1px bolak-balik
// supaya posisi menu dihitung ulang. Isian yang sudah diketik tidak hilang.
export function useIosKeyboardReset() {
  useEffect(() => {
    // navigator.standalone hanya ada di iOS; Android, laptop, dan Safari biasa dilewati.
    if (window.navigator.standalone !== true) return
    let timer
    function onVisibility() {
      clearTimeout(timer)
      if (document.visibilityState === 'hidden') {
        const el = document.activeElement
        if (el?.matches('input, textarea, select, [contenteditable="true"]')) el.blur()
        return
      }
      timer = setTimeout(() => {
        window.scrollBy(0, 1)
        window.scrollBy(0, -1)
      }, 300)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])
}
