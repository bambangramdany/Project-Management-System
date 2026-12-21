import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { getMeetingFor, cancelMeeting, addParticipants } from '@/lib/meeting'

export const dynamic = 'force-dynamic'

// GET: detail meeting + peserta + siapa yang sudah masuk
export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const meeting = await getMeetingFor(session.user, params.id)
    if (!meeting) return NextResponse.json({ error: 'Meeting tidak ditemukan atau kamu tidak diundang.' }, { status: 404 })
    return NextResponse.json({ meeting })
  } catch (e) {
    console.error('meeting detail', e)
    return NextResponse.json({ error: 'Gagal memuat meeting' }, { status: 500 })
  }
}

// DELETE: batalkan meeting (pembuat atau Owner)
export async function DELETE(_req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan' }, { status: 403 })
  try {
    const res = await cancelMeeting(session.user, params.id)
    if (res.error === 'NOT_FOUND') return NextResponse.json({ error: 'Meeting tidak ditemukan' }, { status: 404 })
    if (res.error) return NextResponse.json({ error: 'Hanya pembuat meeting yang bisa membatalkan.' }, { status: 403 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('meeting cancel', e)
    return NextResponse.json({ error: 'Gagal membatalkan meeting' }, { status: 500 })
  }
}

// PATCH { userIds[], divisi[] }: tambah peserta (pembuat atau Owner)
export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Mode pengawasan' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  try {
    const res = await addParticipants(session.user, params.id, body)
    if (res.error === 'NOT_FOUND') return NextResponse.json({ error: 'Meeting tidak ditemukan' }, { status: 404 })
    if (res.error === 'FORBIDDEN') return NextResponse.json({ error: 'Hanya pembuat meeting yang bisa menambah peserta.' }, { status: 403 })
    if (res.error) return NextResponse.json({ error: res.error }, { status: 400 })
    return NextResponse.json({ added: res.added })
  } catch (e) {
    console.error('meeting add participants', e)
    return NextResponse.json({ error: 'Gagal menambah peserta' }, { status: 500 })
  }
}
