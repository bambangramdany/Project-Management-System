import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { getJaasUsage } from '@/lib/jaasUsage'
import { buildBriefingRekap, canSeeBriefingRekap, canEditBriefingExcuse, parseRange } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD → rekap kehadiran briefing (Direksi & HRD)
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canSeeBriefingRekap(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    const { from, to } = parseRange(new URL(req.url).searchParams)
    // Perkiraan kuota JaaS: gagal dimuat tidak menggagalkan rekap
    const jaas = await getJaasUsage().catch(e => { console.error('jaas usage', e); return null })
    return NextResponse.json({ ...(await buildBriefingRekap(from, to)), canEditExcuse: canEditBriefingExcuse(session.user), jaas })
  } catch (e) {
    console.error('briefing rekap', e)
    return NextResponse.json({ error: 'Gagal memuat rekap' }, { status: 500 })
  }
}
