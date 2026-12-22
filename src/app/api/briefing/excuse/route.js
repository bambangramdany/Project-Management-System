import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { canEditBriefingExcuse, setBriefingExcuse, EXCUSE_STATUSES } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// POST { userId, date: 'YYYY-MM-DD', status: EVENT|SHOOTING|SAKIT|IZIN|LAINNYA|null, note? }
// Hanya HRD dan Owner. Yang tidak hadir: semua status, null = kembali ke Mangkir.
// Yang hadir: hanya EVENT/SHOOTING (berangkat event/syuting setelah briefing), null = hapus tanda.
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditBriefingExcuse(session.user)) {
    return NextResponse.json({ error: 'Hanya HRD yang bisa mengubah keterangan' }, { status: 403 })
  }
  const body = await req.json().catch(() => ({}))
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : ''
  const status = body.status == null || body.status === '' ? null : body.status
  if (!userId || !date) return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 })
  if (status && !EXCUSE_STATUSES.includes(status)) return NextResponse.json({ error: 'Keterangan tidak dikenal' }, { status: 400 })
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : ''
  try {
    const result = await setBriefingExcuse({ userId, date, status, note, setById: session.user.id })
    if (result.error === 'ATTENDED') {
      return NextResponse.json({ error: 'Karyawan ini tercatat hadir, hanya bisa ditandai Event atau Shooting' }, { status: 409 })
    }
    return NextResponse.json(result)
  } catch (e) {
    console.error('briefing excuse', e)
    return NextResponse.json({ error: 'Gagal menyimpan keterangan' }, { status: 500 })
  }
}
