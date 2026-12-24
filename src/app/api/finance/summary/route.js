import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isFinanceDirector } from '@/lib/rbac'
import { getCashflowForecast, getProfitability } from '@/lib/financeData'
import { NextResponse } from 'next/server'

const ALLOWED_ROLES = ['OWNER', 'FINANCE', 'FINANCE_STAFF', 'DIRECTOR']

// Data tab Laporan & Budget project di halaman Finance: angka per project
// (pengelompokan dilakukan di halaman) + jadwal kebutuhan dana vendor.
export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ALLOWED_ROLES.includes(session.user.role) && !isFinanceDirector(session.user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const [cashflow, profitability] = await Promise.all([
    getCashflowForecast(session.user),
    getProfitability(),
  ])

  return NextResponse.json({ cashflow, projects: profitability.byProject })
}
