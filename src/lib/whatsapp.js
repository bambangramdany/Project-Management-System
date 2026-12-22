/**
 * Kirim pesan WhatsApp via Fonnte API.
 * Docs: https://fonnte.com/docs
 *
 * Nomor dinormalisasi ke format 628xxxxxxxxx (hanya digit) sebelum dikirim,
 * agar spasi / tanda hubung / "+" dari input profil tidak membuat pengiriman gagal.
 */
export function normalizePhone(phone) {
  if (!phone) return null
  let d = String(phone).replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return d || null
}

// Cek kasar format nomor HP Indonesia: 628 + 7–11 digit
export function isValidIdMobile(normalized) {
  return !!normalized && /^628\d{7,11}$/.test(normalized)
}

export async function sendWhatsapp({ phone, message }) {
  const token = process.env.FONNTE_TOKEN
  if (!token) {
    console.error('[whatsapp] FONNTE_TOKEN tidak di-set')
    return { status: false, reason: 'FONNTE_TOKEN not set' }
  }
  const target = normalizePhone(phone)
  if (!target) return { status: false, reason: 'no phone' }

  try {
    const res = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      cache: 'no-store', // tanpa ini Next.js menyimpan jawaban Fonnte: pesan yang isinya sama tidak terkirim lagi
      headers: {
        Authorization: token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        target,
        message,
        countryCode: '62',
      }),
    })
    const data = await res.json()
    if (!data.status) {
      console.error('[whatsapp] Fonnte error:', target, data)
    }
    return data
  } catch (e) {
    console.error('[whatsapp] sendWhatsapp failed:', e)
    return { status: false, reason: String(e?.message || e) }
  }
}

// ── Grup WhatsApp ────────────────────────────────────────────────────────────
// Fonnte hanya bisa mengirim ke grup yang nomor perangkatnya menjadi anggota.
// Daftar grup: fetch-group memperbarui daftar di Fonnte, lalu get-whatsapp-group membacanya.

async function fonntePost(path, body) {
  const token = process.env.FONNTE_TOKEN
  if (!token) return { status: false, reason: 'FONNTE_TOKEN not set' }
  try {
    const res = await fetch(`https://api.fonnte.com/${path}`, {
      method: 'POST',
      cache: 'no-store', // lihat sendWhatsapp
      headers: { Authorization: token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    return await res.json()
  } catch (e) {
    console.error(`[whatsapp] ${path} failed:`, e)
    return { status: false, reason: String(e?.message || e) }
  }
}

export function isWaGroupId(id) {
  return typeof id === 'string' && /^[0-9-]+@g\.us$/.test(id)
}

/** Nomor perangkat Fonnte dan paketnya (tanpa token). */
export async function fonnteDeviceInfo() {
  const d = await fonntePost('device')
  return { number: d?.device || null, status: d?.device_status || null, package: d?.package || null }
}

/** Daftar grup yang diikuti nomor Fonnte: [{ id, name }]. */
export async function listWaGroups() {
  const refreshed = await fonntePost('fetch-group')
  const r = await fonntePost('get-whatsapp-group')
  if (!r?.status || !Array.isArray(r.data)) {
    return { ok: false, groups: [], reason: r?.detail || r?.reason || refreshed?.detail || 'Gagal mengambil daftar grup' }
  }
  const groups = r.data.filter(g => isWaGroupId(g?.id)).map(g => ({ id: g.id, name: String(g.name || g.id) }))
  return { ok: true, groups }
}

export async function sendWhatsappGroup({ groupId, message }) {
  if (!isWaGroupId(groupId)) return { status: false, reason: 'invalid group id' }
  const data = await fonntePost('send', { target: groupId, message })
  if (!data?.status) console.error('[whatsapp] Fonnte group error:', groupId, data)
  return data
}
