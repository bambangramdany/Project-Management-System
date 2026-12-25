export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { canManageWaGroup } from '@/lib/rbac'
import { listWaGroups, fonnteDeviceInfo, isWaGroupId } from '@/lib/whatsapp'
import { getDailyGroup, setDailyGroup, clearDailyGroup, sendToDailyGroup, dailyGroupMessage } from '@/lib/waGroup'
import { groupSummaryNow } from '@/lib/eveningReport'
import { prisma } from '@/lib/prisma'
import { catalogWithLastSent } from '@/lib/waCatalog'
import { getWaConfigForUi, getPersonalConfigs, saveMessage, savePersonal, saveCustom, deleteCustom, parseMessageInput, parseCustomInput, resolveMessage, customMessage, WaConfigError } from '@/lib/waConfig'
import { loadPeople, defaultRecipients, previewPersonal } from '@/lib/waPersonal'
import { mangkirMessage } from '@/lib/briefingMangkir'
import { kpiGroupMessage, kpiReminderDate } from '@/lib/kpiReminder'
import { todayWIBStr } from '@/lib/holidays'
import { loadHrdCalendar } from '@/lib/hrdCalendar'
import { logAudit } from '@/lib/audit'

// Grup WA untuk pengingat harian 08.00 & 17.00, daftar Mangkir 13.00, dan ringkasan laporan malam semua divisi 21.00. Hanya akun David.
async function waAdmin() {
  const session = await getServerSession(authOptions)
  if (!session) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (session.user.impersonating) return { error: NextResponse.json({ error: 'Nonaktif di mode pengawasan' }, { status: 403 }) }
  if (!canManageWaGroup(session.user)) return { error: NextResponse.json({ error: 'Tidak punya akses' }, { status: 403 }) }
  return { session }
}

/** Waktu kirim terakhir yang berhasil per jenis pesan; null bila WaLog tidak bisa dibaca. */
async function lastSentByType() {
  try {
    const rows = await prisma.waLog.groupBy({ by: ['type'], where: { ok: true }, _max: { createdAt: true } })
    return rows.map(r => ({ type: r.type, at: r._max.createdAt }))
  } catch (e) {
    console.error('wa-group: WaLog', e?.message || e)
    return null
  }
}

/** Pengaturan untuk halaman, ditambah penerima bawaan pesan pribadi dan daftar karyawan. */
async function configForUi() {
  const [config, configs, people] = await Promise.all([getWaConfigForUi(), getPersonalConfigs(), loadPeople()])
  return {
    ...config,
    recipients: defaultRecipients(people, configs),
    people: people.map(({ id, name, divisi, hasPhone }) => ({ id, name, divisi, hasPhone })),
  }
}

// GET: grup yang sedang dipilih dan daftar semua pesan WA
export async function GET() {
  const { error } = await waAdmin()
  if (error) return error
  const [selected, logs, config] = await Promise.all([getDailyGroup(), lastSentByType(), configForUi()])
  return NextResponse.json({ selected, catalog: catalogWithLastSent(logs || []), logOk: !!logs, config })
}

/** Teks lengkap sebuah pesan grup dengan isian yang belum disimpan. */
async function previewMessage(key, input) {
  const config = resolveMessage(key, parseMessageInput(key, input))
  const today = todayWIBStr()
  if (key === 'morning' || key === 'evening') return dailyGroupMessage(key, today, config.text)
  if (key === 'mangkir') return mangkirMessage([{ name: '(nama yang Mangkir)', divisi: 'EVENT' }], config)
  if (key === 'eveningSummary') return (await groupSummaryNow({ config })).text
  await loadHrdCalendar()
  const period = today.slice(0, 7)
  return kpiGroupMessage(period, kpiReminderDate(period), config)
}

const audit = (session, summary) =>
  logAudit({ userId: session.user.id, action: 'SETTING_UPDATE', entity: 'AppSetting', entityId: 'wa_group_config', summary: `${session.user.name} ${summary}` })

// POST { action: 'list' | 'select' | 'clear' | 'test' | 'evening-preview' | 'evening-send'
//   | 'personal-preview' | 'personal-save' (key, input) | 'message-preview' | 'message-save' (key, input) | 'custom-preview' | 'custom-save' (input) | 'custom-delete' (id) }
export async function POST(req) {
  const { session, error } = await waAdmin()
  if (error) return error
  let body = {}
  try { body = await req.json() } catch { /* kosong */ }
  try {
    if (body.action === 'list') {
      const [list, device] = await Promise.all([listWaGroups(), fonnteDeviceInfo()])
      return NextResponse.json({ ...list, device })
    }
    if (body.action === 'select') {
      if (!isWaGroupId(body.id)) return NextResponse.json({ error: 'Grup tidak valid' }, { status: 400 })
      // Pastikan grup memang ada di daftar grup nomor Fonnte
      const list = await listWaGroups()
      const found = list.groups.find(g => g.id === body.id)
      if (!found) return NextResponse.json({ error: 'Grup tidak ada di daftar Fonnte. Muat ulang daftar grup.' }, { status: 400 })
      await setDailyGroup(found, session.user.id)
      return NextResponse.json({ selected: await getDailyGroup() })
    }
    if (body.action === 'clear') {
      await clearDailyGroup()
      return NextResponse.json({ selected: null })
    }
    if (body.action === 'test') {
      const r = await sendToDailyGroup({
        type: 'WA_GROUP_TEST',
        title: 'Tes grup WA',
        message: '*Tes dari Watermark PM*\n\nPengingat Morning Briefing jam 08.00 dan update progres jam 17.00, daftar status Mangkir jam 13.00, serta ringkasan Laporan Malam semua divisi jam 21.00 akan dikirim ke grup ini setiap hari kerja.',
      })
      return NextResponse.json(r)
    }
    // Laporan malam dengan data saat ini: hanya ke grup, WA pribadi atasan tidak dikirim ulang
    if (body.action === 'evening-preview') return NextResponse.json(await groupSummaryNow())
    if (body.action === 'evening-send') return NextResponse.json(await groupSummaryNow({ send: true }))
    if (body.action === 'message-preview') return NextResponse.json({ text: await previewMessage(body.key, body.input) })
    if (body.action === 'custom-preview') return NextResponse.json({ text: customMessage(parseCustomInput(body.input)) })
    if (body.action === 'message-save') {
      await saveMessage(body.key, body.input)
      await audit(session, `mengubah pesan grup WA "${body.key}"${body.input?.enabled === false ? ' (dimatikan)' : ''}`)
      return NextResponse.json({ config: await configForUi() })
    }
    if (body.action === 'personal-preview') return NextResponse.json(await previewPersonal(body.key, body.input, session.user.id))
    if (body.action === 'personal-save') {
      await savePersonal(body.key, body.input)
      await audit(session, `mengubah pesan WA pribadi "${body.key}" (jam ${body.input.slot}${body.input.enabled === false ? ', dimatikan' : ''})`)
      return NextResponse.json({ config: await configForUi() })
    }
    if (body.action === 'custom-save') {
      const saved = await saveCustom(body.input)
      await audit(session, `menyimpan pengingat grup WA "${saved.name}"`)
      return NextResponse.json({ config: await configForUi() })
    }
    if (body.action === 'custom-delete') {
      const removed = await deleteCustom(body.id)
      await audit(session, `menghapus pengingat grup WA "${removed.name}"`)
      return NextResponse.json({ config: await configForUi() })
    }
    return NextResponse.json({ error: 'Aksi tidak dikenal' }, { status: 400 })
  } catch (e) {
    if (e instanceof WaConfigError) return NextResponse.json({ error: e.message }, { status: 400 })
    console.error('wa-group', e)
    return NextResponse.json({ error: 'Gagal memproses' }, { status: 500 })
  }
}
