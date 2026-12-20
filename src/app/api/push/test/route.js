import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { sendPushToUsers } from '@/lib/push'

export const dynamic = 'force-dynamic'

// POST: kirim notifikasi uji ke semua perangkat milik user yang login
export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Nonaktif di mode pengawasan' }, { status: 403 })
  try {
    const r = await sendPushToUsers([session.user.id], {
      title: 'Notifikasi Watermark PM aktif',
      body: 'Pengingat jam 08.00 dan 17.00 akan muncul seperti ini.',
      url: '/dashboard',
      tag: 'push-test',
    }, { ttl: 300 })
    return NextResponse.json(r)
  } catch (e) {
    console.error('push test', e)
    return NextResponse.json({ error: 'Gagal mengirim' }, { status: 500 })
  }
}
