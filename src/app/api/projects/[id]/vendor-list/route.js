export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'
import { canSeeVendorPrices } from '@/lib/projectAccess'
import { checkProjectRead, checkProjectEdit } from '@/lib/projectAccessServer'
import { ensureProjectVendorTable, listProjectVendors } from '@/lib/projectVendor'

const fail = access => NextResponse.json({ error: access.error }, { status: access.status })

/** Vendor yang terlibat di project. Tanpa data rekening; harga tidak untuk Creative. */
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return fail(access)

  const showPrices = canSeeVendorPrices(session.user)
  const [vendors, edit] = await Promise.all([
    listProjectVendors(params.id, { showPrices }),
    checkProjectEdit(session.user, params.id),
  ])
  return NextResponse.json({ showPrices, canEdit: edit.ok, vendors })
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  const access = await checkProjectEdit(session?.user, params.id)
  if (!access.ok) return fail(access)

  const { vendorId } = await req.json()
  const vendor = vendorId && await prisma.vendor.findUnique({ where: { id: String(vendorId) }, select: { id: true, name: true } })
  if (!vendor) return NextResponse.json({ error: 'Vendor tidak ditemukan' }, { status: 404 })

  await ensureProjectVendorTable()
  await prisma.projectVendor.upsert({
    where: { projectId_vendorId: { projectId: params.id, vendorId: vendor.id } },
    update: {},
    create: { projectId: params.id, vendorId: vendor.id, addedById: session.user.id },
  })
  await logAudit({
    userId: session.user.id, action: 'PROJECT_VENDOR_ADD', entity: 'Project', entityId: params.id,
    summary: `${session.user.name} menambahkan vendor ${vendor.name} ke project`,
  })
  return NextResponse.json({ ok: true }, { status: 201 })
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  const access = await checkProjectEdit(session?.user, params.id)
  if (!access.ok) return fail(access)

  const vendorId = new URL(req.url).searchParams.get('vendorId')
  if (!vendorId) return NextResponse.json({ error: 'vendorId wajib diisi' }, { status: 400 })

  await ensureProjectVendorTable()
  const { count } = await prisma.projectVendor.deleteMany({ where: { projectId: params.id, vendorId } })
  if (count) {
    await logAudit({
      userId: session.user.id, action: 'PROJECT_VENDOR_REMOVE', entity: 'Project', entityId: params.id,
      summary: `${session.user.name} menghapus vendor dari daftar project`,
      meta: { vendorId },
    })
  }
  return NextResponse.json({ ok: true })
}
