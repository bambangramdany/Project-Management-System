import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { todayWIB, getPresentasi, getBoardProjects, canPresent, applyPresentasiAction } from '@/lib/briefing'
import { getMeetingFor } from '@/lib/meeting'

export const dynamic = 'force-dynamic'

// Mode Presentasi di Meeting lain: hanya untuk meeting yang dibuat dengan opsi presentasi,
// dan hanya untuk yang diundang (atau Owner). Aturan pemimpin sama dengan Morning Briefing.
async function meetingWithPresentasi(user, id) {
  const m = await getMeetingFor(user, id)
  if (!m) return { error: NextResponse.json({ error: 'Meeting tidak ditemukan' }, { status: 404 }) }
  if (!m.presentasi) return { error: NextResponse.json({ error: 'Mode Presentasi tidak aktif di meeting ini' }, { status: 403 }) }
  return { meeting: m }
}

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { error } = await meetingWithPresentasi(session.user, params.id)
    if (error) return error
    const withBoard = new URL(req.url).searchParams.get('board') === '1'
    const [state, projects] = await Promise.all([
      getPresentasi(todayWIB(), { meetingId: params.id }),
      withBoard ? getBoardProjects() : Promise.resolve(null),
    ])
    return NextResponse.json({ state, canPresent: canPresent(session.user), ...(projects ? { projects } : {}) })
  } catch (e) {
    console.error('meeting presentasi GET', e)
    return NextResponse.json({ error: 'Gagal memuat presentasi' }, { status: 500 })
  }
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  try {
    const { error } = await meetingWithPresentasi(session.user, params.id)
    if (error) return error
    const res = await applyPresentasiAction(session.user, body, { date: todayWIB(), meetingId: params.id })
    return NextResponse.json(res.json, { status: res.status })
  } catch (e) {
    console.error('meeting presentasi POST', e)
    return NextResponse.json({ error: 'Gagal menyimpan presentasi' }, { status: 500 })
  }
}
