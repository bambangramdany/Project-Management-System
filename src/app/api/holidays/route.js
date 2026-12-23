export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

/** Kalender libur dari HRD, untuk hitungan hari kerja di browser. */
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ holidays: await loadHrdCalendar() })
}
