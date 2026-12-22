export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { activeUsers, loadOpenItems, EXCLUDED_ROLES, buildEventMessages } from '@/lib/teamDigest'
import { buildEveningMessages, buildGroupEveningSummary, loadEveningTeams } from '@/lib/eveningReport'
import { missingBySuperior, createRecapMerger, hhmmWIB } from '@/lib/checkinRecap'

/**
 * PRATINJAU (tidak mengirim apa pun): teks WA ringkasan pagi & laporan malam tim Event
 * persis seperti yang akan dikirim, disusun dari data asli saat ini. Dilindungi CRON_SECRET.
 *   GET /api/admin/digest-preview                 → untuk Direktur Event (David), pagi + malam
 *   GET /api/admin/digest-preview?untuk=Wulan     → penerima lain (nama depan, mis. Irham, Putra)
 *   &which=pagi | malam · &format=text → teks siap baca (default JSON)
 * Catatan: bagian "belum check-in / laporan" dihitung per jam pratinjau dibuat.
 */
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const url = new URL(req.url)
  const which = url.searchParams.get('which') || 'semua'
  const untuk = (url.searchParams.get('untuk') || '').trim().toLowerCase()
  const todayWIB = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  const hhmm = hhmmWIB()

  const [directors, pms, members] = await Promise.all([
    activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
    activeUsers({ role: 'PROJECT_MANAGER', divisi: 'EVENT' }),
    activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
  ])
  const everyone = [...directors, ...pms, ...members]
  const recipient = untuk
    ? everyone.find(u => u.name.toLowerCase() === untuk) || everyone.find(u => u.name.toLowerCase().split(/\s+/).includes(untuk))
    : directors[0]
  if (!recipient) return NextResponse.json({ error: `Penerima "${untuk}" tidak ditemukan di tim Event` }, { status: 404 })
  const out = { todayWIB, generatedAt: `${hhmm} WIB`, recipient: recipient.name, pagi: null, malam: null, grup: null }
  const mine = (msgs, merger) => msgs.filter(m => m.userId === recipient.id).map(({ kind, ...m }) => merger.decorate(m))

  if (which !== 'malam') {
    const items = await loadOpenItems(members.map(m => m.id))
    const { map } = await missingBySuperior('morning', todayWIB)
    out.pagi = mine(buildEventMessages({ directors, pms, members, items, todayWIB }), createRecapMerger('morning', map, hhmm))
  }
  if (which !== 'pagi') {
    const { map, people, away } = await missingBySuperior('evening', todayWIB)
    const teams = await loadEveningTeams(todayWIB)
    out.grup = [buildGroupEveningSummary({ teams, missing: people, away, hhmm })]
    out.malam = mine(await buildEveningMessages(todayWIB, teams), createRecapMerger('evening', map, hhmm))
  }

  if (url.searchParams.get('format') === 'text') {
    const render = m => `${m.waTitle}\n\n${m.message}\n\nKlik link aplikasi Watermark PM di bawah ini:\nhttps://team.watermark.co.id${m.link}`
    const block = (label, msgs) => msgs ? `==== ${label} (${msgs.length} pesan) ====\n\n${msgs.length ? msgs.map(render).join('\n\n──────────\n\n') : '(tidak ada pesan)'}` : ''
    const text = [`Pratinjau untuk ${out.recipient} · data ${todayWIB} ${out.generatedAt} · TIDAK dikirim`, block('PAGI', out.pagi), block('MALAM', out.malam), block('GRUP WA 21.00', out.grup)].filter(Boolean).join('\n\n')
    return new NextResponse(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
}
