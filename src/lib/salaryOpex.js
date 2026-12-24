/** Gaji per bulan sebagai bagian Opex (halaman Opex, P&L, dan dashboard memakai angka yang sama). */
import { prisma } from '@/lib/prisma'

const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

export function calcTHP(r) {
  const income = (r.gajiPokok || 0) + (r.tunjanganJabatan || 0) + (r.tunjanganKinerja || 0)
    + (r.tunjanganTransport || 0) + (r.tunjanganProject || 0) + (r.bonusProject || 0) + (r.thrBonus || 0)
  const deduct = (r.bpjsTk || 0) + (r.bpjsKes || 0) + (r.bpjsKesKeluarga || 0)
    + (r.pph21 || 0) + (r.kasbon || 0) + (r.absen || 0)
  return income - deduct
}

/** @returns {Promise<Record<string, number>>} total THP per periode 'YYYY-MM' */
export async function salaryByPeriod(periods) {
  const records = await prisma.salaryRecord.findMany({
    where: { period: { in: periods } },
    include: { user: { select: { email: true } } },
  })
  const out = {}
  for (const r of records) {
    if (HIDDEN_EMAILS.includes(r.user?.email)) continue
    out[r.period] = (out[r.period] || 0) + calcTHP(r)
  }
  return out
}
