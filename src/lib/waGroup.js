import { prisma } from '@/lib/prisma'
import { sendWhatsappGroup, isWaGroupId } from '@/lib/whatsapp'

// Grup WhatsApp yang menerima pengingat harian 08.00 & 17.00 (selain push ke HP)
// daftar status Mangkir 13.00 (lihat briefingMangkir.js), dan ringkasan laporan malam semua divisi 21.00 (lihat eveningReport.js).
// Dipilih Direksi di Pengaturan › Grup WA; disimpan di AppSetting.

const SETTING_KEY = 'wa_group_daily'
const APP_URL = 'https://team.watermark.co.id'

// Judul dan link tetap; kalimat isi berganti: per hari dalam seminggu (Senin–Jumat), dan
// tiga versi per hari yang bergilir tiap minggu. Tanpa data tersimpan, hasil ditentukan tanggal.
// Setiap versi pagi wajib menyebut isi to-do list dan ruang ditutup 08.10; versi sore wajib
// menyebut update progres di halaman Tugas.
export const DAILY_GROUP_TEXT = {
  morning: {
    title: 'Morning Briefing WTM mulai 08.00',
    linkLabel: 'Masuk briefing',
    link: '/briefing',
    bodies: {
      1: [
        'Selamat pagi, awal pekan baru! Isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
        'Senin pagi. Tentukan prioritas pekan ini di to-do list, lalu masuk briefing. Ruang ditutup 08.10.',
        'Mulai pekan dengan rapi: isi to-do list hari ini, lalu gabung briefing. Ruang ditutup 08.10.',
      ],
      2: [
        'Selasa pagi. Isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
        'Pekerjaan pekan ini sudah jalan. Update to-do list hari ini, lalu masuk briefing. Ruang ditutup 08.10.',
        'Pagi, tim! To-do list hari ini diisi dulu ya, setelah itu masuk briefing. Ruang ditutup 08.10.',
      ],
      3: [
        'Rabu, tengah pekan. Cek dan isi to-do list hari ini, lalu masuk briefing. Ruang ditutup 08.10.',
        'Pagi! Sudah separuh pekan. Isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
        'Rabu pagi. Pastikan to-do list hari ini terisi sebelum masuk briefing. Ruang ditutup 08.10.',
      ],
      4: [
        'Kamis pagi. Isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
        'Tinggal hari ini dan besok di pekan ini. Isi to-do list hari ini, lalu masuk briefing. Ruang ditutup 08.10.',
        'Pagi, tim! Susun to-do list hari ini, lalu masuk briefing. Ruang ditutup 08.10.',
      ],
      5: [
        'Jumat pagi! Isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
        'Hari terakhir pekan ini. Isi to-do list hari ini, lalu masuk briefing. Ruang ditutup 08.10.',
        'Jumat, saatnya tuntaskan pekerjaan pekan ini. Isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
      ],
    },
  },
  evening: {
    title: 'Update progres hari ini',
    linkLabel: 'Buka Tugas',
    link: '/my-tasks',
    bodies: {
      1: [
        'Sudah jam 5 sore. Update progres to-do list hari ini di halaman Tugas.',
        'Senin sore. Sempatkan update progres to-do list hari ini di halaman Tugas.',
        'Jam 5 sore, waktunya update progres to-do list hari ini di halaman Tugas.',
      ],
      2: [
        'Sudah jam 5 sore. Update progres to-do list hari ini di halaman Tugas.',
        'Selasa sore. Catat progres hari ini di halaman Tugas sebelum pulang.',
        'Jam 5 sore. Jangan lupa update progres to-do list hari ini di halaman Tugas.',
      ],
      3: [
        'Rabu sore, sudah separuh pekan. Update progres to-do list hari ini di halaman Tugas.',
        'Jam 5 sore. Update progres to-do list hari ini di halaman Tugas ya.',
        'Sudah jam 5 sore. Catat progres hari ini di halaman Tugas.',
      ],
      4: [
        'Kamis sore. Update progres to-do list hari ini di halaman Tugas.',
        'Sudah jam 5 sore. Besok hari terakhir pekan ini, update progres hari ini di halaman Tugas dulu.',
        'Jam 5 sore. Update progres to-do list hari ini di halaman Tugas sebelum pulang.',
      ],
      5: [
        'Jumat sore! Update progres to-do list hari ini di halaman Tugas sebelum menutup pekan.',
        'Sudah jam 5 sore. Rapikan dan update progres to-do list hari ini di halaman Tugas.',
        'Akhir pekan sudah dekat. Update progres to-do list hari ini di halaman Tugas dulu ya.',
      ],
    },
  },
}

/** Isi pesan untuk tanggal WIB `ymd`: hari dalam seminggu menentukan kelompok, nomor pekan memilih versinya. */
export function dailyGroupBody(slot, ymd) {
  const t = DAILY_GROUP_TEXT[slot]
  const day = new Date(`${ymd}T00:00:00Z`)
  const list = t.bodies[day.getUTCDay()] || t.bodies[1]
  const week = Math.floor(day.getTime() / (7 * 86400000))
  return list[week % list.length]
}

/** `text`: isi pengganti dari halaman Notifikasi WA; kosong = kalimat bawaan yang bergilir. */
export function dailyGroupMessage(slot, ymd, text = '') {
  const t = DAILY_GROUP_TEXT[slot]
  return `*${t.title}*\n\n${text || dailyGroupBody(slot, ymd)}\n\n${t.linkLabel}:\n${APP_URL}${t.link}`
}

export async function getDailyGroup() {
  const row = await prisma.appSetting.findUnique({ where: { key: SETTING_KEY } })
  if (!row) return null
  try {
    const g = JSON.parse(row.value)
    return isWaGroupId(g?.id) ? g : null
  } catch {
    return null
  }
}

export async function setDailyGroup({ id, name }, userId) {
  if (!isWaGroupId(id)) throw new Error('INVALID_GROUP')
  const value = JSON.stringify({ id, name: String(name || id).slice(0, 120), setBy: userId, setAt: new Date().toISOString() })
  await prisma.appSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value }, update: { value } })
}

export async function clearDailyGroup() {
  await prisma.appSetting.deleteMany({ where: { key: SETTING_KEY } })
}

async function logGroupWa({ type, title, target, res }) {
  try {
    await prisma.waLog.create({
      data: { type, title, target, ok: !!res?.status, attempt: 1, response: JSON.stringify(res ?? null).slice(0, 2000) },
      select: { id: true },
    })
  } catch (e) {
    console.error('[waGroup] gagal mencatat WaLog', e?.message || e)
  }
}

/** Kirim satu pesan ke grup terpilih. Tidak melempar error: hasil dikembalikan. */
export async function sendToDailyGroup({ type, title, message }) {
  const group = await getDailyGroup()
  if (!group) return { skipped: 'belum ada grup dipilih' }
  const res = await sendWhatsappGroup({ groupId: group.id, message })
  await logGroupWa({ type, title, target: group.id, res })
  return { group: group.name, ok: !!res?.status, detail: res?.status ? undefined : (res?.reason || res?.detail || 'gagal') }
}
