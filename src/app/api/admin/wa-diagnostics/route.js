export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendWhatsapp, normalizePhone, isValidIdMobile } from '@/lib/whatsapp'

/**
 * Diagnostik notifikasi WhatsApp. Dilindungi CRON_SECRET.
 *
 * GET  /api/admin/wa-diagnostics?since=2026-11-20
 *   → daftar user aktif: nomor tersimpan, nomor setelah normalisasi, format valid?,
 *     jumlah & waktu notifikasi terakhir yang DIBUAT di aplikasi sejak `since`.
 *     (Tidak mengirim WA apa pun.)
 *   &detail=anung,gunadarma → juga daftar notifikasi (jenis, judul, waktu) user tsb sejak `since`
 *   &log=1                 → juga log kirim WA (respons Fonnte per percobaan) sejak `since`
 *   &device=1              → juga status perangkat & kuota Fonnte (tidak mengirim pesan)
 *
 * POST /api/admin/wa-diagnostics   body: { "emails": ["anung@watermark.co.id"] }  atau { "all": true }
 *   → kirim pesan test langsung via Fonnte dan kembalikan respons mentah Fonnte per user,
 *     sehingga terlihat alasan gagal (device putus, kuota, nomor tidak valid, dsb).
 */
function authorized(req) {
  const secret = process.env.CRON_SECRET
  return !!secret && req.headers.get('authorization') === `Bearer ${secret}`
}

export async function GET(req) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const sinceParam = new URL(req.url).searchParams.get('since') || '2026-11-20'
  const since = new Date(`${sinceParam}T00:00:00+07:00`)
  if (isNaN(since)) return NextResponse.json({ error: 'since tidak valid (YYYY-MM-DD)' }, { status: 400 })

  const users = await prisma.user.findMany({
    where: { employeeStatus: 'ACTIVE' },
    select: { id: true, name: true, email: true, role: true, divisi: true, phone: true },
    orderBy: { name: 'asc' },
  })

  const grouped = await prisma.notification.groupBy({
    by: ['userId'],
    where: { createdAt: { gte: since } },
    _count: { _all: true },
    _max: { createdAt: true },
  })
  const byUser = Object.fromEntries(grouped.map(g => [g.userId, g]))

  const rows = users.map(u => {
    const normalized = normalizePhone(u.phone)
    const g = byUser[u.id]
    return {
      name: u.name,
      email: u.email,
      role: u.role,
      divisi: u.divisi,
      phoneStored: u.phone || null,
      phoneNormalized: normalized,
      phoneFormatOk: isValidIdMobile(normalized),
      notificationsSince: g?._count._all || 0,
      lastNotificationAt: g?._max.createdAt || null,
    }
  })

  // Nomor yang dipakai lebih dari satu user (salah input) juga dicurigai
  const counts = {}
  rows.forEach(r => { if (r.phoneNormalized) counts[r.phoneNormalized] = (counts[r.phoneNormalized] || 0) + 1 })
  rows.forEach(r => { r.phoneDuplicate = !!(r.phoneNormalized && counts[r.phoneNormalized] > 1) })

  const params = new URL(req.url).searchParams
  const nameOf = Object.fromEntries(users.map(u => [u.id, u.name]))
  const extra = {}

  const detail = (params.get('detail') || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
  if (detail.length) {
    const ids = users.filter(u => detail.some(d => u.name.toLowerCase() === d || u.name.toLowerCase().split(/\s+/).includes(d) || u.email.toLowerCase() === d)).map(u => u.id)
    const notifs = await prisma.notification.findMany({
      where: { userId: { in: ids }, createdAt: { gte: since } },
      select: { id: true, userId: true, type: true, title: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    })
    extra.notifications = notifs.map(n => ({ user: nameOf[n.userId], type: n.type, title: n.title, createdAt: n.createdAt, id: n.id }))
  }

  if (params.get('log')) {
    try {
      const logs = await prisma.waLog.findMany({ where: { createdAt: { gte: since } }, orderBy: { createdAt: 'asc' }, take: 500 })
      extra.waLog = logs.map(l => ({ ...l, user: nameOf[l.userId] || null }))
      extra.waLogFailed = logs.filter(l => !l.ok).length
    } catch (e) {
      extra.waLog = `belum tersedia: ${e?.message?.slice(0, 120) || e}`
    }
  }

  if (params.get('device') && process.env.FONNTE_TOKEN) {
    try {
      const r = await fetch('https://api.fonnte.com/device', { method: 'POST', headers: { Authorization: process.env.FONNTE_TOKEN } })
      extra.fonnteDevice = await r.json()
    } catch (e) {
      extra.fonnteDevice = `gagal: ${e?.message || e}`
    }
  }

  return NextResponse.json({
    since: since.toISOString(),
    fonnteTokenSet: !!process.env.FONNTE_TOKEN,
    totalActive: rows.length,
    problems: rows.filter(r => !r.phoneFormatOk || r.phoneDuplicate).map(r => r.name),
    ...extra,
    users: rows,
  })
}

export async function POST(req) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const where = body.all
    ? { employeeStatus: 'ACTIVE' }
    : Array.isArray(body.emails) && body.emails.length
      ? { email: { in: body.emails } }
      : null
  if (!where) return NextResponse.json({ error: 'Isi "emails": [...] atau "all": true' }, { status: 400 })

  const users = await prisma.user.findMany({
    where,
    select: { name: true, email: true, phone: true },
    orderBy: { name: 'asc' },
  })

  const results = []
  for (const u of users) {
    const fonnte = await sendWhatsapp({
      phone: u.phone,
      message: `Test notifikasi Watermark PM untuk ${u.name}. Jika pesan ini diterima, notifikasi WhatsApp ke nomor ini berfungsi. Tidak perlu dibalas.`,
    })
    results.push({ name: u.name, email: u.email, phoneNormalized: normalizePhone(u.phone), fonnte })
  }

  return NextResponse.json({
    sent: results.length,
    failed: results.filter(r => !r.fonnte?.status).map(r => r.name),
    results,
  })
}
