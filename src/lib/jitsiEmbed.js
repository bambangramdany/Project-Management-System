// Pengaturan ruang Jitsi (JaaS) yang dipakai Morning Briefing dan menu Meeting.

// 'sharedvideo' = putar video YouTube bareng: tiap peserta memutar videonya sendiri (dengan suara),
// waktunya diselaraskan. Ini jalan di HP juga, beda dengan share layar + suara tab.
export const JITSI_TOOLBAR = ['microphone', 'camera', 'desktop', 'sharedvideo', 'chat', 'raisehand', 'participants-pane', 'tileview', 'settings', 'hangup']

// HP = layar sempit (di bawah 768px).
export function isPhoneScreen() {
  return typeof window !== 'undefined' && Math.min(window.innerWidth || 0, window.screen?.width || Infinity) < 768
}

// Di HP share layar tidak jalan dengan baik, jadi tombolnya tidak ditampilkan.
// Emoji (dengan suara) punya tombol sendiri di toolbar bawah, tidak di menu titik tiga:
// kalau di menu titik tiga, baris emoji menutupi pilihan lain saat papan presentasi terbuka.
// Sisanya (Tampilan ubin, Bagikan video, Angkat tangan, Pengaturan) ada di menu titik tiga.
const PHONE_TOOLBAR = [...JITSI_TOOLBAR.filter(b => b !== 'desktop'), 'reactions']
const PHONE_MAIN_BUTTONS = [
  ['microphone', 'camera', 'chat', 'reactions', 'participants-pane', 'tileview'],
  ['microphone', 'camera', 'chat', 'reactions', 'participants-pane'],
  ['microphone', 'camera', 'chat', 'reactions'],
  ['microphone', 'camera', 'chat'],
]

export function jitsiConfigOverwrite(subject) {
  const phone = isPhoneScreen()
  return {
    startWithAudioMuted: true,
    startWithVideoMuted: true,
    prejoinConfig: { enabled: false },
    disableDeepLinking: true,
    subject,
    readOnlyName: true,
    disableInviteFunctions: true,
    toolbarButtons: phone ? PHONE_TOOLBAR : JITSI_TOOLBAR,
    // Toolbar bawah selalu tampil, tidak hilang sendiri.
    toolbarConfig: { alwaysVisible: true, autoHideWhileChatIsOpen: false },
    // Pilihan "Show subtitles on stage" di Pengaturan > Umum ikut hilang. Fitur teks/terjemahan otomatis memang tidak dipakai.
    transcription: { enabled: false, disableClosedCaptions: true },
    // Pop up chat bawaan Jitsi besar dan bertumpuk. Diganti pop up kecil milik kita (JitsiChatToast).
    // Pemberitahuan "X dikeluarkan oleh Y" juga dimatikan: sambungan lama yang tertinggal dikeluarkan
    // otomatis (lib/jitsiSession.js), dan pemberitahuan itu hanya membingungkan.
    disabledNotifications: ['notify.chatMessages', 'notify.kickParticipant'],
    ...(phone ? { mainToolbarButtons: PHONE_MAIN_BUTTONS } : {}),
  }
}

export const JITSI_INTERFACE = { MOBILE_APP_PROMO: false, SHOW_JITSI_WATERMARK: false }

// Di HP (layar sempit): share screen/pembicara besar di atas, peserta berjajar di bawah dan bisa digeser.
// Laptop tetap memakai kolom peserta di kanan (bawaan Jitsi).
export function jitsiInterfaceConfig() {
  return isPhoneScreen()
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
