import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { involvementWhere, seesAllProjects } from '@/lib/projectAccess'
import { monthGrid, canEditProspects } from '@/lib/eventCalendar'
import { isProspectStale } from '@/lib/eventProspects'

export const dynamic = 'force-dynamic'

// Project jalan/menang + proyeksi pitching (ditandai). Hold/batal/gagal tidak tampil.
const WON = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']
const PITCH = ['PITCHING', 'WAITING_PITCH_RESULT']
const ACTIVE_UNDATED = ['PREPARATION', 'EVENT_DAY', 'PITCHING', 'WAITING_PITCH_RESULT']

// Tanggal disimpan UTC; tampilkan sebagai tanggal WIB
const ymdWIB = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
const asDate = ymd => new Date(ymd + 'T00:00:00Z')
const todayYmd = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)

/**
 * GET /api/calendar?month=YYYY-MM — acara di grid bulan tsb (semua karyawan).
 * GET /api/calendar?year=YYYY — semua acara setahun (tampilan 12 bulan).
 * Hanya data jadwal (tanpa nilai/keuangan). canOpen = boleh membuka halaman project.
 */
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const params = new URL(req.url).searchParams
  const yearOnly = /^\d{4}$/.test(params.get('year') || '') ? +params.get('year') : null
  const m = /^(\d{4})-(\d{2})$/.exec(params.get('month') || '')
  const now = new Date(Date.now() + 7 * 3600000)
  const year = yearOnly ?? (m ? +m[1] : now.getUTCFullYear())
  const month = m ? +m[2] - 1 : now.getUTCMonth()
  if (year < 2000 || year > 2100 || month < 0 || month > 11) return NextResponse.json({ error: 'Bulan tidak valid' }, { status: 400 })

  const grid = yearOnly ? { from: `${year}-01-01`, to: `${year}-12-31` } : monthGrid(year, month)
  // Rentang query dilebarkan 1 hari (konversi WIB) — disaring lagi per tanggal di bawah
  const from = asDate(grid.from), to = asDate(grid.to)
  from.setUTCDate(from.getUTCDate() - 1); to.setUTCDate(to.getUTCDate() + 2)

  const projects = await prisma.project.findMany({
    where: {
      status: { in: [...WON, ...PITCH] },
      OR: [
        { projectDates: { some: { startDate: { lte: to }, OR: [{ endDate: { gte: from } }, { endDate: null, startDate: { gte: from } }] } } },
        { projectDates: { none: {} }, startDate: { lte: to }, OR: [{ endDate: { gte: from } }, { endDate: null, startDate: { gte: from } }] },
      ],
    },
    select: {
      id: true, code: true, name: true, division: true, status: true, startDate: true, endDate: true,
      client: { select: { name: true } },
      projectDates: { select: { id: true, label: true, location: true, startDate: true, endDate: true }, orderBy: { startDate: 'asc' } },
    },
  })
  const ids = projects.map(p => p.id)
  const [akbRows, involved, undated] = await Promise.all([
    ids.length ? prisma.quotation.findMany({
      where: { projectId: { in: ids }, company: 'AKB', status: { notIn: ['LOST', 'CANCELLED'] } },
      select: { projectId: true }, distinct: ['projectId'],
    }) : [],
    ids.length && !seesAllProjects(session.user)
      ? prisma.project.findMany({ where: { id: { in: ids }, ...involvementWhere(session.user.id) }, select: { id: true } })
      : null,
    prisma.project.groupBy({ by: ['division'], where: { status: { in: ACTIVE_UNDATED }, startDate: null, projectDates: { none: {} } }, _count: { _all: true } }),
  ])
  const undatedByDivision = Object.fromEntries(undated.map(r => [r.division, r._count._all]))
  const undatedCount = undated.reduce((s, r) => s + r._count._all, 0)
  const akb = new Set(akbRows.map(r => r.projectId))
  const canOpenSet = involved ? new Set(involved.map(r => r.id)) : null

  const events = []
  for (const p of projects) {
    const base = {
      projectId: p.id, code: p.code, projectName: p.name, clientName: p.client?.name || null,
      division: p.division, isPitching: PITCH.includes(p.status), isAkb: akb.has(p.id),
      canOpen: canOpenSet ? canOpenSet.has(p.id) : true,
    }
    const spans = p.projectDates.length
      ? p.projectDates.map(d => ({ id: d.id, start: ymdWIB(d.startDate), end: ymdWIB(d.endDate || d.startDate), location: d.location || d.label || null }))
      : [{ id: p.id, start: ymdWIB(p.startDate), end: ymdWIB(p.endDate || p.startDate), location: null }]
    for (const s of spans) {
      if (!s.start) continue
      const end = s.end < s.start ? s.start : s.end
      if (end < grid.from || s.start > grid.to) continue
      events.push({ ...base, id: `${p.id}:${s.id}`, start: s.start, end, location: s.location })
    }
  }

  // Potensi event (belum jadi project)
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`
  const editor = canEditProspects(session.user)
  const prospectRows = await prisma.eventProspect.findMany({
    where: {
      status: 'OPEN',
      OR: [
        yearOnly ? { monthKey: { startsWith: `${year}-` } } : { monthKey },
        { startDate: { lte: to }, endDate: { gte: from } },
        ...(editor ? [{ monthKey: { lt: todayYmd().slice(0, 7) } }, { endDate: { lt: asDate(todayYmd()) } }] : []),
      ],
    },
    orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
  })
  const cIds = [...new Set(prospectRows.map(p => p.clientId))]
  const cNames = new Map((cIds.length ? await prisma.client.findMany({ where: { id: { in: cIds } }, select: { id: true, name: true } }) : []).map(c => [c.id, c.name]))
  const today = todayYmd()
  const toProspect = p => ({
    id: `pr:${p.id}`, prospectId: p.id, projectId: null, code: null, projectName: p.name,
    clientId: p.clientId, clientName: cNames.get(p.clientId) || null, division: p.division,
    company: p.company, isAkb: p.company === 'AKB', isProspect: true, isPitching: false, canOpen: false,
    location: null, notes: p.notes, monthKey: p.monthKey, stale: isProspectStale(p, today),
    start: p.startDate ? p.startDate.toISOString().slice(0, 10) : null,
    end: p.endDate ? p.endDate.toISOString().slice(0, 10) : null,
  })
  const prospectMonth = []
  const stale = []
  for (const p of prospectRows) {
    const ev = toProspect(p)
    if (ev.stale && editor) stale.push(ev)
    if (p.monthKey) { if (yearOnly ? p.monthKey.startsWith(`${year}-`) : p.monthKey === monthKey) prospectMonth.push(ev) }
    else if (ev.start && ev.end >= grid.from && ev.start <= grid.to) events.push(ev)
  }

  events.sort((a, b) => a.start.localeCompare(b.start))
  return NextResponse.json({ year, month, events, prospectMonth, staleProspects: stale, canEditProspects: editor, undatedCount, undatedByDivision })
}
