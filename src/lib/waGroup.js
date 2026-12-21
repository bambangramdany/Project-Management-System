import { prisma } from '@/lib/prisma'
import { sendWhatsappGroup, isWaGroupId } from '@/lib/whatsapp'

// Grup WhatsApp yang menerima pengingat harian 08.00 & 17.00 (selain push ke HP)
// dan ringkasan laporan malam tim Event 21.00 (lihat eveningReport.js).
// Dipilih Direksi di Pengaturan › Grup WA; disimpan di AppSetting.

const SETTING_KEY = 'wa_group_daily'
const APP_URL = 'https://team.watermark.co.id'

export const DAILY_GROUP_TEXT = {
  morning: {
    title: 'Morning Briefing WTM mulai 08.00',
    body: 'Jangan lupa isi to-do list hari ini dulu, lalu masuk briefing. Ruang ditutup 08.10.',
    linkLabel: 'Masuk briefing',
    link: '/briefing',
  },
  evening: {
    title: 'Update progres hari ini',
    body: 'Sudah jam 5 sore. Update progres to-do list hari ini di halaman Tugas.',
    linkLabel: 'Buka Tugas',
    link: '/my-tasks',
  },
}

export function dailyGroupMessage(slot) {
  const t = DAILY_GROUP_TEXT[slot]
  return `*${t.title}*\n\n${t.body}\n\n${t.linkLabel}:\n${APP_URL}${t.link}`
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
