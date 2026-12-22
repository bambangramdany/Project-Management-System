'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

// Emoji bersuara di ruang meeting, pengganti emoji bawaan Jitsi. Emoji bawaan selalu ikut masuk kolom chat
// (setelan disableReactionsInChat tidak berefek), jadi di sini dikirim lewat jalur data ruang meeting:
// tampil melayang dan bersuara di semua peserta, tanpa menyentuh chat.
export const MEETING_EMOJIS = [
  { key: 'like', emoji: '👍', label: 'Jempol', sound: 'thumbs-up' },
  { key: 'clap', emoji: '👏', label: 'Tepuk tangan', sound: 'applause' },
  { key: 'laugh', emoji: '😂', label: 'Tertawa', sound: 'laughter' },
  { key: 'love', emoji: '❤️', label: 'Suka', sound: 'love' },
  { key: 'surprised', emoji: '😮', label: 'Kaget', sound: 'surprise' },
  { key: 'boo', emoji: '👎', label: 'Tidak setuju', sound: 'boo' },
  { key: 'silence', emoji: '🦗', label: 'Krik krik', sound: 'crickets' },
]
const BY_KEY = new Map(MEETING_EMOJIS.map(m => [m.key, m]))

const EMOJI_MSG = 'wtm-emoji'
const FLOAT_MS = 3500 // sama dengan durasi .meeting-emoji di globals.css
const MAX_ON_SCREEN = 20
// Batas supaya tidak jadi spam: jeda kirim, jeda terima per orang (sedikit longgar untuk sinyal lambat), jeda suara yang sama
const SEND_GAP_MS = 2000
const RECEIVE_GAP_MS = 1500
const SOUND_GAP_MS = 1500

export function useMeetingEmoji() {
  const apiRef = useRef(null)
  const audioRef = useRef(null) // { ctx, buffers }
  const lastFromRef = useRef(new Map())
  const lastSoundRef = useRef(new Map())
  const timersRef = useRef(new Set())
  const seqRef = useRef(0)
  const [floating, setFloating] = useState([])
  const [cooling, setCooling] = useState(false)
  const coolingRef = useRef(false)

  const later = useCallback((fn, ms) => {
    const t = setTimeout(() => { timersRef.current.delete(t); fn() }, ms)
    timersRef.current.add(t)
  }, [])

  // Dipanggil dari ketukan pengguna (tombol masuk atau tombol emoji): iPhone hanya mengizinkan suara setelah itu.
  const unlockSound = useCallback(() => {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    try {
      if (!audioRef.current) {
        const audio = { ctx: new Ctx(), buffers: new Map() }
        audioRef.current = audio
        MEETING_EMOJIS.forEach(async m => {
          try {
            const r = await fetch(`/sounds/reactions-${m.sound}.mp3`)
            if (r.ok) audio.buffers.set(m.key, await audio.ctx.decodeAudioData(await r.arrayBuffer()))
          } catch {}
        })
      }
      audioRef.current.ctx.resume?.()?.catch?.(() => {})
    } catch {}
  }, [])

  const show = useCallback((m, name) => {
    const id = ++seqRef.current
    const left = 10 + Math.random() * 70
    setFloating(cur => [...cur, { id, emoji: m.emoji, name, left }].slice(-MAX_ON_SCREEN))
    later(() => setFloating(cur => cur.filter(f => f.id !== id)), FLOAT_MS)

    const audio = audioRef.current
    const buffer = audio?.buffers.get(m.key)
    const now = Date.now()
    if (!buffer || audio.ctx.state !== 'running' || now - (lastSoundRef.current.get(m.key) || 0) < SOUND_GAP_MS) return
    lastSoundRef.current.set(m.key, now)
    try {
      const src = audio.ctx.createBufferSource()
      src.buffer = buffer
      src.connect(audio.ctx.destination)
      src.start()
    } catch {}
  }, [later])

  const attachEmoji = useCallback(api => {
    apiRef.current = api
    api.addListener('endpointTextMessageReceived', e => {
      let m = null
      try { m = JSON.parse(e?.data?.eventData?.text || '') } catch {}
      const item = m?.t === EMOJI_MSG ? BY_KEY.get(m.e) : null
      if (!item) return
      const from = e?.data?.senderInfo?.id || ''
      const now = Date.now()
      if (now - (lastFromRef.current.get(from) || 0) < RECEIVE_GAP_MS) return
      lastFromRef.current.set(from, now)
      show(item, api.getDisplayName?.(from) || 'Peserta')
    })
  }, [show])

  const sendEmoji = useCallback(key => {
    const item = BY_KEY.get(key)
    if (!item || !apiRef.current || coolingRef.current) return
    unlockSound()
    try { apiRef.current.executeCommand('sendEndpointTextMessage', '', JSON.stringify({ t: EMOJI_MSG, e: key })) } catch {}
    show(item, 'Kamu')
    coolingRef.current = true
    setCooling(true)
    later(() => { coolingRef.current = false; setCooling(false) }, SEND_GAP_MS)
  }, [later, show, unlockSound])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach(clearTimeout)
      timers.clear()
      audioRef.current?.ctx.close?.()?.catch?.(() => {})
      audioRef.current = null
    }
  }, [])

  return { attachEmoji, sendEmoji, unlockSound, floating, cooling }
}
