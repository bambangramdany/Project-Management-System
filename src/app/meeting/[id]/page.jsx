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
import { ChevronLeftIcon } from '@heroicons/react/24/outline'
import { Section } from '@/components/MyTasksLayout'
import { useNow } from '@/components/useNow'
import { clockWIB, dayTitle, dayWIB, endOf, meetingPhase, meetingWindow } from '@/lib/meetingTime'

export const dynamic = 'force-dynamic'

const PING_MS = 60 * 1000

export default function MeetingRoomPage() {
  const { id } = useParams()
  const { data: session, status: authStatus } = useSession()
  const router = useRouter()
  const now = useNow()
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

  const roomPhase = meeting ? meetingPhase(meeting, now) : null
  const roomOpen = !!roomPhase && roomPhase !== 'soon' && roomPhase !== 'ended'
  const attended = meeting?.participants.filter(p => p.joinedAt) || []
  const waiting = meeting?.participants.filter(p => !p.joinedAt) || []
  const day = meeting && dayTitle(dayWIB(meeting.startAt), now)
  const canEdit = !!meeting?.canManage && roomPhase !== 'ended'

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
        <Link href="/meeting" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand-600 hover:underline sm:min-h-0">
          <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />Semua meeting
        </Link>

        {loadError && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{loadError}</p>}
        {!meeting && !loadError && <p role="status" className="mt-4 text-sm text-gray-600">Memuat meeting…</p>}

        {meeting && (
          <>
            <header className="mt-2">
              <h1 className="break-words text-2xl font-extrabold tracking-tight text-ink sm:text-[28px] sm:leading-9">{meeting.title}</h1>
              <p className="mt-1 text-sm leading-6 text-gray-600 sm:text-[15px]">
                Dibuat {meeting.isCreator ? 'kamu' : meeting.createdByName}{meeting.presentasi ? ', dengan Mode Presentasi' : ''}
              </p>
            </header>

            <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-12">
              <aside className="min-w-0 lg:order-last">
                <div className="card p-5">
                  <p className="text-sm font-semibold text-ink">{day.name}, <span className="font-normal text-gray-600">{day.date}</span></p>
                  <p className="mt-1 text-[32px] font-extrabold leading-10 tracking-tight tabular-nums text-ink">
                    {clockWIB(meeting.startAt)}<span className="ml-2 text-sm font-normal tracking-normal text-gray-600">sampai {clockWIB(endOf(meeting))} WIB</span>
                  </p>
                  {roomOpen ? (
                    <button type="button" onClick={join} className="btn-primary mt-4 min-h-[48px] w-full">Masuk ruang</button>
                  ) : (
                    <p className="mt-4 border-t border-gray-200 pt-4 text-sm leading-6 text-gray-600">
                      {roomPhase === 'ended'
                        ? 'Meeting ini sudah selesai dan ruangnya ditutup.'
                        : <>Ruang dibuka pukul <strong className="font-semibold text-ink">{clockWIB(meetingWindow(meeting).opensAt)} WIB</strong>, 15 menit sebelum mulai. Tombol masuk muncul sendiri di sini.</>}
                    </p>
                  )}
                  {roomOpen && <p className="mt-2.5 text-[13px] leading-5 text-gray-600">{ROOM_NOTE[roomPhase]}</p>}
                  {joinError && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{joinError}</p>}
                </div>

                {canEdit && (confirmCancel ? (
                  <div className="mt-5">
                    <p className="text-sm font-semibold text-ink">Batalkan meeting ini?</p>
                    <p className="mt-0.5 text-sm text-gray-600">Meeting hilang dari daftar semua peserta.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={cancelMeeting} disabled={canceling} className="min-h-[44px] rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                        {canceling ? 'Membatalkan…' : 'Ya, batalkan'}
                      </button>
                      <button type="button" onClick={() => setConfirmCancel(false)} disabled={canceling} className="btn-secondary min-h-[44px]">Jangan batalkan</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmCancel(true)} className="mt-2 min-h-[44px] text-sm font-semibold text-red-700 hover:underline">
                    Batalkan meeting
                  </button>
                ))}
              </aside>

              <Section
                title={`Peserta (${meeting.participants.length})`}
                aside={canEdit && !adding && (
                  <button type="button" onClick={() => { setAdding(true); setAddedNote('') }} className="btn-secondary min-h-[44px] sm:min-h-0">Tambah peserta</button>
                )}
              >
                {addedNote && <p role="status" className="mb-3 text-sm font-semibold text-green-800">{addedNote}</p>}
                {adding && (
                  <div className="card mb-5 space-y-4 p-4 sm:p-5">
                    <MeetingPeoplePicker value={newPeople} onChange={setNewPeople} exclude={meeting.participants.map(p => p.id)} />
                    {addError && <p role="alert" className="text-sm font-medium text-red-700">{addError}</p>}
                    <div className="flex gap-2">
                      <button type="button" onClick={addPeople} disabled={addBusy} className="btn-primary min-h-[44px]">{addBusy ? 'Menyimpan…' : 'Undang'}</button>
                      <button type="button" onClick={() => { setAdding(false); setAddError('') }} disabled={addBusy} className="btn-secondary min-h-[44px]">Batal</button>
                    </div>
                  </div>
                )}
                <div className="card divide-y divide-gray-200">
                  {attended.length > 0 && <PeopleList title="Sudah masuk" people={attended} />}
                  {waiting.length > 0 && <PeopleList title={attended.length > 0 ? 'Belum masuk' : 'Diundang'} people={waiting} />}
                </div>
              </Section>
            </div>
          </>
        )}
      </main>
    </div>
  )
}

const ROOM_NOTE = {
  ready: 'Ruang sudah dibuka. Meeting belum mulai.',
  live: 'Meeting sedang berlangsung.',
  over: 'Jadwalnya sudah lewat, ruang masih dibuka sebentar.',
}

function PeopleList({ title, people }) {
  return (
    <section className="px-4 py-4 sm:px-5">
      <h3 className="text-sm font-bold text-ink">{title} <span className="font-normal text-gray-500">{people.length} orang</span></h3>
      <ul className="mt-1.5 grid gap-x-10 sm:grid-cols-2">
        {people.map(p => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium leading-snug text-gray-900">{p.name}</span>
              {p.jobTitle && <span className="block truncate text-[13px] leading-5 text-gray-500">{p.jobTitle}</span>}
            </span>
            {p.joinedAt && <span className="shrink-0 text-[13px] tabular-nums text-gray-600">{clockWIB(p.joinedAt)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
