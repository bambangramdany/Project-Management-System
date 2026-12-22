import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

// Who can create / manage quotations
function canManageQuotations(user) {
  return ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER'].includes(user.role)
}

function canViewQuotations(user) {
  return canManageQuotations(user) || ['FINANCE', 'FINANCE_STAFF'].includes(user.role)
}

// Generate next quotation number for a given division and year
// Format: WTM/EO/QUOT/2026/073
async function nextQuotationNumber(division, year) {
  const divCode = division === 'PH' ? 'PH' : 'EO'
  const counter = await prisma.quotationCounter.upsert({
    where: { division_year: { division: divCode, year } },
    update: { lastNum: { increment: 1 } },
    create: { division: divCode, year, lastNum: 1 },
  })
  const num = String(counter.lastNum).padStart(3, '0')
  return `WTM/${divCode}/QUOT/${year}/${num}`
}

// Generate sub-quotation number suffix (a, b, c, ...)
// Finds existing subs of the parent and picks the next letter
async function nextSubSuffix(parentId, parentNumber) {
  const existingSubs = await prisma.quotation.findMany({
    where: { parentQuotationId: parentId },
    select: { quotationNumber: true },
  })
  // Extract suffixes already used: "012a" → "a", "012b" → "b"
  const used = existingSubs.map(s => {
    const match = s.quotationNumber.match(/([a-z]+)$/)
    return match ? match[1] : ''
  }).filter(Boolean)

  // Find next available single letter
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(97 + i) // a, b, c ...
    if (!used.includes(letter)) return `${parentNumber}${letter}`
  }
  // Fallback: double letters aa, ab, ...
  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 26; j++) {
      const letters = String.fromCharCode(97 + i) + String.fromCharCode(97 + j)
      if (!used.includes(letters)) return `${parentNumber}${letters}`
    }
  }
  return `${parentNumber}z`
}

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewQuotations(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(req.url)
  const status    = searchParams.get('status')
  const division  = searchParams.get('division')
  const projectId = searchParams.get('projectId')

  const where = {}
  if (status    && status    !== 'all') where.status    = status
  if (projectId) where.projectId = projectId

  // PM & PRODUCER hanya lihat quotation divisi mereka sendiri
  const { role, divisi } = session.user
  const isPMLevel = ['PROJECT_MANAGER', 'PRODUCER'].includes(role)
  if (isPMLevel) {
    const userDiv = divisi === 'PH' ? 'PH' : 'EO'
    where.division = userDiv
  } else if (division && division !== 'all') {
    where.division = division
  }

  const quotations = await prisma.quotation.findMany({
    where,
    include: {
      createdBy:    { select: { id: true, name: true } },
      picQuotation: { select: { id: true, name: true } },
      approver1:    { select: { id: true, name: true } },
      approver2:    { select: { id: true, name: true } },
      project:        { select: { id: true, name: true } },
      parent:         { select: { id: true, quotationNumber: true, eventName: true } },
      subQuotations:  { select: { id: true, quotationNumber: true, eventName: true, status: true, location: true } },
      sections: {
        orderBy: { order: 'asc' },
        include: {
          items: { orderBy: { order: 'asc' } },
        },
      },
      _count: { select: { invoices: true, addCosts: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })

  return NextResponse.json({ quotations })
}
