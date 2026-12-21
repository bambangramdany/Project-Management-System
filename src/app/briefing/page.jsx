'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import BriefingBoard from '@/components/BriefingBoard'
import JitsiChatToast from '@/components/JitsiChatToast'
import { useJitsiExtras } from '@/components/useJitsiExtras'
import { jitsiInterfaceConfig, jitsiConfigOverwrite, loadJitsiScript, meetingDeviceId } from '@/lib/jitsiEmbed'

export const dynamic = 'force-dynamic'

const PING_MS = 60 * 1000
const PRESENTASI_POLL_MS = 3000
// Gulir papan presentasi: posisi pemimpin dikirim ke peserta lewat jalur data ruang meeting,
// dan disimpan juga di server sebagai cadangan (dibaca tiap PRESENTASI_POLL_MS).
const BOARD_SCROLL_MSG = 'wtm-board-scroll'
const SCROLL_MSG_MS = 200
const SCROLL_SAVE_MS = 1500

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
  const wrapperRef = useRef(null)
  const extras = useJitsiExtras(wrapperRef)
  const boardScrollRef = useRef(null)
  const iAmPresenterRef = useRef(false)
  const lastScrollAtRef = useRef(0)
  const scrollSendRef = useRef({ lastMsg: 0, lastSave: 0, msgTimer: null, saveTimer: null, ratio: 0, at: 0 })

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
      configOverwrite: jitsiConfigOverwrite('Morning Briefing WTM'),
      interfaceConfigOverwrite: jitsiInterfaceConfig(),
      userInfo: { displayName: session?.user?.name || '' },
    })
    apiRef.current = api
    extras.attach(api)
    // Gulir papan presentasi dari pemimpin, lewat jalur data ruang meeting (cepat)
    api.addListener('endpointTextMessageReceived', e => {
      let m = null
      try { m = JSON.parse(e?.data?.eventData?.text || '') } catch {}
      if (m?.t === BOARD_SCROLL_MSG) applyBoardScroll(m.r, m.at)
    })

    api.addListener('videoConferenceJoined', async () => {
      if (attendanceIdRef.current) return // sambung ulang: tetap baris kehadiran yang sama
      const res = await postAttendance({ action: 'join', deviceId: meetingDeviceId() })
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

  // ── Gulir papan ikut pemimpin ──
  // Peserta tetap boleh menggulir sendiri; gerakan pemimpin berikutnya menarik layarnya lagi.
  function applyBoardScroll(ratio, at) {
    if (iAmPresenterRef.current) return
    const r = Number(ratio)
    const t = Number(at)
    if (!Number.isFinite(r) || !Number.isFinite(t) || t <= lastScrollAtRef.current) return
    lastScrollAtRef.current = t
    const el = boardScrollRef.current
    if (!el) return
    const max = el.scrollHeight - el.clientHeight
    if (max <= 0) return
    el.scrollTo({ top: Math.round(Math.min(1, Math.max(0, r)) * max), behavior: 'smooth' })
  }

  async function saveBoardScroll(ratio, at) {
    try {
      const r = await fetch('/api/briefing/presentasi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'scroll', ratio, at }) })
      const d = await r.json().catch(() => ({}))
      if (d.state) applyPresentasi(d.state)
    } catch {}
  }

  function sendBoardScroll() {
    const el = boardScrollRef.current
    if (!el || !iAmPresenterRef.current) return
    const s = scrollSendRef.current
    const max = el.scrollHeight - el.clientHeight
    s.ratio = max > 0 ? el.scrollTop / max : 0
    s.at = Date.now()
    try { apiRef.current?.executeCommand('sendEndpointTextMessage', '', JSON.stringify({ t: BOARD_SCROLL_MSG, r: s.ratio, at: s.at })) } catch {}
    const wait = SCROLL_SAVE_MS - (s.at - s.lastSave)
    if (wait <= 0) {
      s.lastSave = s.at
      saveBoardScroll(s.ratio, s.at)
    } else if (!s.saveTimer) {
      s.saveTimer = setTimeout(() => { s.saveTimer = null; s.lastSave = Date.now(); saveBoardScroll(s.ratio, s.at) }, wait)
    }
  }

  function onBoardScroll() {
    if (!iAmPresenterRef.current) return
    const s = scrollSendRef.current
    const wait = SCROLL_MSG_MS - (Date.now() - s.lastMsg)
    if (wait <= 0) {
      s.lastMsg = Date.now()
      sendBoardScroll()
    } else if (!s.msgTimer) {
      s.msgTimer = setTimeout(() => { s.msgTimer = null; s.lastMsg = Date.now(); sendBoardScroll() }, wait)
    }
  }

  const iAmPresenterNow = !!pres?.active && pres?.presenterId === session?.user?.id
  useEffect(() => { iAmPresenterRef.current = iAmPresenterNow }, [iAmPresenterNow])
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
    const boardVisible = presActive && !hideBoard && !extras.big
    return (
      <div ref={wrapperRef} className="fixed inset-0 z-[70] flex flex-col bg-ink" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', overscrollBehavior: 'none' }}>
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
            <button type="button" onClick={extras.toggleBig} disabled={phase !== 'meeting'}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 disabled:opacity-50">
              {extras.big ? 'Kecilkan layar' : 'Layar penuh'}
            </button>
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
          <div ref={boardScrollRef} onScroll={onBoardScroll} className="max-h-[45vh] shrink-0 overflow-y-auto border-y border-white/10">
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
          <JitsiChatToast toast={extras.toast} onOpen={extras.openChat} onClose={extras.dismissToast} />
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
