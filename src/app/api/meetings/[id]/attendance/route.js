import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { deviceLabel } from '@/lib/briefing'
import { recordJaasDevice } from '@/lib/jaasUsage'
import { checkMeetingGate, touchMeetingAttendance } from '@/lib/meeting'

export const dynamic = 'force-dynamic'

// POST { action: 'join' } → { id }; { action: 'ping' | 'leave', id }
// Body bisa dikirim lewat navigator.sendBeacon (text/plain), jadi dibaca sebagai teks.
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan' }, { status: 403 })
  let body = {}
  try { body = JSON.parse((await req.text()) || '{}') } catch { body = {} }
  const userId = session.user.id
  try {
    if (body.action === 'join') {
      const gate = await checkMeetingGate(session.user, params.id)
      if (!gate.allowed) return NextResponse.json({ error: gate.reason }, { status: gate.status || 403 })
      const device = deviceLabel(req.headers.get('user-agent') || '')
      const row = await prisma.meetingAttendance.create({
        data: { meetingId: params.id, userId, device },
        select: { id: true },
      })
      await recordJaasDevice(userId, body.deviceId, device)
      return NextResponse.json({ id: row.id })
    }
    if ((body.action === 'ping' || body.action === 'leave') && typeof body.id === 'string') {
      const row = await touchMeetingAttendance(body.id, userId, { leave: body.action === 'leave' })
      if (!row) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })
      return NextResponse.json({ ok: true })
    }
    return NextResponse.json({ error: 'Permintaan tidak dikenal' }, { status: 400 })
  } catch (e) {
    console.error('meeting attendance', e)
    return NextResponse.json({ error: 'Gagal mencatat kehadiran' }, { status: 500 })
  }
}
