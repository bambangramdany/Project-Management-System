import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isFinanceDirector } from '@/lib/rbac'
import { logAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'
import { removeReceivableFile, uploadReceivableFile } from '@/lib/receivableFile'

export const dynamic = 'force-dynamic'

// Sama dengan pengelola piutang (Bima, Antoni, Anung, Owner)
function canManage(user) {
  return user.role === 'OWNER' || user.role === 'FINANCE' || user.role === 'FINANCE_STAFF' || isFinanceDirector(user)
}

async function guard(params) {
  const session = await getServerSession(authOptions)
  if (!session) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!canManage(session.user)) return { res: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  const rec = await prisma.receivable.findUnique({
    where: { id: params.id },
    select: { id: true, projectId: true, clientName: true, invoiceNumber: true, fileUrl: true, fileName: true },
  })
  if (!rec) return { res: NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 }) }
  return { session, rec }
}

/** POST multipart `file` → ganti / tambah lampiran piutang. File lama dihapus dari storage. */
export async function POST(req, { params }) {
  const { session, rec, res } = await guard(params)
  if (res) return res
  const fd = await req.formData().catch(() => null)
  const file = fd?.get('file')
  if (!file || typeof file === 'string' || !file.size) return NextResponse.json({ error: 'Pilih file lampiran' }, { status: 400 })
  const up = await uploadReceivableFile(file, rec.projectId)
  if (up.error) return NextResponse.json({ error: up.error }, { status: up.status })
  await prisma.receivable.update({ where: { id: rec.id }, data: { fileUrl: up.fileUrl, fileName: up.fileName } })
  await removeReceivableFile(rec.fileUrl)
  await logAudit({
    userId: session.user.id, action: 'RECEIVABLE_UPDATE', entity: 'Receivable', entityId: rec.id,
    summary: `${session.user.name} ${rec.fileUrl ? 'mengganti' : 'menambah'} lampiran piutang${rec.invoiceNumber ? ` ${rec.invoiceNumber}` : ''} (${rec.clientName}): ${up.fileName}`,
  })
  return NextResponse.json({ ok: true, fileUrl: up.fileUrl, fileName: up.fileName })
}

/** DELETE → hapus lampiran (salah upload). Data piutang tetap. */
export async function DELETE(req, { params }) {
  const { session, rec, res } = await guard(params)
  if (res) return res
  if (!rec.fileUrl) return NextResponse.json({ ok: true })
  await prisma.receivable.update({ where: { id: rec.id }, data: { fileUrl: null, fileName: null } })
  await removeReceivableFile(rec.fileUrl)
  await logAudit({
    userId: session.user.id, action: 'RECEIVABLE_UPDATE', entity: 'Receivable', entityId: rec.id,
    summary: `${session.user.name} menghapus lampiran piutang${rec.invoiceNumber ? ` ${rec.invoiceNumber}` : ''} (${rec.clientName}): ${rec.fileName || 'lampiran'}`,
  })
  return NextResponse.json({ ok: true })
}
