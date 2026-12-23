'use client'
import { useEffect, useRef, useState } from 'react'
import {
  ChatBubbleOvalLeftEllipsisIcon, Cog6ToothIcon, EllipsisHorizontalIcon, HandRaisedIcon, MicrophoneIcon,
  PhoneXMarkIcon, PlayCircleIcon, Squares2X2Icon, StopCircleIcon, UsersIcon, VideoCameraIcon, VideoCameraSlashIcon,
} from '@heroicons/react/24/outline'

const YOUTUBE_URL = /^https?:\/\/([\w-]+\.)?(youtube\.com|youtu\.be)\//i

function BarButton({ label, onClick, disabled, active, danger, badge, children, ...rest }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} {...rest}
      className={`relative flex h-12 w-12 min-w-0 items-center justify-center rounded-lg disabled:opacity-40 ${danger ? 'bg-red-600' : active ? 'bg-white/20' : ''}`}>
      {children}
      {badge > 0 && <span className="absolute right-0 top-0 rounded-full bg-gray-600 px-1.5 text-[10px] font-bold leading-4">{badge}</span>}
    </button>
  )
}

function SheetItem({ icon: Icon, label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-white/10">
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      {label}
    </button>
  )
}

// Menu bawah ruang meeting di HP. Berada di luar iframe Jitsi, jadi video berhenti tepat di atasnya
// dan tidak ada kotak peserta yang tertutup. bar = hasil useMeetingBar().
export default function MeetingBottomBar({ bar, onHangup }) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false) // isian link YouTube sedang tampil
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const rootRef = useRef(null)
  const off = !bar.joined

  const close = () => { setOpen(false); setAsking(false); setError('') }

  useEffect(() => {
    if (!open) return
    const onDown = e => { if (!rootRef.current?.contains(e.target)) close() }
    // Ketukan di dalam ruang Jitsi (iframe) hanya terlihat sebagai jendela kehilangan fokus
    const onBlur = () => close()
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('blur', onBlur)
    }
  }, [open])

  const submitVideo = e => {
    e.preventDefault()
    const link = url.trim()
    if (!YOUTUBE_URL.test(link)) { setError('Tempel link YouTube yang lengkap, diawali https://'); return }
    bar.shareVideo(link)
    setUrl('')
    close()
  }

  return (
    <div ref={rootRef} className="relative z-30 flex shrink-0 items-center justify-between bg-[#141414] px-2 py-2 text-white">
      {open && (
        <div className="absolute bottom-full right-2 mb-2 w-64 max-w-[calc(100vw-16px)] rounded-xl bg-[#1f1f1f] p-1.5 shadow-lg ring-1 ring-white/20">
          {asking ? (
            <form onSubmit={submitVideo} className="p-1.5">
              <label htmlFor="meeting-video-url" className="text-xs font-semibold">Link YouTube</label>
              <input id="meeting-video-url" type="url" inputMode="url" autoFocus value={url} onChange={e => { setUrl(e.target.value); setError('') }}
                placeholder="https://youtu.be/…" className="mt-1 w-full rounded-lg bg-white px-2 py-2 text-base text-gray-900" />
              {error && <p role="alert" className="mt-1 text-xs text-orange-300">{error}</p>}
              <button type="submit" className="mt-2 min-h-[40px] w-full rounded-lg bg-brand-700 text-sm font-semibold">Putar untuk semua</button>
            </form>
          ) : (
            <>
              <SheetItem icon={HandRaisedIcon} label={bar.hand ? 'Turunkan tangan' : 'Angkat tangan'} onClick={() => { bar.run('toggleRaiseHand'); close() }} />
              {bar.sharingVideo
                ? <SheetItem icon={StopCircleIcon} label="Hentikan video" onClick={() => { bar.stopVideo(); close() }} />
                : <SheetItem icon={PlayCircleIcon} label="Bagikan video" onClick={() => setAsking(true)} />}
              <SheetItem icon={Cog6ToothIcon} label="Pengaturan dan latar" onClick={() => { bar.run('toggleVirtualBackgroundDialog'); close() }} />
            </>
          )}
        </div>
      )}
      <BarButton label={bar.micOn ? 'Matikan mikrofon' : 'Nyalakan mikrofon'} disabled={off} active={!bar.micOn} onClick={() => bar.run('toggleAudio')}>
        <MicrophoneIcon className="h-6 w-6" aria-hidden="true" />
        {!bar.micOn && <span aria-hidden="true" className="absolute h-0.5 w-7 rotate-45 rounded bg-white" />}
      </BarButton>
      <BarButton label={bar.camOn ? 'Matikan kamera' : 'Nyalakan kamera'} disabled={off} active={!bar.camOn} onClick={() => bar.run('toggleVideo')}>
        {bar.camOn ? <VideoCameraIcon className="h-6 w-6" aria-hidden="true" /> : <VideoCameraSlashIcon className="h-6 w-6" aria-hidden="true" />}
      </BarButton>
      <BarButton label="Chat" disabled={off} active={bar.chatOpen} badge={bar.unread} onClick={() => bar.run('toggleChat')}>
        <ChatBubbleOvalLeftEllipsisIcon className="h-6 w-6" aria-hidden="true" />
      </BarButton>
      <BarButton label="Daftar peserta" disabled={off} active={bar.peopleOpen} badge={bar.people} onClick={() => bar.run('toggleParticipantsPane', !bar.peopleOpen)}>
        <UsersIcon className="h-6 w-6" aria-hidden="true" />
      </BarButton>
      <BarButton label="Tampilan ubin" disabled={off} active={bar.tile} onClick={() => bar.run('toggleTileView')}>
        <Squares2X2Icon className="h-6 w-6" aria-hidden="true" />
      </BarButton>
      <BarButton label="Menu lainnya" disabled={off} active={open || bar.hand} aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        <EllipsisHorizontalIcon className="h-6 w-6" aria-hidden="true" />
      </BarButton>
      <BarButton label="Keluar" danger onClick={onHangup}>
        <PhoneXMarkIcon className="h-6 w-6" aria-hidden="true" />
      </BarButton>
    </div>
  )
}
