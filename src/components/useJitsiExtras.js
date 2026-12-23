'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isPhoneScreen } from '@/lib/jitsiEmbed'
import { micIssueFromError, microphonePermission } from '@/lib/micCheck'

const TOAST_MS = 4000
// Tinggi toolbar bawah Jitsi di laptop. Selalu tampil, jadi layar yang dibagikan diberi ruang di atasnya.
// Di HP menunya di luar iframe (MeetingBottomBar), jadi tidak perlu disisakan.
const TOOLBAR_DESKTOP_PX = 80

// Tambahan di atas ruang Jitsi: pop up chat kecil (satu saja, di atas), tombol layar penuh,
// pilihan tampilan saat ada share layar (layar penuh / galeri), dan info masalah mikrofon.
// attach(api) dipanggil setiap kali ruang dipasang (termasuk saat "Sambung ulang suara").
export function useJitsiExtras(wrapperRef) {
  const apiRef = useRef(null)
  const chatOpenRef = useRef(false)
  const filmstripVisibleRef = useRef(true)
  const hidFilmstripRef = useRef(false)
  const sharersRef = useRef([]) // id peserta lain yang sedang share layar
  const tileRef = useRef(null) // tampilan galeri Jitsi sedang aktif? null = belum tahu
  const forcedStageRef = useRef(false) // galeri kita tutup karena ada share; dibuka lagi setelah selesai
  const viewRef = useRef('share')
  const myIdRef = useRef(null)
  const rolesRef = useRef(new Map()) // id peserta -> peran
  const resizeObserverRef = useRef(null)
  const timerRef = useRef(null)
  const [toast, setToast] = useState(null)
  const [big, setBig] = useState(false)
  const bigRef = useRef(false)
  const [sharing, setSharing] = useState(false)
  const [shareView, setShareViewState] = useState('share')
  const [micIssue, setMicIssue] = useState(null)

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

  // Kotak peserta disembunyikan saat layar penuh atau saat menonton share layar; selain itu dikembalikan.
  const syncFilmstrip = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    const hide = bigRef.current || (sharersRef.current.length > 0 && viewRef.current === 'share')
    if (hide && !filmstripVisibleRef.current) return
    if (!hide && (filmstripVisibleRef.current || !hidFilmstripRef.current)) return
    try { api.executeCommand('toggleFilmStrip') } catch { return }
    filmstripVisibleRef.current = !hide
    hidFilmstripRef.current = hide
  }, [])

  // Layar yang dibagikan memakai seluruh ruang di atas toolbar. Angka 0 = kembali ke ukuran bawaan Jitsi.
  const syncShareSize = useCallback(() => {
    const api = apiRef.current
    const height = api?.getIFrame?.()?.clientHeight || 0
    if (!height) return
    const toolbar = isPhoneScreen() ? 0 : TOOLBAR_DESKTOP_PX
    const fit = sharersRef.current.length > 0 ? Math.max(height - toolbar, 0) : 0
    try { api.executeCommand('resizeLargeVideo', 0, fit) } catch {}
  }, [])

  const applyView = useCallback(next => {
    viewRef.current = next
    setShareViewState(next)
    syncFilmstrip()
    syncShareSize()
  }, [syncFilmstrip, syncShareSize])

  const setShareView = useCallback(next => {
    const api = apiRef.current
    if (!api) return
    if (next === 'share') forcedStageRef.current = true
    try { api.executeCommand('setTileView', next === 'gallery') } catch {}
    applyView(next)
  }, [applyView])

  const leaveBig = useCallback(() => {
    bigRef.current = false
    setBig(false)
    syncFilmstrip()
    try { window.screen?.orientation?.unlock?.() } catch {}
  }, [syncFilmstrip])

  const exitBig = useCallback(() => {
    leaveBig()
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [leaveBig])

  const enterBig = useCallback(async () => {
    bigRef.current = true
    setBig(true)
    syncFilmstrip()
    const el = wrapperRef.current
    try {
      if (el?.requestFullscreen && !document.fullscreenElement) await el.requestFullscreen({ navigationUI: 'hide' })
    } catch {}
    // Android: putar ke mendatar. iPhone tidak mengizinkan, pengguna memutar HP sendiri.
    try { await window.screen?.orientation?.lock?.('landscape') } catch {}
  }, [wrapperRef, syncFilmstrip])

  const toggleBig = useCallback(() => { if (big) exitBig(); else enterBig() }, [big, enterBig, exitBig])

  // Keluar layar penuh lewat tombol kembali / gesture HP
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && big) leaveBig()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [big, leaveBig])

  useEffect(() => () => {
    clearTimeout(timerRef.current)
    resizeObserverRef.current?.disconnect()
    try { window.screen?.orientation?.unlock?.() } catch {}
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  }, [])

  const attach = useCallback(api => {
    apiRef.current = api
    chatOpenRef.current = false
    filmstripVisibleRef.current = true
    hidFilmstripRef.current = false
    sharersRef.current = []
    tileRef.current = null
    forcedStageRef.current = false
    viewRef.current = 'share'
    myIdRef.current = null
    rolesRef.current = new Map()
    setSharing(false)
    setShareViewState('share')

    let micPermission = null
    const micBlocked = () => micPermission?.state === 'denied'
    const isModerator = () => rolesRef.current.get(myIdRef.current) === 'moderator'
    const clearModerated = () => setMicIssue(cur => (cur === 'moderated' ? null : cur))
    const clearIfModerator = () => { if (isModerator()) clearModerated() }

    // HP diputar atau jendela diubah ukurannya: hitung ulang ruang untuk layar yang dibagikan
    resizeObserverRef.current?.disconnect()
    const frame = api.getIFrame?.()
    if (frame && typeof ResizeObserver !== 'undefined') {
      resizeObserverRef.current = new ResizeObserver(() => { if (sharersRef.current.length > 0) syncShareSize() })
      resizeObserverRef.current.observe(frame)
    }

    // Ruang dipasang ulang saat layar penuh: sembunyikan lagi kotak peserta
    api.addListener('videoConferenceJoined', e => {
      myIdRef.current = e?.id || null
      syncFilmstrip()
      clearIfModerator()
      microphonePermission().then(status => {
        if (!status) return
        micPermission = status
        const update = () => {
          if (apiRef.current !== api) return
          if (micBlocked()) setMicIssue('denied')
          else setMicIssue(cur => (cur === 'denied' ? null : cur))
        }
        status.onchange = update
        if (micBlocked()) update()
      })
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
    api.addListener('filmstripDisplayChanged', e => {
      filmstripVisibleRef.current = !!e?.visible
      if (e?.visible) hidFilmstripRef.current = false
    })

    // Ada peserta lain mulai share layar: langsung tampil besar. Share layar milik sendiri tidak dihitung,
    // supaya yang sedang presentasi tetap melihat peserta.
    api.addListener('contentSharingParticipantsChanged', e => {
      const ids = Array.isArray(e?.data) ? e.data.map(String) : []
      const me = myIdRef.current
      const others = ids.filter(id => !me || (id !== me && !id.startsWith(`${me}-`)))
      const started = others.some(id => !sharersRef.current.includes(id))
      sharersRef.current = others
      setSharing(others.length > 0)
      if (started) {
        if (tileRef.current !== false) {
          forcedStageRef.current = tileRef.current === true
          try { api.executeCommand('setTileView', false) } catch {}
        }
        applyView('share')
      } else {
        if (others.length === 0 && forcedStageRef.current) {
          forcedStageRef.current = false
          // Berdua saja: bawaan Jitsi memang bukan galeri
          if ((api.getNumberOfParticipants?.() ?? 3) > 2) {
            try { api.executeCommand('setTileView', true) } catch {}
          }
        }
        syncFilmstrip()
        syncShareSize()
      }
    })
    // Tombol ubin di toolbar Jitsi juga mengganti tampilan: samakan dengan pilihan kita
    api.addListener('tileViewChanged', e => {
      tileRef.current = !!e?.enabled
      if (sharersRef.current.length > 0) applyView(e?.enabled ? 'gallery' : 'share')
    })

    api.addListener('micError', e => setMicIssue(micIssueFromError(e?.type)))
    api.addListener('audioMuteStatusChanged', e => { if (e?.muted === false) setMicIssue(micBlocked() ? 'denied' : null) })
    api.addListener('participantRoleChanged', e => {
      rolesRef.current.set(e?.id, e?.role)
      clearIfModerator()
    })
    // Host mengunci mikrofon peserta: tanpa penjelasan, tombol mic terlihat seperti rusak
    api.addListener('moderationStatusChanged', e => {
      if (e?.mediaType !== 'audio') return
      if (e.enabled && !isModerator()) setMicIssue('moderated')
      else clearModerated()
    })
    api.addListener('moderationParticipantApproved', e => {
      if (e?.id === myIdRef.current && e?.mediaType === 'audio') clearModerated()
    })
  }, [applyView, syncFilmstrip, syncShareSize])

  return { attach, toast, dismissToast, openChat, big, toggleBig, sharing, shareView, setShareView, micIssue, setMicIssue }
}
