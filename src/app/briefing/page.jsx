'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'

export const dynamic = 'force-dynamic'

const PING_MS = 60 * 1000

// Script Jitsi dari JaaS dimuat sekali per halaman
function loadJitsiScript(appId) {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.JitsiMeetExternalAPI) return Promise.resolve()
  const src = `https://8x8.vc/${appId}/external_api.js`
  const existing = document.querySelector(`script[src="${src}"]`)
  return new Promise((resolve, reject) => {
    const s = existing || document.createElement('script')
    s.addEventListener('load', () => resolve())
    s.addEventListener('error', () => reject(new Error('Script meeting gagal dimuat')))
    if (!existing) { s.src = src; s.async = true; document.body.appendChild(s) }
  })
}

function postAttendance(payload, { beacon = false } = {}) {
  const body = JSON.stringify(payload)
  if (beacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
    navigator.sendBeacon('/api/briefing/attendance', new Blob([body], { type: 'text/plain' }))
    return Promise.resolve(null)
  }
  return fetch('/api/briefing/attendance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
}

export default function BriefingPage() {
  const { data: session, status: authStatus } = useSession()
  const router = useRouter()
  const [info, setInfo] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [phase, setPhase] = useState('lobby') // lobby | joining | meeting
  const [joinError, setJoinError] = useState('')

  const containerRef = useRef(null)
  const apiRef = useRef(null)
  const attendanceIdRef = useRef(null)
  const pingRef = useRef(null)

  useEffect(() => {
    if (authStatus === 'unauthenticated') router.push('/login')
  }, [authStatus, router])

  const loadStatus = useCallback(async () => {
    setLoadError('')
    try {
      const r = await fetch('/api/briefing/status')
      if (!r.ok) throw new Error()
      setInfo(await r.json())
    } catch {
      setLoadError('Status briefing gagal dimuat. Coba muat ulang halaman.')
    }
  }, [])

  useEffect(() => { if (authStatus === 'authenticated') loadStatus() }, [authStatus, loadStatus])

  const stopPing = () => { if (pingRef.current) { clearInterval(pingRef.current); pingRef.current = null } }

  const leaveMeeting = useCallback(({ beacon = false } = {}) => {
    stopPing()
    const id = attendanceIdRef.current
    attendanceIdRef.current = null
    if (id) postAttendance({ action: 'leave', id }, { beacon })
    if (apiRef.current) { try { apiRef.current.dispose() } catch {} apiRef.current = null }
  }, [])

  // Tutup tab / pindah aplikasi di HP: catat jam keluar
  useEffect(() => {
    const onHide = () => { if (attendanceIdRef.current) leaveMeeting({ beacon: true }) }
    window.addEventListener('pagehide', onHide)
    return () => { window.removeEventListener('pagehide', onHide); onHide() }
  }, [leaveMeeting])

  async function join() {
    setJoinError('')
    setPhase('joining')
    try {
      const r = await fetch('/api/briefing/token', { method: 'POST' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error || 'Belum bisa masuk briefing.')
      await loadJitsiScript(data.appId)
      setPhase('meeting')
      // Tunggu kontainer meeting tampil
      await new Promise(res => requestAnimationFrame(() => res()))
      const api = new window.JitsiMeetExternalAPI(data.domain, {
        roomName: data.roomName,
        jwt: data.jwt,
        parentNode: containerRef.current,
        width: '100%',
        height: '100%',
        lang: 'id',
        configOverwrite: {
          startWithAudioMuted: true,
          startWithVideoMuted: true,
          prejoinConfig: { enabled: false },
          disableDeepLinking: true,
          subject: 'Briefing Pagi',
          readOnlyName: true,
          disableInviteFunctions: true,
          toolbarButtons: ['microphone', 'camera', 'desktop', 'chat', 'raisehand', 'participants-pane', 'tileview', 'settings', 'hangup'],
        },
        interfaceConfigOverwrite: {
          MOBILE_APP_PROMO: false,
          SHOW_JITSI_WATERMARK: false,
        },
        userInfo: { displayName: session?.user?.name || '' },
      })
      apiRef.current = api

      api.addListener('videoConferenceJoined', async () => {
        if (attendanceIdRef.current) return
        const res = await postAttendance({ action: 'join' })
        if (res?.id) {
          attendanceIdRef.current = res.id
          stopPing()
          pingRef.current = setInterval(() => {
            if (attendanceIdRef.current) postAttendance({ action: 'ping', id: attendanceIdRef.current })
          }, PING_MS)
        }
      })
      const close = () => { leaveMeeting(); setPhase('lobby'); loadStatus() }
      api.addListener('videoConferenceLeft', close)
      api.addListener('readyToClose', close)
    } catch (e) {
      leaveMeeting()
      setPhase('lobby')
      setJoinError(e.message || 'Belum bisa masuk briefing.')
    }
  }

  if (authStatus !== 'authenticated') return null

  if (phase === 'meeting' || phase === 'joining') {
    return (
      <div className="fixed inset-0 z-[70] flex flex-col bg-ink" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="flex items-center justify-between px-4 py-2 text-white">
          <p className="text-sm font-semibold">Briefing Pagi</p>
          <button
            type="button"
            onClick={() => { leaveMeeting(); setPhase('lobby'); loadStatus() }}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20">
            Keluar
          </button>
        </div>
        <div ref={containerRef} className="relative flex-1 bg-black">
          {phase === 'joining' && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-white/80">Menyambungkan ke ruang briefing…</div>
          )}
        </div>
      </div>
    )
  }

  const reasonBox = info && !info.allowed && (
    info.reason === 'NO_TASK' ? (
      <div className="rounded-2xl border border-orange-300 bg-orange-50 p-4">
        <p className="text-sm font-bold text-orange-800">Isi task hari ini dulu</p>
        <p className="mt-1 text-sm text-orange-800">Tulis minimal 1 task harian di halaman Tugas. Setelah itu tombol masuk briefing langsung aktif.</p>
        <Link href="/my-tasks" className="mt-3 inline-block rounded-xl border border-brand-600 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">Buka halaman Tugas</Link>
      </div>
    ) : info.reason === 'NOT_CONFIGURED' ? (
      <div className="rounded-2xl border border-gray-300 bg-white p-4">
        <p className="text-sm font-bold text-gray-800">Meeting belum disetel</p>
        <p className="mt-1 text-sm text-gray-600">Kunci JaaS (JAAS_APP_ID, JAAS_KEY_ID, JAAS_PRIVATE_KEY) belum dipasang di Vercel. Sementara itu briefing tetap lewat Zoom.</p>
      </div>
    ) : info.reason === 'KEY_FORMAT' ? (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
        <p className="text-sm font-bold text-red-800">Private key JaaS tidak terbaca</p>
        <p className="mt-1 text-sm text-red-800">Isi JAAS_PRIVATE_KEY di Vercel belum lengkap atau rusak. Salin ulang seluruh isi file private key, dari baris BEGIN sampai END, lalu deploy ulang.</p>
      </div>
    ) : info.reason === 'IMPERSONATING' ? (
      <div className="rounded-2xl border border-gray-300 bg-white p-4">
        <p className="text-sm font-bold text-gray-800">Mode pengawasan</p>
        <p className="mt-1 text-sm text-gray-600">Masuk briefing hanya bisa dari akun sendiri.</p>
      </div>
    ) : null
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
        <div className="rounded-2xl bg-brand-700 p-5 text-white shadow-sm">
          <p className="text-xs text-brand-200">Uji coba · Zoom tetap dipakai selama tes</p>
          <h1 className="mt-1 text-lg font-bold">Morning Briefing di app</h1>
          <p className="mt-1 text-sm text-brand-100">Suara, kamera, share screen, dan chat tanpa pindah ke Zoom.</p>
        </div>

        {loadError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}
        {!info && !loadError && <p className="text-center text-sm text-gray-500">Memuat…</p>}

        {info && (
          <>
            {info.allowed && (
              <div className="flex items-center gap-2 rounded-2xl border border-green-300 bg-green-50 px-4 py-3">
                <span className="h-2 w-2 shrink-0 rounded-full bg-green-600" aria-hidden="true" />
                <p className="text-sm font-semibold text-green-800">
                  {info.direksi ? 'Direksi bisa langsung masuk' : `${info.activeTasks} task aktif, kamu bisa masuk`}
                </p>
              </div>
            )}
            {reasonBox}

            <div className="card space-y-1 p-4">
              <p className="text-sm font-semibold text-gray-800">Sebelum masuk</p>
              <p className="text-sm text-gray-600">Mic dan kamera mati saat masuk. Nyalakan sendiri di dalam ruang.</p>
              <p className="text-sm text-gray-600">Share screen bisa dari laptop/PC. Dari HP bisa menonton layar yang dibagikan.</p>
              <p className="text-sm text-gray-600">Jam masuk dan keluar tercatat otomatis untuk HRD.</p>
            </div>

            {joinError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{joinError}</p>}

            <div>
              <button
                type="button"
                onClick={join}
                disabled={!info.allowed}
                className="block w-full rounded-xl bg-brand-600 py-3 text-center text-sm font-bold text-white hover:bg-brand-700 disabled:bg-gray-300 disabled:text-gray-600">
                {info.allowed ? 'Masuk Briefing' : 'Masuk Briefing (terkunci)'}
              </button>
              <p className="mt-2 text-center text-xs text-gray-500">
                {info.onlineNow > 0 ? `${info.onlineNow} orang sedang di ruang briefing` : 'Belum ada yang di ruang briefing'}
              </p>
            </div>

            {info.canSeeRekap && (
              <Link href="/briefing/rekap" className="block text-center text-sm font-semibold text-brand-700 hover:underline">
                Lihat rekap kehadiran briefing
              </Link>
            )}
          </>
        )}
      </main>
    </div>
  )
}
