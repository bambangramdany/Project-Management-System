import { prisma } from '@/lib/prisma'

/**
 * Catat pelunasan piutang ke kas: Kas Masuk (nominal diterima) + Kas Keluar PPh bila ada.
 * Dipakai "Tandai Lunas" dan pencatatan invoice yang ditagih di luar aplikasi (bila dicentang).
 */
export async function createPaymentKas({ clientName, invoiceNumber, paidAmount, pphAmount = 0, paidDate, userId }) {
  const ref = `${clientName}${invoiceNumber ? ' — ' + invoiceNumber : ''}`
  const kasIn = await prisma.cashTransaction.create({
    data: { type: 'IN', amount: paidAmount, description: `[Piutang Lunas] ${ref}`, date: paidDate, recordedById: userId },
  })
  let kasOutId = null
  if (pphAmount > 0) {
    const kasOut = await prisma.cashTransaction.create({
      data: { type: 'OUT', amount: pphAmount, description: `[PPh Potong] ${ref} (2% PPh)`, date: paidDate, recordedById: userId },
    })
    kasOutId = kasOut.id
  }
  return { kasTransactionInId: kasIn.id, kasTransactionOutId: kasOutId }
}
