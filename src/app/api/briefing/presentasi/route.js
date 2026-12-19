import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { todayWIB, getPresentasi, savePresentasi, getBoardProjects, canPresent, BOARD_STAGES, BOARD_DIVISIONS, defaultBoardDivision } from '@/lib/briefing'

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

// POST { action: 'start' | 'stop' | 'set', division?, stage?, projectId? } → hanya Direksi, PM, Producer
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canPresent(session.user)) return NextResponse.json({ error: 'Hanya Direksi, PM, atau Producer yang bisa memimpin presentasi' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const date = todayWIB()
  try {
    const cur = await getPresentasi(date)
    let next = cur
    if (body.action === 'start') {
      const division = defaultBoardDivision(session.user)
      const stage = division === 'EVENT' && cur.stage === 'POST_PRODUCTION' ? 'HOLD' : cur.stage
      next = { ...cur, active: true, presenterId: session.user.id, presenterName: session.user.name || 'Pemimpin', division, stage, projectId: null, version: (cur.version || 0) + 1 }
    } else if (body.action === 'stop') {
      next = { ...cur, active: false, version: (cur.version || 0) + 1 }
    } else if (body.action === 'set') {
      const division = BOARD_DIVISIONS.includes(body.division) ? body.division : (cur.division || 'ALL')
      let stage = BOARD_STAGES.includes(body.stage) ? body.stage : cur.stage
      if (division === 'EVENT' && stage === 'POST_PRODUCTION') stage = 'HOLD' // alur EO tanpa Post Production
      const projectId = typeof body.projectId === 'string' ? body.projectId : null
      // Yang menggeser tampilan menjadi pemimpin presentasi
      next = { ...cur, active: true, presenterId: session.user.id, presenterName: session.user.name || 'Pemimpin', division, stage, projectId, version: (cur.version || 0) + 1 }
    } else {
      return NextResponse.json({ error: 'Permintaan tidak dikenal' }, { status: 400 })
    }
    await savePresentasi(date, next)
    return NextResponse.json({ state: next })
  } catch (e) {
    console.error('briefing presentasi POST', e)
    return NextResponse.json({ error: 'Gagal menyimpan presentasi' }, { status: 500 })
  }
}
