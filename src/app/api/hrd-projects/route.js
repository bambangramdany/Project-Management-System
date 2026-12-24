export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canViewBudget, isFinanceDirector } from '@/lib/rbac'
import { ensureHrdProjectTables, SYNCED_AT_KEY } from '@/lib/hrdProjects'
import { mainDatesFrom } from '@/lib/projectDates'

const ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF']
const norm = s => (s || '').trim().toUpperCase()

// PIC dan tanggal event diambil dari project PM; HRD tidak mengirim keduanya.
// Multi-jadwal: dari tanggal paling awal sampai paling akhir.
function pmSummary(p) {
  const dates = mainDatesFrom(p.projectDates?.filter(d => d.startDate))
  const start = dates?.startDate || p.startDate || p.endDate
  const end = dates?.endDate || p.endDate || p.startDate
  return { id: p.id, name: p.name, picName: p.pic?.name || null, start, end, schedules: p.projectDates?.length || 0 }
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { user } = session
  if (!ROLES.includes(user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    await ensureHrdProjectTables()
    const [rows, opex, synced, pmProjects] = await Promise.all([
      prisma.hrdProject.findMany(),
      prisma.hrdOpex.findMany({ orderBy: { month: 'asc' } }),
      prisma.appSetting.findUnique({ where: { key: SYNCED_AT_KEY } }),
      prisma.project.findMany({
        where: { quotationNumber: { not: null } },
        select: {
          id: true, name: true, picId: true, quotationNumber: true, startDate: true, endDate: true,
          pic: { select: { name: true } },
          projectDates: { select: { startDate: true, endDate: true } },
        },
      }),
    ])

    const linked = new Map()
    for (const p of pmProjects) {
      const key = norm(p.quotationNumber)
      if (key) linked.set(key, [...(linked.get(key) || []), p])
    }
    const byId = new Map(rows.map(r => [r.id, r]))

    const items = rows.map(r => {
      // Project yang lahir di PM dihubungkan lewat id; sisanya lewat nomor quotation
      const own = pmProjects.find(p => p.id === r.pmProjectId)
      const matches = own ? [own] : linked.get(norm(r.quotationNumber)) || []
      // Angka hanya untuk yang boleh melihat budget (aturan yang sama dengan halaman Finance)
      const division = r.quotationNumber.split('/')[1] // 'EVENT' | 'PH'
      const showMoney = canViewBudget(user, { division, picId: null }) ||
        matches.some(p => canViewBudget(user, { division, picId: p.picId }))
      return {
        id: r.id,
        quotationNumber: r.quotationNumber,
        clientName: r.clientName,
        projectName: r.projectName,
        isActive: r.isActive,
        addCostOf: r.parentId ? byId.get(r.parentId)?.quotationNumber || null : null,
        pmProject: matches[0] ? pmSummary(matches[0]) : null,
        pmMatchCount: matches.length,
        money: showMoney ? {
          dealStatus: r.dealStatus, locked: r.locked,
          offerValue: r.offerValue, hppValue: r.hppValue,
          used: r.used, paid: r.paid,
        } : null,
      }
    }).sort((a, b) => b.quotationNumber.localeCompare(a.quotationNumber, 'en', { numeric: true }))

    const seesCompany = user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF' || isFinanceDirector(user)
    return NextResponse.json({ items, opex: seesCompany ? opex : null, syncedAt: synced?.value || null })
  } catch (e) {
    console.error('GET /api/hrd-projects error:', e)
    return NextResponse.json({ error: 'Gagal memuat data dari HRD' }, { status: 500 })
  }
}
