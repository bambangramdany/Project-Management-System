import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { getVapidKeys, saveSubscription, removeSubscription } from '@/lib/push'
import { deviceLabel } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

// GET: kunci publik VAPID untuk pushManager.subscribe di browser
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { publicKey } = await getVapidKeys()
    return NextResponse.json({ publicKey })
  } catch (e) {
    console.error('push GET', e)
    return NextResponse.json({ error: 'Gagal menyiapkan notifikasi', detail: String(e?.message || e).slice(0, 160) }, { status: 500 })
  }
}

// POST { subscription }: simpan langganan perangkat ini
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Mode pengawasan: jangan daftarkan HP pengawas sebagai perangkat staf yang diawasi
  if (session.user.impersonating) return NextResponse.json({ error: 'Nonaktif di mode pengawasan' }, { status: 403 })
  try {
    const { subscription, clientError } = await req.json()
    // Laporan gagal dari browser: dicatat di log Vercel supaya penyebabnya terlihat
    if (clientError) {
      console.error('[push] gagal di perangkat', session.user.id, JSON.stringify(clientError).slice(0, 600))
      return NextResponse.json({ ok: true })
    }
    await saveSubscription(session.user.id, subscription, deviceLabel(req.headers.get('user-agent') || ''))
    return NextResponse.json({ ok: true })
  } catch (e) {
    if (e?.message === 'INVALID_SUBSCRIPTION') return NextResponse.json({ error: 'Data langganan tidak valid' }, { status: 400 })
    console.error('push POST', e)
    return NextResponse.json({ error: 'Gagal menyimpan', detail: String(e?.message || e).slice(0, 160) }, { status: 500 })
  }
}

// DELETE { endpoint }: matikan notifikasi untuk perangkat ini
export async function DELETE(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.impersonating) return NextResponse.json({ error: 'Nonaktif di mode pengawasan' }, { status: 403 })
  try {
    const { endpoint } = await req.json()
    await removeSubscription(session.user.id, endpoint)
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('push DELETE', e)
    return NextResponse.json({ error: 'Gagal menghapus' }, { status: 500 })
  }
}
