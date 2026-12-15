import { prisma } from '@/lib/prisma'
import { sendWhatsapp } from '@/lib/whatsapp'

/** Catat hasil kirim WA. Tidak boleh menggagalkan notifikasi (mis. tabel belum dibuat). */
async function logWa({ response, ...data }) {
  try {
    await prisma.waLog.create({ data: { ...data, response: JSON.stringify(response ?? null).slice(0, 2000) }, select: { id: true } })
  } catch (e) {
    console.error('[whatsapp] gagal mencatat WaLog', e?.message || e)
  }
}

// whatsapp=false: hanya notifikasi di aplikasi (untuk info yang tidak mendesak)
// waTitle: judul khusus untuk WA (mis. huruf tebal *JUDUL*); judul di aplikasi tetap `title`
export async function notifyUser({ userId, type, title, message, link, whatsapp = true, waTitle }) {
  if (!userId) return null
  try {
    const [notification, user] = await Promise.all([
      prisma.notification.create({
        data: { userId, type, title, message: message || null, link: link || null },
      }),
      prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
    ])

    if (whatsapp && user?.phone) {
      const waMessage = (waTitle ? [waTitle, message].filter(Boolean).join('\n\n') : [title, message].filter(Boolean).join('\n')) +
        (link ? `\n\nKlik link aplikasi Watermark PM di bawah ini:\nhttps://team.watermark.co.id${link}` : '')
      // Ditunggu (bukan fire-and-forget): di Vercel, proses bisa dibekukan setelah
      // response dikirim sehingga pesan WA yang belum selesai terkirim akan hilang.
      // Bila Fonnte menolak, dicoba sekali lagi setelah 3 detik. Hasil tiap percobaan dicatat.
      for (let attempt = 1; attempt <= 2; attempt++) {
        const res = await sendWhatsapp({ phone: user.phone, message: waMessage })
        await logWa({ userId, notificationId: notification.id, type, title, target: user.phone, ok: !!res?.status, attempt, response: res })
        if (res?.status) break
        if (attempt === 1) await new Promise(r => setTimeout(r, 3000))
      }
    }

    return notification
  } catch (e) {
    console.error('notifyUser failed', e)
    return null
  }
}

// Send a notification to leadership: Owner(s), the Finance & HRGA Director
// (Anung — overall HR oversight), and the division director of `division`
// (if any). Used so performance-review summaries (KPI & per-project scores)
// reach the people responsible for follow-up, without the evaluator having
// to forward anything manually.
export async function notifyManagement({ excludeUserId, division, type, title, message, link }) {
  const recipients = await prisma.user.findMany({
    where: {
      OR: [
        { role: 'OWNER' },
        { role: 'DIRECTOR', divisi: 'FINANCE_HRGA' },
        ...(division ? [{ role: 'DIRECTOR', divisi: division }] : []),
      ],
    },
    select: { id: true },
  })
  const ids = new Set(recipients.map(r => r.id))
  if (excludeUserId) ids.delete(excludeUserId)
  await Promise.all([...ids].map(userId => notifyUser({ userId, type, title, message, link })))
}
