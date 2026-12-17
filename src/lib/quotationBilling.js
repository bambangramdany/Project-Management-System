/**
 * Status penagihan quotation — dipakai saat satu project punya lebih dari satu quotation
 * (quotation utama + Add Cost).
 *
 * Quotation dianggap SUDAH DITAGIH bila salah satu:
 *   - punya invoice sendiri berstatus ISSUED/PAID,
 *   - digabung ke invoice quotation lain (billedInvoiceId) yang berstatus ISSUED/PAID,
 *   - tercakup invoice luar aplikasi (billedReceivableId) yang piutangnya masih ada.
 *
 * Quotation dianggap SUDAH DIPAKAI (tidak boleh dibuatkan invoice lain / digabung lagi) bila
 * punya invoice sendiri yang belum dibatalkan, sudah digabung ke invoice yang belum dibatalkan
 * (termasuk DRAFT), atau tercakup piutang luar aplikasi.
 */
import { prisma } from '@/lib/prisma'

// Quotation Add Cost yang dicatat sejak tanggal ini ikut dilacak walau project-nya sudah
// punya invoice (agar Add Cost lama yang sudah ditagih di luar tidak muncul lagi).
export const ADDCOST_GO_LIVE = '2026-12-17'

const LIVE = ['DRAFT', 'ISSUED', 'PAID']
const DONE = ['ISSUED', 'PAID']

/** Total quotation (sama dengan rumus invoice): subtotal + agency fee + PPN. */
export function quotationTotals(q) {
  const items = (q.sections || []).flatMap(s => s.items || [])
  let subtotal = 0, agencyBase = 0
  for (const it of items) {
    subtotal += it.subtotal || 0
    if (it.includeAgencyFee) agencyBase += it.subtotal || 0
  }
  const agencyFeeAmount = agencyBase * ((q.agencyFeePercent || 0) / 100)
  const ppnAmount = q.includesPpn ? (subtotal + agencyFeeAmount) * ((q.ppnPercent || 11) / 100) : 0
  return { subtotal, agencyFeeAmount, ppnAmount, total: subtotal + agencyFeeAmount + ppnAmount }
}

export const QUOTATION_BILLING_SELECT = {
  id: true, projectId: true, quotationNumber: true, clientName: true, eventName: true, isAddCost: true,
  status: true, company: true, agencyFeePercent: true, includesPpn: true, ppnPercent: true, createdAt: true,
  billedInvoiceId: true, billedReceivableId: true,
  invoices: { select: { id: true, status: true } },
  sections: { select: { items: { select: { subtotal: true, includeAgencyFee: true } } } },
}

/**
 * Lengkapi daftar quotation (dimuat dengan QUOTATION_BILLING_SELECT) dengan:
 *   total, billed (sudah ditagih), claimed (sudah dipakai invoice/piutang lain), billedVia.
 */
export async function withBillingState(quotations) {
  const invIds = [...new Set(quotations.map(q => q.billedInvoiceId).filter(Boolean))]
  const recIds = [...new Set(quotations.map(q => q.billedReceivableId).filter(Boolean))]
  const [invs, recs] = await Promise.all([
    invIds.length ? prisma.invoice.findMany({ where: { id: { in: invIds } }, select: { id: true, status: true, invoiceNumber: true } }) : [],
    recIds.length ? prisma.receivable.findMany({ where: { id: { in: recIds } }, select: { id: true, invoiceNumber: true } }) : [],
  ])
  const invById = Object.fromEntries(invs.map(i => [i.id, i]))
  const recById = Object.fromEntries(recs.map(r => [r.id, r]))
  return quotations.map(q => {
    const own = q.invoices || []
    const viaInv = q.billedInvoiceId ? invById[q.billedInvoiceId] : null
    const viaRec = q.billedReceivableId ? recById[q.billedReceivableId] : null
    const billed = own.some(i => DONE.includes(i.status)) || (viaInv && DONE.includes(viaInv.status)) || !!viaRec
    const claimed = own.some(i => LIVE.includes(i.status)) || (viaInv && LIVE.includes(viaInv.status)) || !!viaRec
    const billedVia = viaInv && LIVE.includes(viaInv.status)
      ? { kind: 'invoice', invoiceNumber: viaInv.invoiceNumber, status: viaInv.status }
      : viaRec ? { kind: 'external', invoiceNumber: viaRec.invoiceNumber || null } : null
    return { ...q, total: quotationTotals(q).total, billed, claimed, billedVia }
  })
}

/** Pesan penolakan bila quotation sudah dipakai invoice gabungan / piutang luar aplikasi. */
export async function claimedElsewhereError(q) {
  const [st] = await withBillingState([{ ...q, invoices: [] }])
  if (!st.billedVia) return null
  return st.billedVia.kind === 'invoice'
    ? `Quotation ${q.quotationNumber} sudah digabung ke invoice ${st.billedVia.invoiceNumber} — tidak bisa dibuatkan invoice sendiri`
    : `Quotation ${q.quotationNumber} sudah tercatat ditagih di luar aplikasi${st.billedVia.invoiceNumber ? ` (${st.billedVia.invoiceNumber})` : ''}`
}

/**
 * Add Cost yang bisa digabung ke invoice quotation utama `main`: WON, project sama, belum dipakai.
 * `compatible` = aturan hitung sama (perusahaan, agency fee %, PPN) — syarat bisa digabung.
 */
export async function combinableAddCosts(main) {
  if (!main.projectId || main.isAddCost) return []
  const list = await prisma.quotation.findMany({
    where: { projectId: main.projectId, isAddCost: true, status: 'WON', id: { not: main.id } },
    select: { ...QUOTATION_BILLING_SELECT, sections: { orderBy: { order: 'asc' }, select: { items: { orderBy: { order: 'asc' } } } } },
    orderBy: { createdAt: 'asc' },
  })
  const st = await withBillingState(list)
  return st.filter(q => !q.claimed).map(q => {
    const reasons = []
    if ((q.company || 'WATERMARK') !== (main.company || 'WATERMARK')) reasons.push('perusahaan berbeda')
    if ((q.agencyFeePercent || 0) !== (main.agencyFeePercent || 0)) reasons.push(`agency fee ${q.agencyFeePercent || 0}% ≠ ${main.agencyFeePercent || 0}%`)
    if (!!q.includesPpn !== !!main.includesPpn || (q.includesPpn && (q.ppnPercent || 11) !== (main.ppnPercent || 11))) reasons.push('setelan PPN berbeda')
    return { ...q, compatible: reasons.length === 0, reason: reasons.join(', ') || null }
  })
}

/**
 * Validasi id Add Cost yang diminta untuk digabung → { addCosts } atau { error }.
 * Item Add Cost ditambahkan sesudah item quotation utama.
 */
export async function resolveCombine(main, ids) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string'))]
  if (!want.length) return { addCosts: [] }
  if (main.isAddCost) return { error: 'Quotation Add Cost tidak bisa menjadi invoice gabungan — buat dari quotation utama' }
  const avail = await combinableAddCosts(main)
  const byId = Object.fromEntries(avail.map(q => [q.id, q]))
  const addCosts = []
  for (const id of want) {
    const q = byId[id]
    if (!q) return { error: 'Quotation Add Cost tidak ditemukan, bukan dari project yang sama, atau sudah ditagih' }
    if (!q.compatible) return { error: `Add Cost ${q.quotationNumber} tidak bisa digabung (${q.reason}) — buat invoice terpisah` }
    addCosts.push(q)
  }
  return { addCosts }
}

/**
 * Tandai quotation yang tercakup invoice luar aplikasi (piutang manual).
 * Hanya quotation WON dari project yang sama dan belum dipakai. → { ids } atau { error }
 */
export async function validateCoverage(projectId, ids) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string'))]
  if (!want.length) return { ids: [] }
  const list = await prisma.quotation.findMany({
    where: { id: { in: want }, projectId, status: 'WON' },
    select: QUOTATION_BILLING_SELECT,
  })
  if (list.length !== want.length) return { error: 'Quotation yang dipilih tidak ditemukan / bukan dari project ini' }
  const st = await withBillingState(list)
  const used = st.find(q => q.claimed)
  if (used) return { error: `Quotation ${used.quotationNumber} sudah punya invoice / sudah ditagih — hapus centangnya` }
  return { ids: want }
}
