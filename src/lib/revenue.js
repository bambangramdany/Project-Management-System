/** Revenue sebelum PPN dari piutang/invoice. Nilai piutang sendiri sudah termasuk PPN. */
import { prisma } from '@/lib/prisma'
import { PPN_RATE } from '@/lib/hrdFigures'

export const RECEIVABLE_INVOICE_SELECT = {
  select: { quotationId: true, subtotal: true, agencyFeeAmount: true, ppnAmount: true, dpExcludePpn: true },
}

/** Quotation yang DP-nya tanpa PPN: seluruh PPN ditagih di pelunasan. */
export async function quotationsWithDpExcludingPpn(receivables) {
  const ids = [...new Set(receivables.map(r => r.invoice?.quotationId).filter(Boolean))]
  if (!ids.length) return new Set()
  const rows = await prisma.invoice.findMany({
    where: { quotationId: { in: ids }, dpExcludePpn: true },
    select: { quotationId: true },
  })
  return new Set(rows.map(r => r.quotationId))
}

export function amountExPpn({ amount, invoice }, dpExcluded) {
  // Invoice yang diketik manual (tanpa quotation) dianggap sudah termasuk PPN
  if (!invoice) return amount / (1 + PPN_RATE)
  // ppnAmount & subtotal di invoice selalu nilai penuh quotation, bukan nilai termin
  const { quotationId, subtotal, agencyFeeAmount, ppnAmount, dpExcludePpn } = invoice
  if (!ppnAmount || dpExcludePpn) return amount
  if (dpExcluded.has(quotationId)) return Math.max(0, amount - ppnAmount)
  const base = subtotal + agencyFeeAmount
  return base > 0 ? amount * base / (base + ppnAmount) : amount
}
