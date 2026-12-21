import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { jaasConfig, signJaasJwt, JAAS_DOMAIN } from '@/lib/briefing'
import { checkMeetingGate, meetingRoomName } from '@/lib/meeting'

export const dynamic = 'force-dynamic'

// POST: cek undangan + jam, lalu buat tiket masuk (JWT) ruang meeting ini
export async function POST(_req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const cfg = jaasConfig()
    if (!cfg) return NextResponse.json({ error: 'Meeting belum bisa dipakai: kunci JaaS belum dipasang di Vercel.' }, { status: 403 })
    if (cfg.error) return NextResponse.json({ error: 'Private key JaaS di Vercel tidak terbaca.' }, { status: 403 })
    const gate = await checkMeetingGate(session.user, params.id)
    if (!gate.allowed) return NextResponse.json({ error: gate.reason }, { status: gate.status || 403 })
    const jwt = signJaasJwt(cfg, { user: session.user, moderator: gate.moderator })
    return NextResponse.json({
      domain: JAAS_DOMAIN,
      appId: cfg.appId,
      roomName: `${cfg.appId}/${meetingRoomName(params.id)}`,
      jwt,
      title: gate.meeting.title,
    })
  } catch (e) {
    console.error('meeting token', e)
    return NextResponse.json({ error: 'Gagal membuat akses meeting' }, { status: 500 })
  }
}
