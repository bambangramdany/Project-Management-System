export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { activeUsers, loadOpenItems, groupByRole, EVENT_GROUPS, EXCLUDED_ROLES, buildEventMorningSplit } from '@/lib/teamDigest'
import { loadDayItems, buildEventEveningSplit } from '@/lib/eveningReport'
import { missingBySuperior, formatMissingSection, hhmmWIB } from '@/lib/checkinRecap'

/**
 * PRATINJAU (tidak mengirim apa pun): teks WA ringkasan pagi & laporan malam Direktur Event
 * yang dipecah per tim, disusun dari data asli saat ini. Dilindungi CRON_SECRET.
 *   GET /api/admin/digest-preview            → pagi + malam
 *   GET /api/admin/digest-preview?which=pagi | malam
 *   &format=text → teks siap baca (default JSON)
 */
export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const url = new URL(req.url)
  const which = url.searchParams.get('which') || 'semua'
  const todayWIB = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  const hhmm = hhmmWIB()

  const [directors, members] = await Promise.all([
    activeUsers({ role: 'DIRECTOR', divisi: 'EVENT' }),
    activeUsers({ divisi: 'EVENT', role: { notIn: EXCLUDED_ROLES } }),
  ])
  const director = directors[0] || null
  const groups = groupByRole(members, EVENT_GROUPS)
  const nameOf = Object.fromEntries(members.map(m => [m.id, m.name]))
  const ids = members.map(m => m.id)
  const out = { todayWIB, generatedAt: `${hhmm} WIB`, recipient: director?.name || null, pagi: null, malam: null }

  if (which !== 'malam') {
    const { map } = await missingBySuperior('morning', todayWIB)
    const missing = director ? map.get(director.id) : null
    out.pagi = buildEventMorningSplit({
      groups, items: await loadOpenItems(ids), todayWIB, nameOf,
      topSection: missing?.length ? formatMissingSection('morning', missing, hhmm) : null,
    })
  }
  if (which !== 'pagi') {
    const { map } = await missingBySuperior('evening', todayWIB)
    const missing = director ? map.get(director.id) : null
    out.malam = buildEventEveningSplit({
      groups, items: await loadDayItems(ids, todayWIB), todayWIB, nameOf,
      topSection: missing?.length ? formatMissingSection('evening', missing, hhmm) : null,
    })
  }

  if (url.searchParams.get('format') === 'text') {
    const render = m => `${m.waTitle}\n\n${m.message}\n\nKlik link aplikasi Watermark PM di bawah ini:\nhttps://team.watermark.co.id${m.link}`
    const block = (label, msgs) => msgs ? `==== ${label} (${msgs.length} pesan) ====\n\n${msgs.map(render).join('\n\n──────────\n\n')}` : ''
    const text = [`Pratinjau untuk ${out.recipient} · data ${todayWIB} ${out.generatedAt} · TIDAK dikirim`, block('PAGI', out.pagi), block('MALAM', out.malam)].filter(Boolean).join('\n\n')
    return new NextResponse(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
}
