'use client'
import { useCallback, useRef, useState } from 'react'
import { isPhoneScreen } from '@/lib/jitsiEmbed'

// Keadaan menu bawah buatan sendiri untuk HP (MeetingBottomBar). Toolbar bawaan Jitsi menumpang di atas
// video, jadi di HP disembunyikan (lib/jitsiEmbed.js) dan perintahnya dikirim dari menu di luar iframe.
// attach(api) dipanggil setiap kali ruang dipasang (termasuk saat "Sambung ulang suara").
const INITIAL = {
  joined: false, micOn: false, camOn: false, chatOpen: false, unread: 0,
  peopleOpen: false, people: 0, tile: false, hand: false, sharingVideo: false,
}

export function useMeetingBar() {
  const apiRef = useRef(null)
  const [phone, setPhone] = useState(false)
  const [state, setState] = useState(INITIAL)

  const attach = useCallback(api => {
    apiRef.current = api
    // Ditentukan bersamaan dengan pengaturan ruang, supaya toolbar Jitsi dan menu kita tidak tampil berdua
    setPhone(isPhoneScreen())
    setState(INITIAL)
    let myId = null
    const update = patch => { if (apiRef.current === api) setState(cur => ({ ...cur, ...patch })) }
    const countPeople = () => update({ people: api.getNumberOfParticipants?.() || 0 })

    api.addListener('videoConferenceJoined', e => { myId = e?.id || null; update({ joined: true }); countPeople() })
    api.addListener('participantJoined', countPeople)
    api.addListener('participantLeft', countPeople)
    api.addListener('audioMuteStatusChanged', e => update({ micOn: e?.muted === false }))
    api.addListener('videoMuteStatusChanged', e => update({ camOn: e?.muted === false }))
    api.addListener('chatUpdated', e => update({ chatOpen: !!e?.isOpen, unread: e?.unreadCount || 0 }))
    api.addListener('participantsPaneToggled', e => update({ peopleOpen: !!e?.open }))
    api.addListener('tileViewChanged', e => update({ tile: !!e?.enabled }))
    api.addListener('raiseHandUpdated', e => { if (myId && e?.id === myId) update({ hand: !!e.handRaised }) })
  }, [])

  const run = useCallback((...command) => {
    try { apiRef.current?.executeCommand(...command) } catch {}
  }, [])

  // Video YouTube bareng: hanya yang memulai yang bisa menghentikan
  const shareVideo = useCallback(url => {
    run('startShareVideo', url)
    setState(cur => ({ ...cur, sharingVideo: true }))
  }, [run])
  const stopVideo = useCallback(() => {
    run('stopShareVideo')
    setState(cur => ({ ...cur, sharingVideo: false }))
  }, [run])

  return { ...state, phone, attach, run, shareVideo, stopVideo }
}
