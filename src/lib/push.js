import webpush from 'web-push'
import { prisma } from '@/lib/prisma'
import { loadAbsences } from '@/lib/absence'
import { isWorkDay, todayWIBStr } from '@/lib/holidays'
import { ensureBriefingTable, isBriefingExempt } from '@/lib/briefing'
import { sendToDailyGroup, dailyGroupMessage } from '@/lib/waGroup'
import { getMessageConfig } from '@/lib/waConfig'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Web Push dari PWA (tanpa layanan pihak ketiga). Kunci VAPID dibuat otomatis sekali dan
// disimpan di AppSetting, kecuali VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY diisi di Vercel env.
// Jangan mengganti kunci yang sudah dipakai: semua perangkat harus menyalakan notifikasi ulang.

const VAPID_SETTING_KEY = 'web_push_vapid'
const VAPID_SUBJECT = 'https://team.watermark.co.id'
const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint")',
  'CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId")',
]

let tableReady = false
export async function ensurePushTable() {
  if (tableReady) return
  for (const sql of TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

let vapid = null
export async function getVapidKeys() {
  if (vapid) return vapid
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    vapid = { publicKey: process.env.VAPID_PUBLIC_KEY.trim(), privateKey: process.env.VAPID_PRIVATE_KEY.trim() }
    return vapid
  }
  let row = await prisma.appSetting.findUnique({ where: { key: VAPID_SETTING_KEY } })
  if (!row) {
    const keys = webpush.generateVAPIDKeys()
    try {
      row = await prisma.appSetting.create({ data: { key: VAPID_SETTING_KEY, value: JSON.stringify(keys) } })
    } catch {
      // Dua permintaan pertama bersamaan: pakai kunci yang tersimpan lebih dulu
      row = await prisma.appSetting.findUnique({ where: { key: VAPID_SETTING_KEY } })
    }
  }
  const { publicKey, privateKey } = JSON.parse(row.value)
  vapid = { publicKey, privateKey }
  return vapid
}

export async function saveSubscription(userId, sub, device) {
  const endpoint = sub?.endpoint
  const p256dh = sub?.keys?.p256dh
  const auth = sub?.keys?.auth
  if (!endpoint || !p256dh || !auth || !/^https:\/\//.test(endpoint)) throw new Error('INVALID_SUBSCRIPTION')
  await ensurePushTable()
  // Perangkat yang sama dipakai login akun lain: langganannya pindah ke akun yang sekarang
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh, auth, device: device || null },
    update: { userId, p256dh, auth, device: device || null },
  })
}

export async function removeSubscription(userId, endpoint) {
  if (!endpoint) return
  await ensurePushTable()
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })
}

/** Kirim satu notifikasi ke semua perangkat milik userIds. Langganan yang sudah mati dihapus. */
export async function sendPushToUsers(userIds, payload, { ttl = 3600 } = {}) {
  const result = { users: userIds.length, devices: 0, sent: 0, failed: 0, removed: 0 }
  if (!userIds.length) return result
  await ensurePushTable()
  const { publicKey, privateKey } = await getVapidKeys()
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } })
  result.devices = subs.length
  const body = JSON.stringify(payload)
  const options = { TTL: ttl, urgency: 'high', vapidDetails: { subject: VAPID_SUBJECT, publicKey, privateKey } }

  const dead = []
  // Kelompok kecil agar tidak membuka terlalu banyak koneksi sekaligus
  for (let i = 0; i < subs.length; i += 20) {
    const batch = subs.slice(i, i + 20)
    const settled = await Promise.allSettled(batch.map(s =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, options)))
    settled.forEach((r, j) => {
      if (r.status === 'fulfilled') { result.sent++; return }
      result.failed++
      const code = r.reason?.statusCode
      // 404/410: langganan sudah tidak berlaku (izin dicabut, app dihapus)
      if (code === 404 || code === 410) dead.push(batch[j].id)
      else console.error('[push] gagal kirim', code, String(r.reason?.body || r.reason?.message || r.reason).slice(0, 300))
    })
  }
  if (dead.length) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: dead } } })
    result.removed = dead.length
  }
  return result
}

// ── Pengingat harian 08.00 & 17.00 WIB ───────────────────────────────────────

export const DAILY_PUSH = {
  morning: {
    title: 'Morning Briefing WTM mulai 08.00',
    body: 'Jangan lupa isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
    url: '/briefing',
    // Lewat 08.10 ruang sudah ditutup: pengingat tidak dikirim lagi
    lastHourWIB: 8 + 10 / 60,
    ttl: 10 * 60,
  },
  evening: {
    title: 'Update progres hari ini',
    body: 'Sudah jam 5 sore. Update progres to-do list hari ini di halaman Tugas.',
    url: '/my-tasks',
    // Batas laporan sore 21.00 WIB
    lastHourWIB: 21,
    ttl: 3 * 3600,
  },
}

/** Penerima: semua karyawan aktif termasuk Direksi, kecuali yang tidak wajib briefing/isi tugas (Office Boy). */
export async function dailyPushRecipients(slot, date) {
  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS } },
    select: { id: true, name: true, email: true },
  })
  const staff = users.filter(u => !isBriefingExempt(u))
  const ids = staff.map(u => u.id)
  if (!ids.length) return []

  const skip = new Set()
  if (slot === 'morning') {
    // Izin pagi sudah disetujui, atau sudah masuk ruang briefing
    const excused = await prisma.dailyCheckIn.findMany({
      where: { date, userId: { in: ids }, morningReasonStatus: 'APPROVED' }, select: { userId: true },
    })
    excused.forEach(c => skip.add(c.userId))
    await ensureBriefingTable()
    const joined = await prisma.briefingAttendance.findMany({ where: { date, userId: { in: ids } }, select: { userId: true } })
    joined.forEach(a => skip.add(a.userId))
  } else {
    // Sudah kirim laporan sore, atau izinnya disetujui
    const done = await prisma.dailyCheckIn.findMany({
      where: { date, userId: { in: ids }, OR: [{ eveningAt: { not: null } }, { eveningReasonStatus: 'APPROVED' }] },
      select: { userId: true },
    })
    done.forEach(c => skip.add(c.userId))
  }
  for (const id of (await loadAbsences({ from: date, userIds: ids })).keys()) skip.add(id) // cuti/ganti hari
  return ids.filter(id => !skip.has(id))
}

async function sendDailyToGroup(slot, title, date) {
  const m = await getMessageConfig(slot)
  if (!m.enabled) return { skipped: 'dimatikan di Notifikasi WA' }
  return sendToDailyGroup({ type: `WA_GROUP_DAILY_${slot.toUpperCase()}`, title, message: dailyGroupMessage(slot, date, m.text) })
}

export async function runDailyPush(slot, { now = Date.now(), dryRun = false } = {}) {
  await loadHrdCalendar()
  const cfg = DAILY_PUSH[slot]
  if (!cfg) throw new Error('UNKNOWN_SLOT')
  const date = todayWIBStr(now)
  if (!isWorkDay(date)) return { slot, date, skipped: 'bukan hari kerja' }
  const wib = new Date(now + 7 * 3600 * 1000)
  const hourWIB = wib.getUTCHours() + wib.getUTCMinutes() / 60
  if (hourWIB > cfg.lastHourWIB) return { slot, date, skipped: 'sudah lewat jamnya' }

  const recipients = await dailyPushRecipients(slot, date)
  if (dryRun) return { slot, date, dryRun: true, recipients: recipients.length }

  // Sekali per hari per slot, walau cron terpanggil dua kali
  const sentKey = `push_sent_${slot}_${date}`
  try {
    await prisma.appSetting.create({ data: { key: sentKey, value: new Date(now).toISOString() } })
  } catch {
    return { slot, date, skipped: 'sudah terkirim hari ini' }
  }
  // Push ke HP dan pesan ke grup WA (bila grup sudah dipilih di Pengaturan) berjalan bersamaan
  const [push, group] = await Promise.all([
    sendPushToUsers(recipients, { title: cfg.title, body: cfg.body, url: cfg.url, tag: `daily-${slot}` }, { ttl: cfg.ttl }),
    sendDailyToGroup(slot, cfg.title, date)
      .catch(e => ({ ok: false, detail: String(e?.message || e) })),
  ])
  return { slot, date, ...push, group }
}
