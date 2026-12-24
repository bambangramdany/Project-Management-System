/**
 * Angka project dari HRD (penawaran, HPP, biaya yang disetujui) untuk laporan keuangan PM.
 * Penawaran dan HPP sebelum PPN. Add cost digabung ke project induknya.
 */
import { prisma } from '@/lib/prisma'
import { ensureHrdProjectTables } from '@/lib/hrdProjects'

/** Mulai bulan ini biaya project & Opex hanya berasal dari HRD (input di PM sudah ditutup). */
export const HRD_FROM_MONTH = '2027-01'
export const PPN_RATE = 0.11

/** Gabungkan baris HRD (induk + add cost) per project PM. */
export function figuresFromRows(rows) {
  const map = new Map()
  const rootById = new Map()
  for (const r of rows) {
    if (!r.pmProjectId || r.parentId) continue
    rootById.set(r.id, r.pmProjectId)
    map.set(r.pmProjectId, { value: r.offerValue || 0, hpp: r.hppValue || 0, actual: r.approved || 0 })
  }
  for (const r of rows) {
    const f = map.get(rootById.get(r.parentId))
    if (!f) continue
    // Add cost yang ditolak tidak menambah nilai, tapi uang yang sudah keluar tetap dihitung
    if (r.dealStatus !== 'lost') {
      f.value += r.offerValue || 0
      f.hpp += r.hppValue || 0
    }
    f.actual += r.approved || 0
  }
  return map
}

const normNumber = s => (s || '').trim().toUpperCase()

/**
 * Data HRD untuk satu project PM. Project yang lahir di PM terhubung lewat id; sisanya lewat
 * nomor quotation (aturan yang sama dengan Daftar Quotation). null = tidak terhubung.
 */
export function linkFromRows(rows, project) {
  const roots = rows.filter(r => !r.parentId)
  const number = normNumber(project.quotationNumber)
  const root = roots.findLast(r => r.pmProjectId === project.id)
    || (number ? roots.find(r => !r.pmProjectId && normNumber(r.quotationNumber) === number) : null)
  if (!root) return null
  const figures = figuresFromRows([{ ...root, pmProjectId: project.id }, ...rows.filter(r => r.parentId === root.id)])
  return {
    id: root.id,
    quotationNumber: root.quotationNumber,
    offerValue: root.offerValue > 0 ? root.offerValue : null,
    // HPP termasuk add cost, sepadan dengan nilai project. Kosong kalau HPP utamanya belum diisi.
    hpp: root.hppValue > 0 ? figures.get(project.id).hpp : null,
  }
}

export async function getHrdLink(project) {
  await ensureHrdProjectTables()
  return linkFromRows(await prisma.hrdProject.findMany(), project)
}

/** @returns {Promise<Map<string, {value:number, hpp:number, actual:number}>>} per id project PM */
export async function getHrdFigures() {
  await ensureHrdProjectTables()
  return figuresFromRows(await prisma.hrdProject.findMany())
}

/** Nominal tagihan: nilai dari HRD belum termasuk PPN, project lain apa adanya. */
export function billableValue(project, figures) {
  const value = project.projectValue
  return value && figures.get(project.id)?.value ? Math.round(value * (1 + PPN_RATE)) : value
}
