export const dynamic = 'force-dynamic'
export const maxDuration = 60 // pengiriman WA ditunggu satu per satu
import { NextResponse } from 'next/server'
import { getPersonalConfigs } from '@/lib/waConfig'
import { runPersonal, movedTo, hasError } from '@/lib/waPersonal'
import { SLOT_GRID } from '@/lib/waPersonalDefs'

// Cron per jam WIB (mis. /api/cron/wa-slot/0830), Senin s/d Jumat: mengirim pesan WA pribadi yang
// jamnya dipindah ke jam ini di halaman Notifikasi WA. Jam diambil dari alamatnya, bukan jam server,
// karena jadwal Vercel bisa meleset. Daftarnya di vercel.json harus sama dengan SLOT_GRID.
export async function GET(req, { params }) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const slot = `${params.slot.slice(0, 2)}.${params.slot.slice(2)}`
  if (!SLOT_GRID.includes(slot)) return NextResponse.json({ error: 'Jam tidak dikenal' }, { status: 404 })
  const keys = movedTo(await getPersonalConfigs(), slot)
  if (!keys.length) return NextResponse.json({ slot, skipped: 'tidak ada pesan di jam ini' })
  const result = await runPersonal(keys, slot)
  return NextResponse.json(result, { status: hasError(result) ? 500 : 200 })
}
