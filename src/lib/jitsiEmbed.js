// Pengaturan ruang Jitsi (JaaS) yang dipakai Morning Briefing dan menu Meeting.

// 'sharedvideo' = putar video YouTube bareng: tiap peserta memutar videonya sendiri (dengan suara),
// waktunya diselaraskan. Ini jalan di HP juga, beda dengan share layar + suara tab.
export const JITSI_TOOLBAR = ['microphone', 'camera', 'desktop', 'sharedvideo', 'chat', 'raisehand', 'participants-pane', 'tileview', 'settings', 'hangup']

export function jitsiConfigOverwrite(subject) {
  return {
    startWithAudioMuted: true,
    startWithVideoMuted: true,
    prejoinConfig: { enabled: false },
    disableDeepLinking: true,
    subject,
    readOnlyName: true,
    disableInviteFunctions: true,
    toolbarButtons: JITSI_TOOLBAR,
    // Pop up chat bawaan Jitsi besar dan bertumpuk. Diganti pop up kecil milik kita (JitsiChatToast).
    disabledNotifications: ['notify.chatMessages'],
  }
}

export const JITSI_INTERFACE = { MOBILE_APP_PROMO: false, SHOW_JITSI_WATERMARK: false }

// Di HP (layar sempit): share screen/pembicara besar di atas, peserta berjajar di bawah dan bisa digeser.
// Laptop tetap memakai kolom peserta di kanan (bawaan Jitsi).
export function jitsiInterfaceConfig() {
  const phone = typeof window !== 'undefined' && Math.min(window.innerWidth || 0, window.screen?.width || Infinity) < 768
  return phone
    ? { ...JITSI_INTERFACE, VERTICAL_FILMSTRIP: false, FILM_STRIP_MAX_HEIGHT: 110 }
    : JITSI_INTERFACE
}

// Penanda perangkat untuk perkiraan kuota JaaS (lib/jaasUsage.js). Disimpan di browser ini saja.
export function meetingDeviceId() {
  try {
    let id = window.localStorage.getItem('wtm_meeting_device')
    if (!id) {
      id = window.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
      window.localStorage.setItem('wtm_meeting_device', id)
    }
    return id
  } catch {
    return null
  }
}

export function loadJitsiScript(appId) {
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
