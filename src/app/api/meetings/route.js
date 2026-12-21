import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { listMeetingsFor, createMeeting, canCreateMeeting } from '@/lib/meeting'

export const dynamic = 'force-dynamic'

// GET: meeting hari ini dan yang akan datang untuk user ini
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const meetings = await listMeetingsFor(session.user)
    return NextResponse.json({ meetings, canCreate: canCreateMeeting(session.user) })
  } catch (e) {
    console.error('meetings list', e)
    return NextResponse.json({ error: 'Gagal memuat meeting' }, { status: 500 })
  }
}

// POST { title, date, time, durationMin, userIds[], divisi[] }: buat meeting (Direksi, PM, Producer)
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canCreateMeeting(session.user)) return NextResponse.json({ error: 'Hanya Direksi, PM dan Producer yang bisa membuat meeting.' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  try {
    const res = await createMeeting(session.user, body)
    if (res.error) return NextResponse.json({ error: res.error }, { status: 400 })
    return NextResponse.json({ id: res.meeting.id })
  } catch (e) {
    console.error('meetings create', e)
    return NextResponse.json({ error: 'Gagal membuat meeting' }, { status: 500 })
  }
}
