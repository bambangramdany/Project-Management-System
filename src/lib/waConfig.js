import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { sendToDailyGroup, getDailyGroup } from '@/lib/waGroup'
import { isWorkDay, todayWIBStr } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'
import { EVENING_DEADLINE_HOUR_WIB } from '@/lib/checkinTime'
import { CUSTOM_SLOTS, MAX_CUSTOM, MAX_NAME, MAX_TEXT } from '@/lib/waSlots'
import { PERSONAL_MESSAGES, MAX_ADDED, resolvePersonal, slotOptions } from '@/lib/waPersonalDefs'

// Pengaturan pesan WA yang diubah dari halaman Notifikasi WA: pesan grup, pesan pribadi terjadwal, dan pengingat sendiri.
// Disimpan di AppSetting: { messages: { [key]: { enabled, [field]: teks } }, custom: [{ id, name, text, days, slot, enabled }],
//   personal: { [key]: { enabled, slot, text: { [field]: teks }, hide: [bagian], groups: { [group]: { off: [userId], add: [userId] } } } } }.
// Teks yang tidak diubah tidak disimpan, supaya tetap mengikuti bawaan di sini.

const SETTING_KEY = 'wa_group_config'

// `fields`: bagian yang boleh diubah. Daftar nama, angka, tanggal, dan link selalu otomatis.
export const EDITABLE_MESSAGES = {
  morning: { fields: { text: { label: 'Isi pesan', default: '', hint: 'Kosongkan untuk memakai kalimat bawaan yang bergilir tiap hari.' } } },
  evening: { fields: { text: { label: 'Isi pesan', default: '', hint: 'Kosongkan untuk memakai kalimat bawaan yang bergilir tiap hari.' } } },
  mangkir: {
    fields: {
      opening: { label: 'Kalimat pembuka', default: '' },
      closing: {
        label: 'Kalimat penutup',
        default: 'Jika ada data yang belum benar, misalnya kamu sedang event, shooting, sakit, atau izin, silakan hubungi Bima (HRD) hari ini supaya statusnya diperbaiki.\n\n' +
          `Selama status belum Event atau Shooting, batas laporan sore tetap ${EVENING_DEADLINE_HOUR_WIB}.00 WIB.`,
      },
    },
  },
  eveningSummary: {
    fields: {
      opening: { label: 'Kalimat pembuka', default: '' },
      closing: { label: 'Kalimat penutup', default: 'Rincian per orang dikirim ke WA pribadi atasan tim.' },
    },
  },
  kpi: {
    fields: {
      opening: { label: 'Kalimat pembuka', default: 'Waktunya mengisi Penilaian Diri dan KPI bulan {bulan}. Yang punya anggota tim, isi juga KPI timnya.', hint: '{bulan} otomatis diganti nama bulannya.' },
      closing: { label: 'Kalimat penutup', default: 'Yang terlambat atau tidak mengisi berstatus Rapor Merah. Kalau sudah lengkap, abaikan pesan ini.' },
    },
  },
}

async function readConfig() {
  const row = await prisma.appSetting.findUnique({ where: { key: SETTING_KEY } })
  let c = null
  try { c = row && JSON.parse(row.value) } catch (e) { console.error('[waConfig] isi pengaturan rusak, memakai bawaan', e?.message) }
  return { messages: c?.messages || {}, custom: Array.isArray(c?.custom) ? c.custom : [], personal: c?.personal || {} }
}

async function writeConfig(config) {
  const value = JSON.stringify(config)
  await prisma.appSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value }, update: { value } })
}

/** Gabungan pengaturan tersimpan dan bawaan: { enabled, ...teks per field }. */
export function resolveMessage(key, saved = {}) {
  const out = { enabled: saved.enabled !== false }
  for (const [f, d] of Object.entries(EDITABLE_MESSAGES[key].fields)) out[f] = saved[f] ?? d.default
  return out
}

/** Pengaturan semua pesan pribadi terjadwal: { [key]: resolvePersonal(...) }. */
export async function getPersonalConfigs() {
  const { personal } = await readConfig()
  return Object.fromEntries(Object.keys(PERSONAL_MESSAGES).map(key => [key, resolvePersonal(key, personal[key])]))
}

export async function getMessageConfig(key) {
  return resolveMessage(key, (await readConfig()).messages[key])
}

/** Untuk halaman: { messages: { key: { enabled, fields: [{ name, label, hint, value, default }] } }, custom }. */
export async function getWaConfigForUi() {
  const { messages, custom, personal } = await readConfig()
  return {
    custom,
    personal: Object.fromEntries(Object.keys(PERSONAL_MESSAGES).map(key => [key, resolvePersonal(key, personal[key])])),
    messages: Object.fromEntries(Object.entries(EDITABLE_MESSAGES).map(([key, m]) => {
      const r = resolveMessage(key, messages[key])
      return [key, { enabled: r.enabled, fields: Object.entries(m.fields).map(([name, f]) => ({ name, label: f.label, hint: f.hint || null, default: f.default, value: r[name] })) }]
    })),
  }
}

/** Kesalahan isian dari pengguna; pesannya aman ditampilkan. */
export class WaConfigError extends Error {}

const cleanText = (v, max, label) => {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim()
  if (s.length > max) throw new WaConfigError(`${label} maksimal ${max} karakter`)
  return s
}

/** Periksa isian satu pesan. Teks yang sama dengan bawaan tidak disimpan; kosong berarti bagian itu dihilangkan. */
export function parseMessageInput(key, input = {}) {
  if (!Object.hasOwn(EDITABLE_MESSAGES, String(key))) throw new WaConfigError('Pesan tidak dikenal')
  const out = { enabled: input.enabled !== false }
  for (const [f, d] of Object.entries(EDITABLE_MESSAGES[key].fields)) {
    const s = cleanText(input[f], MAX_TEXT, d.label)
    if (s !== d.default) out[f] = s
  }
  return out
}

const idList = v => [...new Set(Array.isArray(v) ? v : [])].filter(id => typeof id === 'string' && id && id.length <= 64).slice(0, 200)

/** Periksa isian satu pesan pribadi. Hanya yang berbeda dari bawaan yang disimpan. */
export function parsePersonalInput(key, input) {
  if (!Object.hasOwn(PERSONAL_MESSAGES, String(key))) throw new WaConfigError('Pesan tidak dikenal')
  const def = PERSONAL_MESSAGES[key]
  if (!slotOptions(key).includes(input?.slot)) throw new WaConfigError('Pilih jam kirim')
  const out = { enabled: input.enabled !== false, text: {}, groups: {} }
  if (input.slot !== def.slot) out.slot = input.slot
  for (const [f, d] of Object.entries(def.fields)) {
    const s = cleanText(input.text?.[f], MAX_TEXT, d.label)
    if (d.required && !s.includes(d.required)) throw new WaConfigError(`${d.label} harus memuat ${d.required}`)
    if (s !== d.default) out.text[f] = s
  }
  out.hide = Object.keys(def.sections || {}).filter(s => Array.isArray(input.hide) && input.hide.includes(s))
  for (const [g, d] of Object.entries(def.groups)) {
    const off = idList(input.groups?.[g]?.off)
    const add = d.add ? idList(input.groups?.[g]?.add) : []
    if (add.length > MAX_ADDED) throw new WaConfigError(`${d.label}: maksimal ${MAX_ADDED} penerima tambahan`)
    if (off.length || add.length) out.groups[g] = { off, add }
  }
  return out
}

export async function savePersonal(key, input) {
  const parsed = parsePersonalInput(key, input)
  const config = await readConfig()
  config.personal[key] = parsed
  await writeConfig(config)
}

export function parseCustomInput(input = {}) {
  const name = cleanText(input?.name, MAX_NAME, 'Judul').replace(/\s*\n\s*/g, ' ')
  const text = cleanText(input?.text, MAX_TEXT, 'Isi pesan')
  if (!name) throw new WaConfigError('Judul wajib diisi')
  if (!text) throw new WaConfigError('Isi pesan wajib diisi')
  const days = [...new Set(Array.isArray(input.days) ? input.days : [])].filter(d => [1, 2, 3, 4, 5].includes(d)).sort()
  if (!days.length) throw new WaConfigError('Pilih minimal satu hari')
  if (!CUSTOM_SLOTS.includes(input.slot)) throw new WaConfigError('Pilih jam kirim')
  return { name, text, days, slot: input.slot, enabled: input.enabled !== false }
}

export async function saveMessage(key, input) {
  const parsed = parseMessageInput(key, input)
  const config = await readConfig()
  config.messages[key] = parsed
  await writeConfig(config)
}

export async function saveCustom(input) {
  const parsed = parseCustomInput(input)
  const config = await readConfig()
  if (input.id) {
    const i = config.custom.findIndex(c => c.id === input.id)
    if (i < 0) throw new WaConfigError('Pengingat tidak ditemukan. Muat ulang halaman.')
    config.custom[i] = { id: input.id, ...parsed }
  } else {
    if (config.custom.length >= MAX_CUSTOM) throw new WaConfigError(`Maksimal ${MAX_CUSTOM} pengingat`)
    config.custom.push({ id: randomUUID(), ...parsed })
  }
  await writeConfig(config)
  return parsed
}

export async function deleteCustom(id) {
  const config = await readConfig()
  const found = config.custom.find(c => c.id === id)
  if (!found) throw new WaConfigError('Pengingat tidak ditemukan. Muat ulang halaman.')
  await writeConfig({ ...config, custom: config.custom.filter(c => c.id !== id) })
  return found
}

export const customMessage = c => `*${c.name}*\n\n${c.text}`

/** Pengingat yang jatuh pada tanggal WIB `ymd` dan jam `slot`. */
export const dueCustom = (custom, slot, ymd) =>
  custom.filter(c => c.enabled && c.slot === slot && c.days.includes(new Date(`${ymd}T00:00:00Z`).getUTCDay()))

async function sendCustom(slot) {
  await loadHrdCalendar()
  const date = todayWIBStr()
  if (!isWorkDay(date)) return { skipped: 'bukan hari kerja' }
  const due = dueCustom((await readConfig()).custom, slot, date)
  if (!due.length || !await getDailyGroup()) return { sent: 0 }
  let sent = 0
  for (const c of due) {
    // Sekali per hari walau cron terpanggil dua kali; bila gagal kirim, boleh dicoba lagi
    const key = `wa_custom_sent_${c.id}_${date}`
    try {
      await prisma.appSetting.create({ data: { key, value: new Date().toISOString() } })
    } catch (e) {
      if (e?.code === 'P2002') continue
      throw e
    }
    const r = await sendToDailyGroup({ type: 'WA_GROUP_CUSTOM', title: c.name, message: customMessage(c) })
      .catch(e => ({ ok: false, detail: String(e?.message || e) }))
    if (r.ok) sent++
    else await prisma.appSetting.deleteMany({ where: { key } })
  }
  return { sent, due: due.length }
}

/** Kirim pengingat sendiri untuk jam `slot`. Tidak melempar error, dan pesan utama cron tidak menunggu lebih dari 10 detik. */
export async function runCustomReminders(slot, req) {
  if (new URL(req.url).searchParams.get('dry') === '1') return null
  let timer
  try {
    return await Promise.race([sendCustom(slot), new Promise(r => { timer = setTimeout(() => r({ detail: 'masih berjalan' }), 10000) })])
  } catch (e) {
    console.error('[waConfig] pengingat sendiri gagal', slot, e)
    return { detail: String(e?.message || e) }
  } finally { clearTimeout(timer) }
}
