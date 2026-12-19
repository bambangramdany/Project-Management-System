import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { ensureBriefingTable, touchAttendance, deviceLabel, todayWIB } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// POST { action: 'join' }            → buat baris kehadiran baru, balas { id }
// POST { action: 'ping', id }        → detak tiap menit selama di ruang
// POST { action: 'leave', id }       → catat jam keluar
// Body bisa dikirim lewat navigator.sendBeacon (text/plain), jadi dibaca sebagai teks.
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan' }, { status: 403 })

  let body = {}
  try { body = JSON.parse((await req.text()) || '{}') } catch { body = {} }
  const userId = session.user.id

  try {
    await ensureBriefingTable()
    if (body.action === 'join') {
      const row = await prisma.briefingAttendance.create({
        data: { userId, date: todayWIB(), device: deviceLabel(req.headers.get('user-agent') || '') },
        select: { id: true },
      })
      return NextResponse.json({ id: row.id })
    }
    if ((body.action === 'ping' || body.action === 'leave') && typeof body.id === 'string') {
      const row = await touchAttendance(body.id, userId, { leave: body.action === 'leave' })
      if (!row) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })
      return NextResponse.json({ ok: true })
    }
    return NextResponse.json({ error: 'Permintaan tidak dikenal' }, { status: 400 })
  } catch (e) {
    console.error('briefing attendance', e)
    return NextResponse.json({ error: 'Gagal mencatat kehadiran' }, { status: 500 })
  }
}
