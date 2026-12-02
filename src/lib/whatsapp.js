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
