'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import BriefingBoard from '@/components/BriefingBoard'

export const dynamic = 'force-dynamic'

const PING_MS = 60 * 1000
const PRESENTASI_POLL_MS = 3000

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
  const tokenRef = useRef(null)
  const reconnectingRef = useRef(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [pres, setPres] = useState(null)
  const [canPresentState, setCanPresent] = useState(false)
  const [boardProjects, setBoardProjects] = useState([])
  const [hideBoard, setHideBoard] = useState(false)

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

  const [waitingBusy, setWaitingBusy] = useState(false)
  const [waitingError, setWaitingError] = useState('')
  const [confirmWaiting, setConfirmWaiting] = useState(false)
  const markWaiting = useCallback(async () => {
    if (waitingBusy) return
    setWaitingBusy(true)
    setWaitingError('')
    try {
      const r = await fetch('/api/briefing/waiting-brief', { method: 'POST' })
      if (!r.ok) throw new Error()
      setConfirmWaiting(false)
      await loadStatus()
    } catch {
      setWaitingError('Gagal menyimpan. Coba lagi.')
    } finally {
      setWaitingBusy(false)
    }
  }, [waitingBusy, loadStatus])

  const stopPing = () => { if (pingRef.current) { clearInterval(pingRef.current); pingRef.current = null } }

  const leaveMeeting = useCallback(({ beacon = false } = {}) => {
    stopPing()
    const id = attendanceIdRef.current
    attendanceIdRef.current = null
    if (id) postAttendance({ action: 'leave', id }, { beacon })
    if (apiRef.current) { try { apiRef.current.dispose() } catch {} apiRef.current = null }
  }, [])

  const exitMeeting = useCallback(() => {
    leaveMeeting()
    tokenRef.current = null
    setPhase('lobby')
    loadStatus()
  }, [leaveMeeting, loadStatus])

  // Tutup tab / pindah halaman: catat jam keluar
  useEffect(() => {
    const onHide = () => { if (attendanceIdRef.current) leaveMeeting({ beacon: true }) }
    window.addEventListener('pagehide', onHide)
    return () => { window.removeEventListener('pagehide', onHide); onHide() }
  }, [leaveMeeting])

  // Swipe dari tepi kiri di iPhone = "kembali". Selama di ruang meeting, tahan dulu dan tanya.
  const inMeeting = phase === 'meeting' || phase === 'joining'
  useEffect(() => {
    if (!inMeeting) return
    window.history.pushState({ briefingMeeting: true }, '')
    const onPop = () => {
      if (window.confirm('Keluar dari briefing?')) exitMeeting()
      else window.history.pushState({ briefingMeeting: true }, '')
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      // Keluar lewat tombol: buang entri riwayat tambahan supaya tombol kembali normal lagi
      if (window.history.state?.briefingMeeting) window.history.back()
    }
  }, [inMeeting, exitMeeting])

  // Pasang ruang Jitsi di kontainer. Dipakai saat masuk dan saat "Sambung ulang suara".
  function mountJitsi(data) {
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
        subject: 'Morning Briefing WTM',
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
      if (attendanceIdRef.current) return // sambung ulang: tetap baris kehadiran yang sama
      const res = await postAttendance({ action: 'join' })
      if (res?.id) {
        attendanceIdRef.current = res.id
        stopPing()
        pingRef.current = setInterval(() => {
          if (attendanceIdRef.current) postAttendance({ action: 'ping', id: attendanceIdRef.current })
        }, PING_MS)
      }
    })
    const close = () => { if (!reconnectingRef.current) exitMeeting() }
    api.addListener('videoConferenceLeft', close)
    api.addListener('readyToClose', close)
  }

  async function join() {
    setJoinError('')
    setPhase('joining')
    try {
      const r = await fetch('/api/briefing/token', { method: 'POST' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error || 'Belum bisa masuk briefing.')
      await loadJitsiScript(data.appId)
      tokenRef.current = data
      setPhase('meeting')
      // Tunggu kontainer meeting tampil
      await new Promise(res => requestAnimationFrame(() => res()))
      mountJitsi(data)
    } catch (e) {
      leaveMeeting()
      setPhase('lobby')
      setJoinError(e.message || 'Belum bisa masuk briefing.')
    }
  }

  // Safari di iPhone kadang menahan suara dari ruang meeting. Pasang ulang ruangnya tanpa keluar halaman.
  async function reconnectAudio() {
    if (!tokenRef.current || reconnectingRef.current) return
    reconnectingRef.current = true
    setReconnecting(true)
    try {
      if (apiRef.current) { try { apiRef.current.dispose() } catch {} apiRef.current = null }
      if (containerRef.current) containerRef.current.querySelectorAll('iframe').forEach(f => f.remove())
      let data = tokenRef.current
      // Tiket berlaku 3 jam; ambil baru kalau gagal dipakai
      const r = await fetch('/api/briefing/token', { method: 'POST' })
      if (r.ok) { data = await r.json(); tokenRef.current = data }
      mountJitsi(data)
    } finally {
      setTimeout(() => { reconnectingRef.current = false; setReconnecting(false) }, 1500)
    }
  }

  // ── Mode Presentasi: status diikuti tiap 3 detik selama di ruang meeting ──
  const applyPresentasi = useCallback(next => {
    if (!next) return
    setPres(cur => (!cur || (next.version || 0) >= (cur.version || 0) ? next : cur))
  }, [])

  const loadBoard = useCallback(async () => {
    try {
      const r = await fetch('/api/briefing/presentasi?board=1')
      if (!r.ok) return
      const d = await r.json()
      applyPresentasi(d.state)
      setCanPresent(!!d.canPresent)
      setBoardProjects(d.projects || [])
    } catch {}
  }, [applyPresentasi])

  useEffect(() => {
    if (phase !== 'meeting') return
    loadBoard()
    const poll = setInterval(async () => {
      try {
        const r = await fetch('/api/briefing/presentasi')
        if (r.ok) applyPresentasi((await r.json()).state)
      } catch {}
    }, PRESENTASI_POLL_MS)
    const boardRefresh = setInterval(loadBoard, 60 * 1000)
    return () => { clearInterval(poll); clearInterval(boardRefresh) }
  }, [phase, loadBoard, applyPresentasi])

  async function sendPresentasi(body) {
    // Tampilan pemimpin langsung berubah, lalu disimpan untuk peserta lain
    if (body.action === 'set') {
      setPres(cur => ({ ...(cur || {}), active: true, presenterId: session?.user?.id, presenterName: session?.user?.name, division: body.division || cur?.division || 'ALL', stage: body.stage, projectId: body.projectId ?? null, version: (cur?.version || 0) + 1 }))
    }
    try {
      const r = await fetch('/api/briefing/presentasi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      // Ditolak (dipimpin orang lain) tetap membawa status terbaru, supaya tampilan ikut lagi
      const d = await r.json().catch(() => ({}))
      if (d.state) setPres(d.state)
    } catch {}
  }

  if (authStatus !== 'authenticated') return null

  if (inMeeting) {
    const presActive = !!pres?.active
    const iAmPresenter = presActive && pres?.presenterId === session?.user?.id
    const isDireksiUser = ['OWNER', 'DIRECTOR'].includes(session?.user?.role)
    const boardVisible = presActive && !hideBoard
    return (
      <div className="fixed inset-0 z-[70] flex flex-col bg-ink" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', overscrollBehavior: 'none' }}>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-white">
          <p className="mr-auto min-w-0 truncate text-sm font-semibold">Morning Briefing WTM</p>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {canPresentState && !presActive && (
              <button type="button" onClick={() => sendPresentasi({ action: 'start' })}
                className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20">
                Mulai presentasi
              </button>
            )}
            {presActive && ((iAmPresenter || isDireksiUser) ? (
              <button type="button" onClick={() => sendPresentasi({ action: 'stop' })}
                className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20">
                Akhiri presentasi
              </button>
            ) : (
              <button type="button" onClick={() => setHideBoard(v => !v)}
                className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20">
                {hideBoard ? 'Tampilkan papan' : 'Sembunyikan papan'}
              </button>
            ))}
            <button type="button" onClick={reconnectAudio} disabled={reconnecting || phase !== 'meeting'}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 disabled:opacity-50">
              {reconnecting ? 'Menyambung…' : 'Sambung ulang suara'}
            </button>
            <button type="button" onClick={exitMeeting}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20">
              Keluar
            </button>
          </div>
        </div>
        {boardVisible && (
          <div className="max-h-[45vh] shrink-0 overflow-y-auto border-y border-white/10">
            <BriefingBoard
              state={pres}
              projects={boardProjects}
              canControl={iAmPresenter}
              iAmPresenter={iAmPresenter}
              onSelect={({ division, stage, projectId }) => sendPresentasi({ action: 'set', division, stage, projectId })}
            />
          </div>
        )}
        <div ref={containerRef} className="relative min-h-0 flex-1 bg-black">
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
        <p className="text-sm font-bold text-orange-800">Siapkan rencana kerja hari ini</p>
        <p className="mt-1 text-sm text-orange-800">Tulis apa yang akan kamu kerjakan hari ini di halaman Tugas, supaya bisa dibahas saat briefing. Tombol masuk aktif setelah rencanamu terisi.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/my-tasks" className="inline-block rounded-xl border border-brand-600 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">Buka halaman Tugas</Link>
          {!confirmWaiting && (
            <button type="button" onClick={() => setConfirmWaiting(true)}
              className="rounded-xl border border-orange-300 bg-white px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">
              Tugas habis, menunggu brief
            </button>
          )}
        </div>
        {confirmWaiting && (
          <div className="mt-3 rounded-xl border border-orange-300 bg-white p-3">
            <p className="text-sm font-bold text-gray-900">Semua tugasmu sudah selesai?</p>
            <p className="mt-1 text-sm text-gray-700">Hari ini kamu akan tercatat &quot;Menunggu brief&quot; di halaman Tugas, dan PM bisa melihatnya.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={markWaiting} disabled={waitingBusy}
                className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
                {waitingBusy ? 'Menyimpan…' : 'Ya, menunggu brief'}
              </button>
              <button type="button" onClick={() => setConfirmWaiting(false)} disabled={waitingBusy}
                className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                Batal
              </button>
            </div>
          </div>
        )}
        {waitingError && <p className="mt-2 text-sm text-red-700">{waitingError}</p>}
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
    ) : info.reason === 'ENDED' ? (
      <div className="rounded-2xl border border-gray-300 bg-white p-4">
        <p className="text-sm font-bold text-gray-800">Morning Briefing hari ini sudah selesai</p>
        <p className="mt-1 text-sm text-gray-600">Ruang ditutup untuk semua pukul 08.30 WIB, termasuk Direksi. Sampai besok pukul 08.00 WIB.</p>
      </div>
    ) : info.reason === 'CLOSED' ? (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
        <p className="text-sm font-bold text-red-800">Ruang briefing sudah ditutup</p>
        <p className="mt-1 text-sm text-red-800">Ruang ditutup pukul 08.10 WIB. Bila berhalangan hadir, kabari HRD.</p>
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
          <h1 className="text-lg font-bold">Morning Briefing WTM</h1>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-white/70">Tujuan</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-white/90">
            <li>Rekap singkat kerjaan kemarin: apa yang sudah selesai dan yang belum.</li>
            <li>Cek rencana hari ini dan kendala yang perlu dibantu.</li>
            <li>Sepakati langkah berikutnya dan siapa yang mengerjakan.</li>
          </ol>
        </div>

        <div className="card p-4">
          <p className="text-sm font-semibold text-gray-800">Ketentuan Morning Briefing</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-gray-600">
            <li>Diadakan setiap hari kerja pukul 08.00 WIB.</li>
            <li>Masuk ruang otomatis tercatat sebagai check-in pagi.</li>
            <li>Ruang ditutup pukul 08.10 WIB. Karyawan yang belum masuk dicatat mangkir.</li>
            <li>Briefing selesai pukul 08.30 WIB. Setelah itu ruang ditutup untuk semua.</li>
            <li>Berhalangan hadir? Kabari HRD sebelum 08.00 WIB.</li>
          </ul>
        </div>

        {loadError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}
        {!info && !loadError && <p className="text-center text-sm text-gray-500">Memuat…</p>}

        {info && (
          <>
            {info.allowed && (
              <div className="flex items-center gap-2 rounded-2xl border border-green-300 bg-green-50 px-4 py-3">
                <span className="h-2 w-2 shrink-0 rounded-full bg-green-600" aria-hidden="true" />
                <p className="text-sm font-semibold text-green-800">
                  {info.direksi ? 'Direksi bisa langsung masuk' : 'Tugas hari ini sudah terisi, kamu bisa masuk'}
                </p>
              </div>
            )}
            {reasonBox}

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
