export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * Diagnostik (baca saja, CRON_SECRET): project dengan nama sama (tanpa beda huruf
 * besar/kecil & spasi) atau nomor quotation sama — untuk menelusuri data ganda.
 * Tidak mengubah apa pun. Menampilkan jejak tiap record supaya bisa diputuskan
 * mana yang dipakai dan mana yang ganda.
 */
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()

export async function GET(req) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const division = new URL(req.url).searchParams.get('division') || undefined

  const projects = await prisma.project.findMany({
    where: division ? { division } : {},
    select: {
      id: true, code: true, name: true, division: true, status: true, createdAt: true, updatedAt: true,
      startDate: true, endDate: true, quotationNumber: true,
      client: { select: { name: true } }, pic: { select: { name: true } },
      _count: { select: { members: true, tasks: true, personalTasks: true, quotations: true, budgetItems: true, payments: true, meetingNotes: true, projectDates: true } },
    },
    orderBy: { createdAt: 'asc' },
  })

  const byName = {}
  const byQuotation = {}
  for (const p of projects) {
    ;(byName[`${p.division}|${norm(p.name)}`] ||= []).push(p)
    if (p.quotationNumber) (byQuotation[norm(p.quotationNumber)] ||= []).push(p)
  }
  const dupNames = Object.values(byName).filter(g => g.length > 1)
  const dupQuotations = Object.values(byQuotation).filter(g => g.length > 1)

  // Jejak di audit log (siapa/apa yang menyentuh record pertama kali)
  const ids = [...new Set([...dupNames, ...dupQuotations].flat().map(p => p.id))]
  const logs = ids.length ? await prisma.auditLog.findMany({
    where: { entity: 'Project', entityId: { in: ids } },
    orderBy: { createdAt: 'asc' },
    select: { entityId: true, action: true, summary: true, createdAt: true },
  }) : []
  const firstLog = {}
  for (const l of logs) if (!firstLog[l.entityId]) firstLog[l.entityId] = l

  const shape = p => ({ ...p, client: p.client?.name || null, pic: p.pic?.name || null, firstAudit: firstLog[p.id] || null })
  return NextResponse.json({
    totalProjects: projects.length,
    duplicateNameGroups: dupNames.map(g => g.map(shape)),
    duplicateQuotationGroups: dupQuotations.map(g => g.map(shape)),
  })
}
