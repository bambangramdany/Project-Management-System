'use client'
import { useEffect, useState } from 'react'

// Tujuan komentar yang diminta lewat notifikasi: { key: '<kind>-<id>', commentId, at }.
// Halaman baru (termasuk dari push HP) membacanya dari URL saat mount. Bila halamannya
// sudah terbuka, lonceng memanggil announceKomentar() karena halaman tidak dimuat ulang.
const EVENT = 'wm:komentar'
let current = null

function parse(search) {
  const q = new URLSearchParams(search)
  const key = q.get('komentar')
  return key ? { key, commentId: q.get('c') } : null
}

// Semua komponen mendapat `at` yang sama untuk tujuan yang sama, supaya hanya digulir sekali
function remember(t) {
  if (!t) return null
  if (current?.key !== t.key || current?.commentId !== t.commentId) current = { ...t, at: Date.now() }
  return current
}

export function announceKomentar(link) {
  const [path, search = ''] = link.split('?')
  const t = parse(search)
  if (!t) return
  current = { ...t, at: Date.now() }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { ...current, path } }))
}

export function useKomentarTarget() {
  const [target, setTarget] = useState(null)
  useEffect(() => {
    const fromUrl = () => setTarget(remember(parse(window.location.search)))
    // Hanya halaman tujuan yang merespons; halaman yang akan ditinggalkan diam
    const path = window.location.pathname
    const fromBell = e => { if (e.detail.path === path) setTarget(e.detail) }
    fromUrl()
    window.addEventListener(EVENT, fromBell)
    window.addEventListener('popstate', fromUrl)
    return () => {
      window.removeEventListener(EVENT, fromBell)
      window.removeEventListener('popstate', fromUrl)
    }
  }, [])
  return target
}

const scrolled = new Set()

/**
 * Gulir ke komentar tujuan (atau ke kartunya bila komentarnya tidak ada) dan tandai sebentar.
 * `count` = jumlah komentar yang tampil, null selama belum tampil.
 * Mengembalikan id komentar yang sedang disorot.
 */
export function useScrollToComment(target, count, cardRef) {
  const [highlight, setHighlight] = useState(null)
  useEffect(() => {
    if (!target || count === null || scrolled.has(target.at)) return
    const find = () => {
      const card = cardRef.current
      if (!card) return null
      const comment = target.commentId && card.querySelector(`[data-comment-id="${CSS.escape(target.commentId)}"]`)
      return { el: comment || card, comment: !!comment }
    }
    // Komentar baru bisa belum ikut termuat: tunggu sampai muncul sebelum menandai selesai
    const timers = [
      setTimeout(() => {
        const found = find()
        if (!found) return
        found.el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        if (found.comment) {
          scrolled.add(target.at)
          setHighlight({ id: target.commentId }) // objek baru: waktu sorot diulang tiap klik
        }
      }, 300),
      // Bagian lain halaman yang termuat belakangan bisa menggeser posisi: luruskan sekali lagi
      setTimeout(() => {
        const found = find()
        if (!found) return
        const r = found.el.getBoundingClientRect()
        if (r.top < 0 || r.bottom > window.innerHeight) found.el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 1400),
    ]
    return () => timers.forEach(clearTimeout)
  }, [target, count, cardRef])
  useEffect(() => {
    if (!highlight) return
    const t = setTimeout(() => setHighlight(null), 4000)
    return () => clearTimeout(t)
  }, [highlight])
  return highlight?.id ?? null
}
