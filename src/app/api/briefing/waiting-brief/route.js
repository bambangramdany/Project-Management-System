import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { markWaitingBrief } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// POST: karyawan yang tugasnya sudah habis menandai hari ini "Menunggu brief".
export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Nonaktif di mode pengawasan' }, { status: 403 })
  try {
    return NextResponse.json(await markWaitingBrief(session.user.id))
  } catch (e) {
    console.error('briefing waiting-brief', e)
    return NextResponse.json({ error: 'Gagal menyimpan' }, { status: 500 })
  }
}
