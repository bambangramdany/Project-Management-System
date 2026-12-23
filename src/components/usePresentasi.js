'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

// Mode Presentasi (papan progres project) di ruang meeting: dipakai Morning Briefing dan Meeting lain.
// Status diikuti tiap POLL_MS; posisi gulir papan pemimpin dikirim ke peserta lewat jalur data
// ruang meeting (cepat) dan disimpan juga di server sebagai cadangan.
const POLL_MS = 3000
const BOARD_SCROLL_MSG = 'wtm-board-scroll'
const SCROLL_MSG_MS = 200
const SCROLL_SAVE_MS = 1500

export function usePresentasi({ endpoint, enabled, apiRef, user }) {
  const [pres, setPres] = useState(null)
  const [canPresent, setCanPresent] = useState(false)
  const [boardProjects, setBoardProjects] = useState([])
  const [hideBoard, setHideBoard] = useState(false)
  const boardScrollRef = useRef(null)
  const stageRowRef = useRef(null) // deretan tahap yang digeser kanan-kiri
  const iAmPresenterRef = useRef(false)
  const lastScrollAtRef = useRef(0)
  const scrollSendRef = useRef({ lastMsg: 0, lastSave: 0, msgTimer: null, saveTimer: null, ratio: 0, at: 0 })

  const applyPresentasi = useCallback(next => {
    if (!next) return
    setPres(cur => (!cur || (next.version || 0) >= (cur.version || 0) ? next : cur))
  }, [])

  const loadBoard = useCallback(async () => {
    try {
      const r = await fetch(`${endpoint}?board=1`)
      if (!r.ok) return
      const d = await r.json()
      applyPresentasi(d.state)
      setCanPresent(!!d.canPresent)
      setBoardProjects(d.projects || [])
    } catch {}
  }, [endpoint, applyPresentasi])

  useEffect(() => {
    if (!enabled) return
    loadBoard()
    const poll = setInterval(async () => {
      try {
        const r = await fetch(endpoint)
        if (r.ok) applyPresentasi((await r.json()).state)
      } catch {}
    }, POLL_MS)
    const boardRefresh = setInterval(loadBoard, 60 * 1000)
    return () => { clearInterval(poll); clearInterval(boardRefresh) }
  }, [enabled, endpoint, loadBoard, applyPresentasi])

  // Peserta ikut gulir papan pemimpin. Gulir manual tetap boleh; gerakan pemimpin berikutnya menarik lagi.
  const applyBoardScroll = useCallback((ratio, at, ratioX) => {
    if (iAmPresenterRef.current) return
    const t = Number(at)
    if (!Number.isFinite(t) || t <= lastScrollAtRef.current) return
    lastScrollAtRef.current = t
    // Posisi dikirim sebagai perbandingan 0-1, karena lebar dan tinggi layar tiap HP berbeda
    const follow = (el, value, side, size, view) => {
      const r = Number(value)
      const max = el ? el[size] - el[view] : 0
      if (!Number.isFinite(r) || max <= 0) return
      el.scrollTo({ [side]: Math.round(Math.min(1, Math.max(0, r)) * max), behavior: 'smooth' })
    }
    follow(boardScrollRef.current, ratio, 'top', 'scrollHeight', 'clientHeight')
    // Cadangan server tidak menyimpan geser kanan-kiri (ratioX kosong), jadi dilewati
    if (ratioX !== undefined) follow(stageRowRef.current, ratioX, 'left', 'scrollWidth', 'clientWidth')
  }, [])

  // Pasang di api Jitsi: api.addListener('endpointTextMessageReceived', handleEndpointMessage)
  const handleEndpointMessage = useCallback(e => {
    let m = null
    try { m = JSON.parse(e?.data?.eventData?.text || '') } catch {}
    if (m?.t === BOARD_SCROLL_MSG) applyBoardScroll(m.r, m.at, m.x)
  }, [applyBoardScroll])

  const saveBoardScroll = useCallback(async (ratio, at) => {
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'scroll', ratio, at }) })
      const d = await r.json().catch(() => ({}))
      if (d.state) applyPresentasi(d.state)
    } catch {}
  }, [endpoint, applyPresentasi])

  const sendBoardScroll = useCallback(() => {
    const el = boardScrollRef.current
    if (!el || !iAmPresenterRef.current) return
    const s = scrollSendRef.current
    const max = el.scrollHeight - el.clientHeight
    s.ratio = max > 0 ? el.scrollTop / max : 0
    const row = stageRowRef.current
    const maxX = row ? row.scrollWidth - row.clientWidth : 0
    const x = maxX > 0 ? row.scrollLeft / maxX : 0
    s.at = Date.now()
    try { apiRef.current?.executeCommand('sendEndpointTextMessage', '', JSON.stringify({ t: BOARD_SCROLL_MSG, r: s.ratio, x, at: s.at })) } catch {}
    const wait = SCROLL_SAVE_MS - (s.at - s.lastSave)
    if (wait <= 0) {
      s.lastSave = s.at
      saveBoardScroll(s.ratio, s.at)
    } else if (!s.saveTimer) {
      s.saveTimer = setTimeout(() => { s.saveTimer = null; s.lastSave = Date.now(); saveBoardScroll(s.ratio, s.at) }, wait)
    }
  }, [apiRef, saveBoardScroll])

  const onBoardScroll = useCallback(() => {
    if (!iAmPresenterRef.current) return
    const s = scrollSendRef.current
    const wait = SCROLL_MSG_MS - (Date.now() - s.lastMsg)
    if (wait <= 0) {
      s.lastMsg = Date.now()
      sendBoardScroll()
    } else if (!s.msgTimer) {
      s.msgTimer = setTimeout(() => { s.msgTimer = null; s.lastMsg = Date.now(); sendBoardScroll() }, wait)
    }
  }, [sendBoardScroll])

  const iAmPresenter = !!pres?.active && pres?.presenterId === user?.id
  useEffect(() => { iAmPresenterRef.current = iAmPresenter }, [iAmPresenter])
  // Pemimpin berganti atau presentasi baru: hitung ulang dari awal (jam tiap HP bisa beda)
  useEffect(() => { lastScrollAtRef.current = 0 }, [pres?.presenterId, pres?.active])
  // Cadangan dari server, untuk yang baru masuk atau saat jalur data ruang putus
  useEffect(() => {
    if (pres?.active && pres?.scrollAt) applyBoardScroll(pres.scroll, pres.scrollAt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pres?.scrollAt])
  useEffect(() => () => {
    clearTimeout(scrollSendRef.current.msgTimer)
    clearTimeout(scrollSendRef.current.saveTimer)
  }, [])

  const send = useCallback(async body => {
    // Tampilan pemimpin langsung berubah, lalu disimpan untuk peserta lain
    if (body.action === 'set') {
      setPres(cur => ({ ...(cur || {}), active: true, presenterId: user?.id, presenterName: user?.name, division: body.division || cur?.division || 'ALL', stage: body.stage, projectId: body.projectId ?? null, version: (cur?.version || 0) + 1 }))
    }
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      // Ditolak (dipimpin orang lain) tetap membawa status terbaru, supaya tampilan ikut lagi
      const d = await r.json().catch(() => ({}))
      if (d.state) setPres(d.state)
    } catch {}
  }, [endpoint, user?.id, user?.name])

  return {
    pres, active: !!pres?.active, canPresent, boardProjects, hideBoard, setHideBoard,
    iAmPresenter, send, boardScrollRef, stageRowRef, onBoardScroll, handleEndpointMessage,
  }
}
