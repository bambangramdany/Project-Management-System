import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { checkBriefingGate, jaasConfig, signJaasJwt, roomNameFor, todayWIB, JAAS_DOMAIN } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

const REASON_MESSAGE = {
  NO_TASK: 'Siapkan rencana kerja hari ini: tulis apa yang akan kamu kerjakan hari ini di halaman Tugas, supaya bisa dibahas saat briefing.',
  NOT_CONFIGURED: 'Meeting belum bisa dipakai: kunci JaaS belum dipasang di Vercel.',
  IMPERSONATING: 'Tidak bisa masuk briefing di mode pengawasan.',
  HOLIDAY: 'Morning Briefing hanya ada di hari kerja. Hari ini libur.',
  NOT_OPEN: 'Ruang Morning Briefing dibuka pukul 07.30 WIB.',
  CLOSED: 'Ruang briefing sudah ditutup pukul 08.10 WIB. Bila berhalangan, kabari HRD.',
  ENDED: 'Morning Briefing hari ini sudah selesai. Ruang ditutup untuk semua pukul 08.30 WIB.',
  KEY_FORMAT: 'Private key JaaS di Vercel tidak terbaca. Salin ulang seluruh isi file dari baris BEGIN sampai END.',
}

// POST: cek syarat masuk lagi di server, lalu buat tiket masuk (JWT) ruang briefing hari ini.
export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const gate = await checkBriefingGate(session.user)
    if (!gate.allowed) {
      return NextResponse.json({ error: REASON_MESSAGE[gate.reason] || 'Belum bisa masuk briefing.', reason: gate.reason }, { status: 403 })
    }
    const cfg = jaasConfig()
    const jwt = signJaasJwt(cfg, { user: session.user, moderator: gate.direksi })
    return NextResponse.json({
      domain: JAAS_DOMAIN,
      appId: cfg.appId,
      roomName: `${cfg.appId}/${roomNameFor(todayWIB())}`,
      jwt,
    })
  } catch (e) {
    console.error('briefing token', e)
    return NextResponse.json({ error: 'Gagal membuat akses meeting. Cek kunci JaaS di Vercel.' }, { status: 500 })
  }
}
