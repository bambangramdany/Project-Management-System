// Menjaga supaya satu akun hanya muncul sekali di daftar peserta ruang Jitsi (JaaS).
//
// Penyebab nama dobel: kalau iframe ruang meeting dilepas begitu saja (tombol Keluar,
// "Sambung ulang suara", tutup tab), server Jitsi tidak diberi tahu bahwa peserta itu pergi.
// Server menyimpan sambungan lama itu sebentar (menunggu kalau-kalau tersambung lagi),
// sementara sambungan baru masuk sebagai peserta baru. Hasilnya nama yang sama muncul dua kali.

// Keluar dengan bersih: kirim "hangup" ke ruang dulu, tunggu sampai ruang bilang sudah keluar
// (paling lama `wait` ms), baru lepas iframe-nya.
export function leaveJitsi(api, { wait = 1500 } = {}) {
  if (!api) return Promise.resolve()
  try { api.removeAllListeners?.() } catch {}
  return new Promise(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      try { api.dispose() } catch {}
      resolve()
    }
    try { api.addListener('videoConferenceLeft', finish) } catch {}
    try { api.executeCommand('hangup') } catch { finish(); return }
    if (wait > 0) setTimeout(finish, wait)
    else finish()
  })
}

// Jaring pengaman: kalau tetap ada sambungan lama yang tertinggal (misalnya HP mati sinyal lalu
// masuk lagi), keluarkan otomatis. Peserta dikenali dari id akun di tiket masuk (JWT); nama tampilan
// hanya dipakai kalau id akun tidak terbaca.
// - Saat saya baru masuk: peserta lain dengan akun yang sama = sambungan lama saya, dikeluarkan.
// - Saat orang lain masuk lagi dengan akun yang sudah ada di ruang: sambungan lamanya dikeluarkan.
// Mengeluarkan peserta hanya bisa oleh moderator; kalau bukan moderator, perintahnya diabaikan Jitsi.
export function watchDuplicateSessions(api) {
  let myId = null
  const firstSeen = new Map() // participant id -> waktu pertama terlihat (0 = sudah ada saat saya masuk)
  const kicked = new Set()
  let timer = null
  let stopped = false
  let initialized = false

  // Sama akun kalau id akunnya sama; kalau salah satu tidak punya id akun, bandingkan nama tampilannya.
  const sameAccount = (a, b) => {
    const ia = a?.userContext?.id
    const ib = b?.userContext?.id
    if (ia && ib) return String(ia) === String(ib)
    return !!a?.displayName && a.displayName === b?.displayName
  }

  const kick = id => {
    if (!id || id === myId || kicked.has(id)) return
    kicked.add(id)
    try { api.executeCommand('kickParticipant', id) } catch {}
  }

  const check = async () => {
    if (stopped || !myId) return
    let info
    try { info = await api.getRoomsInfo() } catch { return }
    const room = info?.rooms?.find(r => r.isMainRoom) || info?.rooms?.[0]
    const people = (room?.participants || []).filter(p => p && p.id)
    const now = Date.now()
    for (const p of people) if (!firstSeen.has(p.id)) firstSeen.set(p.id, !initialized && p.id !== myId ? 0 : now)
    initialized = true

    const groups = []
    for (const p of people) {
      const g = groups.find(list => sameAccount(list[0], p))
      if (g) g.push(p)
      else groups.push([p])
    }
    for (const list of groups) {
      if (list.length < 2) continue
      if (list.some(p => p.id === myId)) {
        // Akun saya sendiri: keluarkan sambungan yang sudah ada sebelum saya masuk.
        // Yang masuk setelah saya = sesi lebih baru; sesi itu yang akan mengeluarkan saya.
        const mine = firstSeen.get(myId)
        for (const p of list) if (p.id !== myId && firstSeen.get(p.id) < mine) kick(p.id)
        continue
      }
      // Akun orang lain: pertahankan yang paling baru masuk, sisanya sambungan lama.
      const sorted = [...list].sort((a, b) => firstSeen.get(b.id) - firstSeen.get(a.id))
      const newest = firstSeen.get(sorted[0].id)
      if (firstSeen.get(sorted[1].id) === newest) continue // tidak tahu mana yang lama, biarkan
      for (const p of sorted.slice(1)) kick(p.id)
    }
  }

  const schedule = (ms = 1500) => {
    clearTimeout(timer)
    timer = setTimeout(check, ms)
  }

  api.addListener('videoConferenceJoined', e => {
    myId = e?.id || null
    schedule(2500)
  })
  api.addListener('participantJoined', () => schedule())
  api.addListener('participantLeft', e => { if (e?.id) firstSeen.delete(e.id) })
  api.addListener('videoConferenceLeft', () => { stopped = true; clearTimeout(timer) })

  return () => { stopped = true; clearTimeout(timer) }
}
