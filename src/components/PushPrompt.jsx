'use client'
import { useEffect, useRef, useState } from 'react'
import { BellIcon } from '@heroicons/react/24/outline'

// Baris di Beranda untuk menyalakan push notifikasi (pengingat 08.00 & 17.00).
// iPhone: push hanya bisa dari app yang ditambahkan ke Layar Utama (iOS 16.4+).

const HIDE_KEY = 'push_prompt_hide_until'
const HIDE_DAYS = 3

function base64UrlToUint8Array(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

function sameKey(sub, publicKey) {
  const current = sub?.options?.applicationServerKey
  if (!current) return true // browser tidak memberi tahu: anggap sama
  const a = new Uint8Array(current)
  const b = base64UrlToUint8Array(publicKey)
  return a.length === b.length && a.every((v, i) => v === b[i])
}

async function saveToServer(sub) {
  const res = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  })
  if (!res.ok) {
    const d = await res.json().catch(() => ({}))
    throw Object.assign(new Error(`${d.error || 'Gagal menyimpan'}${d.detail ? ` (${d.detail})` : ''} [${res.status}]`), { step: 'server' })
  }
}

// Service worker yang sudah aktif. pushManager.subscribe gagal (InvalidStateError) kalau
// service worker masih dipasang, jadi tunggu navigator.serviceWorker.ready.
async function readyRegistration() {
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('Service worker belum aktif'), { step: 'sw' })), 10000)),
  ])
}

async function subscribe(reg, publicKey) {
  const opts = { userVisibleOnly: true, applicationServerKey: base64UrlToUint8Array(publicKey) }
  try {
    return await reg.pushManager.subscribe(opts)
  } catch (e) {
    // Layanan push kadang menolak sekali (AbortError); coba sekali lagi
    if (e?.name !== 'AbortError') throw e
    await new Promise(r => setTimeout(r, 1500))
    return reg.pushManager.subscribe(opts)
  }
}

/** Kalimat untuk pengguna, sesuai langkah yang gagal. */
function explain(e, step) {
  const name = e?.name || ''
  const raw = `${name ? name + ': ' : ''}${e?.message || e}`.slice(0, 160)
  if (step === 'permission' || name === 'NotAllowedError') {
    return 'Izin notifikasi belum diberikan. Di iPhone: Pengaturan › Notifikasi › Watermark PM › Izinkan Notifikasi, lalu buka Beranda lagi.'
  }
  if (step === 'key') return `Kunci notifikasi dari server tidak terbaca. (${raw})`
  if (step === 'sw') return `Service worker app belum aktif. Tutup app sepenuhnya, buka lagi, lalu coba. (${raw})`
  if (step === 'subscribe') return `HP menolak pendaftaran notifikasi. (${raw})`
  if (step === 'server') return `Server gagal menyimpan: ${e?.message || ''}`.slice(0, 200)
  return raw
}

function reportError(step, e) {
  fetch('/api/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientError: { step, name: e?.name || null, message: String(e?.message || e).slice(0, 300), ua: navigator.userAgent.slice(0, 200) } }),
  }).catch(() => {})
}

// mode 'settings' (halaman Profil): baris selalu tampil, termasuk saat sudah aktif, dengan Kirim tes.
export default function PushPrompt({ session, mode = 'banner' }) {
  const settings = mode === 'settings'
  // null = tidak tampil; 'off' | 'busy' | 'on' | 'denied' | 'ios-install' | 'ios-old' | 'error'
  const [state, setState] = useState(null)
  const [testMsg, setTestMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const regRef = useRef(null)
  const keyRef = useRef(null)

  useEffect(() => {
    if (!session?.user || session.user.impersonating) return
    const hidden = !settings && Date.now() < Number(localStorage.getItem(HIDE_KEY) || 0)
    const ua = navigator.userAgent
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

    if (!supported) {
      if (isIOS && !hidden) setState(standalone ? 'ios-old' : 'ios-install')
      return
    }
    if (Notification.permission === 'denied') { if (!hidden) setState('denied'); return }

    let cancelled = false
    ;(async () => {
      const [reg, keyRes] = await Promise.all([
        readyRegistration(),
        fetch('/api/push').then(r => (r.ok ? r.json() : null)),
      ])
      regRef.current = reg
      keyRef.current = keyRes?.publicKey || null
      if (!keyRef.current) return
      const sub = await reg.pushManager.getSubscription()
      // Sudah berlangganan dengan kunci yang sama: simpan ulang ke server, baris tidak tampil.
      // Pendaftaran baru hanya dari ketukan (Safari iPhone menolak tanpa ketukan).
      if (Notification.permission === 'granted' && sub && sameKey(sub, keyRef.current)) {
        try {
          await saveToServer(sub)
          if (settings && !cancelled) setState('on')
          return
        } catch { /* lanjut tampilkan tombol */ }
      }
      if (!cancelled && !hidden) setState('off')
    })().catch(() => {})
    return () => { cancelled = true }
  }, [session?.user?.id, session?.user?.impersonating])

  function hide() {
    localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 24 * 3600 * 1000))
    setState(null)
  }

  // Safari iPhone: pushManager.subscribe harus dipanggil langsung dari ketukan, tanpa await
  // sebelumnya, supaya izin dari ketukan itu tidak habis. Safari sendiri yang menampilkan
  // pertanyaan izin bila belum diizinkan. Service worker dan kunci sudah disiapkan saat Beranda dibuka.
  function enable() {
    setState('busy')
    const reg = regRef.current
    const key = keyRef.current
    if (reg?.active && key) {
      let pending
      try {
        pending = reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToUint8Array(key) })
      } catch (e) {
        pending = Promise.reject(e)
      }
      finishEnable(pending, reg, key)
      return
    }
    slowEnable()
  }

  async function finishEnable(pending, reg, key) {
    let step = 'subscribe'
    try {
      let sub
      try {
        sub = await pending
      } catch (e) {
        // Langganan lama dengan kunci lain: hapus lalu daftar ulang (izin sudah ada)
        if (e?.name !== 'InvalidStateError') throw e
        const old = await reg.pushManager.getSubscription()
        if (old) await old.unsubscribe()
        sub = await subscribe(reg, key)
      }
      step = 'server'
      await saveToServer(sub)
      localStorage.removeItem(HIDE_KEY)
      setState('on')
    } catch (e) {
      if ('Notification' in window && Notification.permission === 'denied') { setState('denied'); return }
      console.error('push enable', step, e)
      reportError(step, e)
      setErrMsg(explain(e, e?.step || step))
      setState('error')
    }
  }

  // Jalur cadangan bila service worker atau kunci belum siap saat diketuk
  async function slowEnable() {
    let step = 'permission'
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { setState(permission === 'denied' ? 'denied' : 'off'); return }
      step = 'sw'
      const reg = await readyRegistration()
      regRef.current = reg
      step = 'key'
      const publicKey = keyRef.current || (await fetch('/api/push').then(r => r.json())).publicKey
      if (!publicKey) throw new Error('kunci kosong')
      keyRef.current = publicKey
      step = 'subscribe'
      let sub = await reg.pushManager.getSubscription()
      if (sub && !sameKey(sub, publicKey)) { await sub.unsubscribe(); sub = null }
      if (!sub) sub = await subscribe(reg, publicKey)
      step = 'server'
      await saveToServer(sub)
      localStorage.removeItem(HIDE_KEY)
      setState('on')
    } catch (e) {
      console.error('push enable', step, e)
      reportError(step, e)
      setErrMsg(explain(e, e?.step || step))
      setState('error')
    }
  }

  async function sendTest() {
    setTestMsg('Mengirim...')
    try {
      const r = await fetch('/api/push/test', { method: 'POST' }).then(res => res.json())
      setTestMsg(r?.sent ? 'Terkirim, cek notifikasi di perangkat ini.' : 'Belum terkirim, coba nyalakan ulang.')
    } catch {
      setTestMsg('Belum terkirim, coba lagi.')
    }
  }

  if (!state) return null

  const reminderLine = 'Pengingat Morning Briefing 08.00 dan update progres 17.00 di hari kerja.'

  const view = {
    off: { title: 'Nyalakan notifikasi', sub: reminderLine, action: { label: 'Nyalakan', onClick: enable } },
    busy: { title: 'Menyalakan notifikasi...', sub: 'Pilih Izinkan kalau muncul pertanyaan.' },
    error: { title: 'Notifikasi gagal dinyalakan', sub: errMsg || 'Coba lagi sebentar lagi.', action: { label: 'Coba lagi', onClick: enable } },
    on: { title: 'Notifikasi aktif', sub: testMsg || reminderLine, action: { label: 'Kirim tes', onClick: sendTest }, close: true },
    denied: { title: 'Notifikasi diblokir', sub: 'Izinkan notifikasi untuk Watermark PM di pengaturan HP atau browser, lalu buka Beranda lagi.', close: true },
    'ios-install': { title: 'Notifikasi di iPhone', sub: 'Tambahkan app ke Layar Utama dulu: tap Bagikan, lalu Tambah ke Layar Utama. Buka dari ikonnya, lalu nyalakan di sini.', close: true },
    'ios-old': { title: 'Notifikasi di iPhone', sub: 'Perbarui iOS ke versi 16.4 atau lebih baru supaya notifikasi bisa dinyalakan.', close: true },
  }[state]

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 px-4 sm:px-5 py-3">
        <span className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0" aria-hidden="true">
          <BellIcon className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-gray-900">{view.title}</span>
          <span className="block text-xs text-gray-500">{view.sub}</span>
        </span>
        {view.action && (
          <button type="button" onClick={view.action.onClick}
            className="shrink-0 text-sm font-semibold text-brand-700 px-2 py-2 rounded-lg hover:bg-gray-50 active:bg-gray-100">
            {view.action.label}
          </button>
        )}
        {!settings && (state === 'off' || view.close) && (
          <button type="button" onClick={hide}
            className="shrink-0 text-xs text-gray-500 px-2 py-2 rounded-lg hover:bg-gray-50 active:bg-gray-100">
            {state === 'off' ? 'Nanti' : 'Tutup'}
          </button>
        )}
      </div>
    </div>
  )
}
