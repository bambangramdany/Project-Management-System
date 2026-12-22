import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import * as XLSX from 'xlsx'
import { buildBriefingRekap, canSeeBriefingRekap, parseRange, EXCUSE_LABEL } from '@/lib/briefing'

export const dynamic = 'force-dynamic'

const DIV_LABEL = { EVENT: 'Event', CREATIVE: 'Creative', PH: 'PH', FINANCE_HRGA: 'Finance/HRGA', MARKETING: 'Marketing' }

// GET ?from&to → file Excel kehadiran briefing untuk HRD
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return new Response('Unauthorized', { status: 401 })
  if (!canSeeBriefingRekap(session.user)) return new Response('Forbidden', { status: 403 })

  const { from, to } = parseRange(new URL(req.url).searchParams)
  const rekap = await buildBriefingRekap(from, to)

  const rows = []
  for (const day of rekap.days) {
    for (const h of day.rows) {
      rows.push(h.present ? {
        Tanggal: day.date, Nama: h.name, Jabatan: h.jobTitle, Divisi: DIV_LABEL[h.divisi] || h.divisi,
        Status: 'Hadir', 'Jam masuk': h.joinTime, 'Jam keluar': h.leaveTime,
        'Total menit': h.minutes, 'Jumlah masuk': h.sessions, Perangkat: h.devices,
        'Event setelah briefing': h.excuse ? EXCUSE_LABEL[h.excuse.status] : '', Catatan: h.excuse?.note || '',
      } : {
        Tanggal: day.date, Nama: h.name, Jabatan: h.jobTitle, Divisi: DIV_LABEL[h.divisi] || h.divisi,
        Status: h.excuse ? (EXCUSE_LABEL[h.excuse.status] || h.excuse.status) : 'Mangkir',
        'Jam masuk': '', 'Jam keluar': '', 'Total menit': 0, 'Jumlah masuk': 0, Perangkat: '', 'Event setelah briefing': '',
        Catatan: h.excuse?.note || '',
      })
    }
  }
  if (rows.length === 0) rows.push({ Tanggal: '', Nama: 'Belum ada data briefing di rentang ini' })

  const ws = XLSX.utils.json_to_sheet(rows)
  ws['!cols'] = [{ wch: 11 }, { wch: 24 }, { wch: 20 }, { wch: 13 }, { wch: 11 }, { wch: 9 }, { wch: 10 }, { wch: 11 }, { wch: 12 }, { wch: 18 }, { wch: 20 }, { wch: 30 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Kehadiran Briefing')
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
  const name = from === to ? `briefing-${from}.xlsx` : `briefing-${from}_sd_${to}.xlsx`
  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  })
}
