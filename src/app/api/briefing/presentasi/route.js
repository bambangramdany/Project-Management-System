import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { todayWIB, getPresentasi, getBoardProjects, canPresent, applyPresentasiAction } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// GET → status presentasi hari ini. ?board=1 ikut mengirim isi papan project.
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const withBoard = new URL(req.url).searchParams.get('board') === '1'
    const date = todayWIB()
    const [state, projects] = await Promise.all([
      getPresentasi(date),
      withBoard ? getBoardProjects() : Promise.resolve(null),
    ])
    return NextResponse.json({ state, canPresent: canPresent(session.user), ...(projects ? { projects } : {}) })
  } catch (e) {
    console.error('briefing presentasi GET', e)
    return NextResponse.json({ error: 'Gagal memuat presentasi' }, { status: 500 })
  }
}

// POST { action: 'start' | 'stop' | 'set' | 'scroll', ... } → lihat applyPresentasiAction di lib/briefing.js
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  try {
    const res = await applyPresentasiAction(session.user, body, { date: todayWIB() })
    return NextResponse.json(res.json, { status: res.status })
  } catch (e) {
    console.error('briefing presentasi POST', e)
    return NextResponse.json({ error: 'Gagal menyimpan presentasi' }, { status: 500 })
  }
}
