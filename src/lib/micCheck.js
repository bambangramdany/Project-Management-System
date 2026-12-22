// Cek mikrofon untuk ruang meeting. Kalau browser menolak mikrofon, Jitsi kadang diam saja: tombol mic
// kembali mati tanpa penjelasan. Di sini penyebabnya dicari sendiri supaya bisa dijelaskan ke pengguna.

const PROMPT_WAIT_MS = 20000

// Jenis masalah: 'denied' | 'notfound' | 'busy' | 'unsupported' | 'moderated'
export function micIssueFromError(name = '') {
  if (/permission|NotAllowed|Security/i.test(name)) return 'denied'
  if (/not_?found|constraint|Overconstrained/i.test(name)) return 'notfound'
  return 'busy'
}

// Minta mikrofon sebentar lalu langsung dilepas. Hasil: null (aman atau belum dijawab) atau jenis masalahnya.
export async function checkMicrophone() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'unsupported'
  const request = navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => { stream.getTracks().forEach(t => t.stop()); return null })
    .catch(e => micIssueFromError(e?.name))
  let timer
  // Pertanyaan izin yang dibiarkan tidak boleh menahan proses sambung ulang
  const giveUp = new Promise(resolve => { timer = setTimeout(() => resolve(null), PROMPT_WAIT_MS) })
  const result = await Promise.race([request, giveUp])
  clearTimeout(timer)
  return result
}

// Status izin mikrofon, dibaca tanpa memunculkan pertanyaan izin. null = browser tidak memberi tahu.
export async function microphonePermission() {
  try {
    return await navigator.permissions.query({ name: 'microphone' })
  } catch {
    return null
  }
}

function deviceKind() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

const DENIED_STEPS = {
  ios: 'Safari: tekan ikon di kolom alamat, buka pengaturan situs, lalu izinkan Mikrofon. Chrome: buka Pengaturan iPhone, pilih Chrome, lalu nyalakan Mikrofon.',
  android: 'Tekan ikon di kiri alamat situs, buka Izin, lalu nyalakan Mikrofon. Kalau masih gagal, cek izin Mikrofon untuk browser di Setelan HP.',
  desktop: 'Klik ikon di kiri alamat situs, lalu izinkan Mikrofon. Kalau masih gagal, cek izin mikrofon untuk browser di pengaturan komputer.',
}

export function micIssueText(issue) {
  switch (issue) {
    case 'denied':
      return { title: 'Mikrofon belum diizinkan', body: `${DENIED_STEPS[deviceKind()]} Setelah itu tekan Coba lagi.`, retry: true }
    case 'notfound':
      return { title: 'Mikrofon tidak ditemukan', body: 'Pasang mikrofon atau headset, lalu tekan Coba lagi.', retry: true }
    case 'busy':
      return { title: 'Mikrofon tidak bisa dipakai', body: 'Mungkin sedang dipakai telepon atau aplikasi lain. Tutup dulu, lalu tekan Coba lagi.', retry: true }
    case 'unsupported':
      return { title: 'Browser ini tidak bisa memakai mikrofon', body: 'Buka meeting langsung di Safari atau Chrome, bukan dari dalam aplikasi chat.', retry: false }
    case 'moderated':
      return { title: 'Mikrofon peserta sedang dikunci host', body: 'Tekan Angkat tangan, lalu tunggu host memberi izin bicara.', retry: false }
    default:
      return null
  }
}
