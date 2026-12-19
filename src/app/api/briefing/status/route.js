import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { checkBriefingGate, countOnlineNow, todayWIB, canSeeBriefingRekap } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// GET: boleh masuk ruang briefing atau belum, plus jumlah orang yang sedang di ruang.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const date = todayWIB()
    const [gate, onlineNow] = await Promise.all([
      checkBriefingGate(session.user),
      countOnlineNow(date).catch(() => 0),
    ])
    return NextResponse.json({ ...gate, onlineNow, date, canSeeRekap: canSeeBriefingRekap(session.user) })
  } catch (e) {
    console.error('briefing status', e)
    return NextResponse.json({ error: 'Gagal memuat status briefing' }, { status: 500 })
  }
}
