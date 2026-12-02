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

  return NextResponse.json({
    since: since.toISOString(),
    fonnteTokenSet: !!process.env.FONNTE_TOKEN,
    totalActive: rows.length,
    problems: rows.filter(r => !r.phoneFormatOk || r.phoneDuplicate).map(r => r.name),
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
