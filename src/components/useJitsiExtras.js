'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

const TOAST_MS = 4000

// Tambahan di atas ruang Jitsi: pop up chat kecil (satu saja, di atas) dan tombol layar penuh.
// attach(api) dipanggil setiap kali ruang dipasang (termasuk saat "Sambung ulang suara").
export function useJitsiExtras(wrapperRef) {
  const apiRef = useRef(null)
  const chatOpenRef = useRef(false)
  const filmstripVisibleRef = useRef(true)
  const hidFilmstripRef = useRef(false)
  const sharingCountRef = useRef(0)
  const timerRef = useRef(null)
  const [toast, setToast] = useState(null)
  const [big, setBig] = useState(false)
  const bigRef = useRef(false)
  useEffect(() => { bigRef.current = big }, [big])

  const dismissToast = useCallback(() => {
    clearTimeout(timerRef.current)
    setToast(null)
  }, [])

  const openChat = useCallback(() => {
    dismissToast()
    if (!chatOpenRef.current) {
      try { apiRef.current?.executeCommand('toggleChat') } catch {}
    }
  }, [dismissToast])

  // Kembalikan daftar peserta (filmstrip) dan orientasi layar seperti semula
  const restoreLayout = useCallback(() => {
    const api = apiRef.current
    if (api && hidFilmstripRef.current && !filmstripVisibleRef.current) {
      try { api.executeCommand('toggleFilmStrip') } catch {}
    }
    hidFilmstripRef.current = false
    try { window.screen?.orientation?.unlock?.() } catch {}
  }, [])

  const exitBig = useCallback(() => {
    restoreLayout()
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
    setBig(false)
  }, [restoreLayout])

  const enterBig = useCallback(async () => {
    const api = apiRef.current
    // Sembunyikan kotak peserta di samping supaya layar yang dibagikan dapat ruang penuh
    if (api && filmstripVisibleRef.current) {
      try { api.executeCommand('toggleFilmStrip'); hidFilmstripRef.current = true } catch {}
    }
    const el = wrapperRef.current
    try {
      if (el?.requestFullscreen && !document.fullscreenElement) await el.requestFullscreen({ navigationUI: 'hide' })
    } catch {}
    // Android: putar ke mendatar. iPhone tidak mengizinkan, pengguna memutar HP sendiri.
    try { await window.screen?.orientation?.lock?.('landscape') } catch {}
    setBig(true)
  }, [wrapperRef])

  const toggleBig = useCallback(() => { if (big) exitBig(); else enterBig() }, [big, enterBig, exitBig])

  // Keluar layar penuh lewat tombol kembali / gesture HP
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && big) { restoreLayout(); setBig(false) }
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [big, restoreLayout])

  useEffect(() => () => {
    clearTimeout(timerRef.current)
    try { window.screen?.orientation?.unlock?.() } catch {}
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  }, [])

  const attach = useCallback(api => {
    apiRef.current = api
    chatOpenRef.current = false
    filmstripVisibleRef.current = true
    hidFilmstripRef.current = false
    sharingCountRef.current = 0
    // Ruang dipasang ulang saat layar penuh: sembunyikan lagi kotak peserta
    api.addListener('videoConferenceJoined', () => {
      if (bigRef.current && filmstripVisibleRef.current) {
        try { api.executeCommand('toggleFilmStrip'); hidFilmstripRef.current = true } catch {}
      }
    })

    api.addListener('incomingMessage', e => {
      if (chatOpenRef.current) return
      const text = String(e?.message || '').trim()
      if (!text) return
      clearTimeout(timerRef.current)
      // Hanya satu pop up: pesan baru menggantikan yang lama
      setToast({ name: e?.nick || 'Peserta', text, key: Date.now() })
      timerRef.current = setTimeout(() => setToast(null), TOAST_MS)
    })
    api.addListener('chatUpdated', e => {
      chatOpenRef.current = !!e?.isOpen
      if (e?.isOpen) { clearTimeout(timerRef.current); setToast(null) }
    })
    api.addListener('filmstripDisplayChanged', e => { filmstripVisibleRef.current = !!e?.visible })
    // Ada yang mulai share layar: keluar dari tampilan kotak-kotak supaya layarnya tampil besar
    api.addListener('contentSharingParticipantsChanged', e => {
      const n = Array.isArray(e?.data) ? e.data.length : 0
      if (n > sharingCountRef.current) {
        try { api.executeCommand('setTileView', false) } catch {}
      }
      sharingCountRef.current = n
    })
  }, [])

  return { attach, toast, dismissToast, openChat, big, toggleBig }
}
