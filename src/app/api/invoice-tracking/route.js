import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isFinanceDirector } from '@/lib/rbac'
import { loadInvoiceTracking } from '@/lib/invoiceStages'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Tracking Invoice: dilihat seluruh direksi + Finance; diisi Finance (Bima, Antoni) & Direktur Finance (Anung).
function canEditInvoiceTracking(user) {
  return !!user && (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role) || isFinanceDirector(user))
}
function canViewInvoiceTracking(user) {
  return !!user && (canEditInvoiceTracking(user) || user.role === 'DIRECTOR')
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const data = await loadInvoiceTracking()
  return NextResponse.json({ ...data, canEdit: canEditInvoiceTracking(session.user) })
}
