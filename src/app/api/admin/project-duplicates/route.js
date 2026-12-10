export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { nameKey, looksDuplicate, nameSimilarity } from '@/lib/projectName'

/**
 * Diagnostik (baca saja, CRON_SECRET): project dengan nama sama (berdasarkan kata,
 * tanda baca & urutan kata diabaikan), nama mirip, atau nomor quotation sama.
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
    ;(byName[`${p.division}|${nameKey(p.name)}`] ||= []).push(p)
    if (p.quotationNumber) (byQuotation[norm(p.quotationNumber)] ||= []).push(p)
  }
  const dupNames = Object.values(byName).filter(g => g.length > 1)
  const dupQuotations = Object.values(byQuotation).filter(g => g.length > 1)

  // Nama mirip (bukan kata yang persis sama) dalam divisi yang sama
  const similarPairs = []
  for (let i = 0; i < projects.length; i++) for (let j = i + 1; j < projects.length; j++) {
    const a = projects[i], b = projects[j]
    if (a.division !== b.division || nameKey(a.name) === nameKey(b.name)) continue
    if (looksDuplicate(a.name, b.name)) similarPairs.push([a, b, Math.round(nameSimilarity(a.name, b.name) * 100)])
  }

  // Jejak di audit log (siapa/apa yang menyentuh record pertama kali)
  const ids = [...new Set([...dupNames, ...dupQuotations, ...similarPairs.map(([a, b]) => [a, b])].flat().map(p => p.id))]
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
    similarNamePairs: similarPairs.map(([a, b, pct]) => ({ similarity: pct, projects: [shape(a), shape(b)] })),
  })
}
