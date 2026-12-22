'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import MeetingPeoplePicker from '@/components/MeetingPeoplePicker'
import BriefingBoard from '@/components/BriefingBoard'
import { usePresentasi } from '@/components/usePresentasi'
import { useLockPageScroll } from '@/components/useLockPageScroll'
import JitsiChatToast from '@/components/JitsiChatToast'
import { useJitsiExtras } from '@/components/useJitsiExtras'
import { JITSI_INTERFACE, jitsiConfigOverwrite, loadJitsiScript, meetingDeviceId } from '@/lib/jitsiEmbed'
import { leaveJitsi, watchDuplicateSessions } from '@/lib/jitsiSession'
import MeetingBarButton from '@/components/MeetingBarButton'
import { MeetingEmojiButton, MeetingEmojiLayer } from '@/components/MeetingEmoji'
import { useMeetingEmoji } from '@/components/useMeetingEmoji'
import MeetingMicHelp from '@/components/MeetingMicHelp'
import ShareViewSwitch from '@/components/ShareViewSwitch'
import { checkMicrophone } from '@/lib/micCheck'

export const dynamic = 'force-dynamic'

const PING_MS = 60 * 1000

function formatWhen(iso) {
  const d = new Date(iso)
  const day = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jakarta' })
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  return `${day}, ${time} WIB`
}

function timeWIB(iso) {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
}

export default function MeetingRoomPage() {
  const { id } = useParams()
  const { data: session, status: authStatus } = useSession()
  const router = useRouter()
  const [meeting, setMeeting] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [phase, setPhase] = useState('lobby') // lobby | joining | meeting
  const [joinError, setJoinError] = useState('')
  const [canceling, setCanceling] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newPeople, setNewPeople] = useState({ userIds: [], divisi: [] })
  const [addBusy, setAddBusy] = useState(false)
  const [addError, setAddError] = useState('')
  const [addedNote, setAddedNote] = useState('')

  const containerRef = useRef(null)
  const apiRef = useRef(null)
  const attendanceIdRef = useRef(null)
  const pingRef = useRef(null)
  const tokenRef = useRef(null)
  const reconnectingRef = useRef(false)
  const [reconnecting, setReconnecting] = useState(false)
  const wrapperRef = useRef(null)
  const extras = useJitsiExtras(wrapperRef)
  const emoji = useMeetingEmoji()
  const presentasi = usePresentasi({ endpoint: `/api/meetings/${id}/presentasi`, enabled: phase === 'meeting' && !!meeting?.presentasi, apiRef, user: session?.user })

  useEffect(() => {
    if (authStatus === 'unauthenticated') router.push('/login')
  }, [authStatus, router])

  const load = useCallback(async () => {
    setLoadError('')
    try {
      const r = await fetch(`/api/meetings/${id}`)
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Meeting gagal dimuat.')
      setMeeting(d.meeting)
    } catch (e) {
      setLoadError(e.message)
    }
  }, [id])

  useEffect(() => { if (authStatus === 'authenticated') load() }, [authStatus, load])

  const postAttendance = useCallback((payload, { beacon = false } = {}) => {
    const url = `/api/meetings/${id}/attendance`
    const body = JSON.stringify(payload)
    if (beacon && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))
      return Promise.resolve(null)
    }
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
  }, [id])

  const stopPing = () => { if (pingRef.current) { clearInterval(pingRef.current); pingRef.current = null } }

  const leaveMeeting = useCallback(({ beacon = false } = {}) => {
    stopPing()
    const aid = attendanceIdRef.current
    attendanceIdRef.current = null
    if (aid) postAttendance({ action: 'leave', id: aid }, { beacon })
    // Kirim "hangup" dulu supaya server tahu kita keluar (kalau tidak, nama tertinggal dobel di daftar peserta)
    const api = apiRef.current
    apiRef.current = null
    return leaveJitsi(api, { wait: beacon ? 0 : 1500 })
  }, [postAttendance])

  const exitMeeting = useCallback(async () => {
    await leaveMeeting()
    tokenRef.current = null
    setPhase('lobby')
    load()
  }, [leaveMeeting, load])

  useEffect(() => {
    const onHide = () => { if (attendanceIdRef.current) leaveMeeting({ beacon: true }) }
    window.addEventListener('pagehide', onHide)
    return () => { window.removeEventListener('pagehide', onHide); onHide() }
  }, [leaveMeeting])

  // Swipe dari tepi kiri di iPhone = "kembali". Selama di ruang meeting, tahan dulu dan tanya.
  const inMeeting = phase === 'meeting' || phase === 'joining'
  useLockPageScroll(inMeeting)
  useEffect(() => {
    if (!inMeeting) return
    window.history.pushState({ wtmMeeting: true }, '')
    const onPop = () => {
      if (window.confirm('Keluar dari meeting?')) exitMeeting()
      else window.history.pushState({ wtmMeeting: true }, '')
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (window.history.state?.wtmMeeting) window.history.back()
    }
  }, [inMeeting, exitMeeting])

  function mountJitsi(data) {
    const api = new window.JitsiMeetExternalAPI(data.domain, {
      roomName: data.roomName,
      jwt: data.jwt,
      parentNode: containerRef.current,
      width: '100%',
      height: '100%',
      lang: 'id',
      configOverwrite: jitsiConfigOverwrite(data.title),
      interfaceConfigOverwrite: JITSI_INTERFACE,
      userInfo: { displayName: session?.user?.name || '' },
    })
    apiRef.current = api
    extras.attach(api)
    emoji.attachEmoji(api)
    watchDuplicateSessions(api)
    // Gulir papan presentasi dari pemimpin, lewat jalur data ruang meeting (cepat)
    api.addListener('endpointTextMessageReceived', presentasi.handleEndpointMessage)
    api.addListener('videoConferenceJoined', async () => {
      if (attendanceIdRef.current) return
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
    emoji.unlockSound()
    try {
      const r = await fetch(`/api/meetings/${id}/token`, { method: 'POST' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error || 'Belum bisa masuk meeting.')
      await loadJitsiScript(data.appId)
      tokenRef.current = data
      setPhase('meeting')
      await new Promise(res => requestAnimationFrame(() => res()))
      mountJitsi(data)
    } catch (e) {
      leaveMeeting()
      setPhase('lobby')
      setJoinError(e.message || 'Belum bisa masuk meeting.')
    }
  }

  // Safari di iPhone kadang menahan suara. Pasang ulang ruangnya tanpa keluar halaman.
  async function reconnectAudio() {
    if (!tokenRef.current || reconnecting || reconnectingRef.current) return
    setReconnecting(true)
    // Sekalian cari tahu kalau mikrofon yang bermasalah, supaya penyebabnya bisa dijelaskan
    const issue = await checkMicrophone()
    if (!apiRef.current) { setReconnecting(false); return } // sudah keluar selagi menunggu
    extras.setMicIssue(issue)
    reconnectingRef.current = true
    try {
      const oldApi = apiRef.current
      apiRef.current = null
      await leaveJitsi(oldApi)
      if (containerRef.current) containerRef.current.querySelectorAll('iframe').forEach(f => f.remove())
      let data = tokenRef.current
      const r = await fetch(`/api/meetings/${id}/token`, { method: 'POST' })
      if (r.ok) { data = await r.json(); tokenRef.current = data }
      mountJitsi(data)
    } finally {
      setTimeout(() => { reconnectingRef.current = false; setReconnecting(false) }, 1500)
    }
  }

  async function addPeople() {
    if (addBusy) return
    setAddBusy(true)
    setAddError('')
    try {
      const r = await fetch(`/api/meetings/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newPeople),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Gagal menambah peserta.')
      setAdding(false)
      setNewPeople({ userIds: [], divisi: [] })
      setAddedNote(`${d.added} peserta ditambahkan dan sudah dikirimi notifikasi.`)
      load()
    } catch (e) {
      setAddError(e.message)
    } finally {
      setAddBusy(false)
    }
  }

  async function cancelMeeting() {
    if (canceling) return
    setCanceling(true)
    try {
      const r = await fetch(`/api/meetings/${id}`, { method: 'DELETE' })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error || 'Gagal membatalkan meeting.')
      }
      router.push('/meeting')
    } catch (e) {
      setJoinError(e.message)
      setCanceling(false)
      setConfirmCancel(false)
    }
  }

  if (authStatus !== 'authenticated') return null

  if (inMeeting) {
    const { pres, canPresent: canPresentState, boardProjects, hideBoard, setHideBoard, send: sendPresentasi, boardScrollRef, onBoardScroll, iAmPresenter } = presentasi
    const presOn = !!meeting?.presentasi
    const presActive = presOn && !!pres?.active
    const isDireksiUser = ['OWNER', 'DIRECTOR'].includes(session?.user?.role)
    const boardVisible = presActive && !hideBoard && !extras.big
    return (
      <div ref={wrapperRef} className="fixed inset-0 z-[70] flex flex-col bg-ink" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', overscrollBehavior: 'none' }}>
        <div className="relative z-20 flex flex-nowrap items-center gap-1.5 px-3 py-2 text-white sm:gap-2">
          <p className="mr-auto min-w-0 truncate text-[13px] font-semibold sm:text-sm">{meeting?.title || 'Meeting'}</p>
          {presOn && canPresentState && !presActive && (
            <MeetingBarButton label="Mulai presentasi" short="Presentasi" onClick={() => sendPresentasi({ action: 'start' })} />
          )}
          {presActive && ((iAmPresenter || isDireksiUser) ? (
            <MeetingBarButton label="Akhiri presentasi" short="Akhiri" onClick={() => sendPresentasi({ action: 'stop' })} />
          ) : (
            <MeetingBarButton label={hideBoard ? 'Tampilkan papan' : 'Sembunyikan papan'} short={hideBoard ? 'Buka papan' : 'Tutup papan'} onClick={() => setHideBoard(v => !v)} />
          ))}
          {extras.sharing && <ShareViewSwitch view={extras.shareView} onChange={extras.setShareView} className="hidden sm:flex" />}
          <MeetingEmojiButton onSend={emoji.sendEmoji} cooling={emoji.cooling} disabled={phase !== 'meeting'} />
          <MeetingBarButton label={extras.big ? 'Kecilkan layar' : 'Layar penuh'} short={extras.big ? 'Kecil' : 'Penuh'} onClick={extras.toggleBig} disabled={phase !== 'meeting'} />
          <MeetingBarButton label={reconnecting ? 'Menyambung…' : 'Sambung ulang suara'} short={reconnecting ? 'Menyambung…' : 'Ulang suara'} onClick={reconnectAudio} disabled={reconnecting || phase !== 'meeting'} />
          <MeetingBarButton label="Keluar" onClick={exitMeeting} />
        </div>
        {extras.sharing && <ShareViewSwitch view={extras.shareView} onChange={extras.setShareView} className="mx-3 mb-2 flex sm:hidden" />}
        <MeetingMicHelp issue={extras.micIssue} onRetry={reconnectAudio} onClose={() => extras.setMicIssue(null)} busy={reconnecting} />
        {boardVisible && (
          <div ref={boardScrollRef} onScroll={onBoardScroll} className={`max-h-[45vh] shrink-0 overscroll-contain border-y border-white/10 ${iAmPresenter ? 'overflow-y-auto' : 'overflow-y-hidden'}`} style={iAmPresenter ? undefined : { touchAction: 'none' }}>
            <BriefingBoard
              state={pres}
              projects={boardProjects}
              canControl={iAmPresenter}
              iAmPresenter={iAmPresenter}
              onSelect={({ division, stage, projectId }) => sendPresentasi({ action: 'set', division, stage, projectId })}
            />
          </div>
        )}
        <div ref={containerRef} className="relative min-h-0 flex-1">
          {phase === 'joining' && <p className="p-6 text-center text-sm text-white/70">Menyiapkan ruang meeting…</p>}
          <MeetingEmojiLayer floating={emoji.floating} />
          <JitsiChatToast toast={extras.toast} onOpen={extras.openChat} onClose={extras.dismissToast} />
        </div>
      </div>
    )
  }

  const attended = meeting?.participants.filter(p => p.joinedAt) || []

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Link href="/meeting" className="text-sm font-semibold text-brand-700 hover:underline">‹ Semua meeting</Link>

        {loadError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}
        {!meeting && !loadError && <p className="text-center text-sm text-gray-500">Memuat…</p>}

        {meeting && (
          <>
            <div className="rounded-2xl bg-brand-700 p-5 text-white">
              <h1 className="text-lg font-bold">{meeting.title}</h1>
              <p className="mt-1 text-sm text-brand-100">{formatWhen(meeting.startAt)} · {meeting.durationMin} menit</p>
              <p className="mt-0.5 text-sm text-brand-100">Dibuat {meeting.isCreator ? 'kamu' : meeting.createdByName}</p>
            </div>

            {joinError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{joinError}</p>}

            <div>
              <button type="button" onClick={join} disabled={!meeting.open}
                className="block w-full rounded-xl bg-brand-600 py-3 text-center text-sm font-bold text-white hover:bg-brand-700 disabled:bg-gray-300 disabled:text-gray-600">
                {meeting.open ? 'Masuk Meeting' : meeting.ended ? 'Meeting sudah selesai' : 'Ruang dibuka 15 menit sebelum mulai'}
              </button>
            </div>

            <div className="card p-4">
              <p className="text-sm font-semibold text-gray-800">Peserta ({meeting.participants.length}) · {attended.length} sudah masuk</p>
              <ul className="mt-2 divide-y divide-gray-100">
                {meeting.participants.map(p => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-gray-900">{p.name}</span>
                      {p.jobTitle && <span className="block truncate text-xs text-gray-500">{p.jobTitle}</span>}
                    </span>
                    <span className={`shrink-0 text-xs font-semibold ${p.joinedAt ? 'text-green-700' : 'text-gray-400'}`}>
                      {p.joinedAt ? `Masuk ${timeWIB(p.joinedAt)}` : 'Belum masuk'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {addedNote && <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">{addedNote}</p>}

            {meeting.canManage && !meeting.ended && (
              adding ? (
                <div className="card space-y-3 p-4">
                  <p className="text-sm font-semibold text-gray-900">Tambah peserta</p>
                  <MeetingPeoplePicker value={newPeople} onChange={setNewPeople} exclude={meeting.participants.map(p => p.id)} />
                  {addError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{addError}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={addPeople} disabled={addBusy} className="btn-primary">{addBusy ? 'Menyimpan…' : 'Undang'}</button>
                    <button type="button" onClick={() => { setAdding(false); setAddError('') }} disabled={addBusy} className="btn-secondary">Batal</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => { setAdding(true); setAddedNote('') }} className="btn-secondary w-full">Tambah peserta</button>
              )
            )}

            {meeting.canManage && !meeting.ended && (
              confirmCancel ? (
                <div className="card space-y-2 p-4">
                  <p className="text-sm font-semibold text-gray-900">Batalkan meeting ini?</p>
                  <p className="text-sm text-gray-600">Meeting hilang dari daftar semua peserta.</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={cancelMeeting} disabled={canceling} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                      {canceling ? 'Membatalkan…' : 'Ya, batalkan'}
                    </button>
                    <button type="button" onClick={() => setConfirmCancel(false)} disabled={canceling} className="btn-secondary">Tidak</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmCancel(true)} className="block w-full text-center text-sm font-semibold text-red-700 hover:underline">
                  Batalkan meeting
                </button>
              )
            )}
          </>
        )}
      </main>
    </div>
  )
}
