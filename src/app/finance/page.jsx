'use client'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import LoadError from '@/components/LoadError'
import ReportTab from '@/components/finance/ReportTab'
import ReceivablesTab, { isOverdue } from '@/components/finance/ReceivablesTab'
import BudgetTab from '@/components/finance/BudgetTab'
import { isFinanceDirector } from '@/lib/rbac'

const PAGE_ROLES = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER', 'DIRECTOR', 'FINANCE']
// Laporan dan piutang seluruh perusahaan: Direksi dan Finance. PM/Producer hanya budget project-nya.
const COMPANY_ROLES = ['OWNER', 'DIRECTOR', 'FINANCE']

const TABS = [['laporan', 'Laporan'], ['piutang', 'Piutang'], ['budget', 'Budget project']]

const getJson = url => fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })

/** Data satu sumber: { data, error, reload }. `url` null = belum/tidak perlu dimuat. */
function useData(url) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const reload = useCallback(() => {
    if (!url) return
    setError(false)
    getJson(url).then(setData).catch(() => setError(true))
  }, [url])
  useEffect(() => { reload() }, [reload])
  return { data, error, reload }
}

export default function FinancePage() {
  return <Suspense fallback={<Shell><Loading /></Shell>}><Finance /></Suspense>
}

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-8 sm:py-8 space-y-6">{children}</main>
    </div>
  )
}

const Loading = ({ what = 'data keuangan' }) => <p role="status" className="py-12 text-sm text-gray-500">Memuat {what}…</p>

function Finance() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const params = useSearchParams()
  const user = session?.user
  const allowed = !!user && PAGE_ROLES.includes(user.role)
  const company = allowed && COMPANY_ROLES.includes(user.role)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    else if (status === 'authenticated' && !allowed) router.push('/dashboard')
  }, [status, allowed, router])

  const requested = params.get('tab')
  const fallback = user?.role === 'FINANCE' ? 'piutang' : 'laporan'
  const tab = !company ? 'budget' : TABS.some(([k]) => k === requested) ? requested : fallback

  const summary = useData(company ? '/api/finance/summary' : null)
  const receivables = useData(company ? '/api/receivables' : null)
  const tracking = useData(company ? '/api/invoice-tracking?summary=1' : null)
  const projects = useData(allowed && tab === 'budget' ? '/api/projects?light=1' : null)

  const figures = useMemo(() => (summary.data ? new Map(summary.data.projects.map(p => [p.projectId, p])) : null), [summary.data])
  const overdue = (receivables.data?.receivables || []).filter(r => isOverdue(r)).length

  if (!allowed) return <Shell><Loading /></Shell>

  const view = (source, what, render) => (
    source.error ? <div className="card"><LoadError what={what} onRetry={source.reload} /></div> : source.data ? render(source.data) : <Loading what={what} />
  )

  return (
    <Shell>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-ink">Finance</h1>
        {company && <Link href="/finance/pnl" className="btn-secondary min-h-[44px] inline-flex items-center">Laporan P&L</Link>}
      </div>

      {company && (
        <nav aria-label="Bagian Finance" className="border-b border-gray-300">
          <ul className="flex gap-5 sm:gap-7">
            {TABS.map(([key, text]) => (
              <li key={key}>
                <Link href={`/finance?tab=${key}`} scroll={false} aria-current={tab === key ? 'page' : undefined}
                  className={`-mb-px min-h-[48px] inline-flex items-center gap-2 border-b-[3px] text-[15px] whitespace-nowrap transition-colors ${tab === key ? 'border-brand font-bold text-ink' : 'border-transparent font-semibold text-gray-500 hover:text-ink'}`}>
                  {text}
                  {key === 'piutang' && overdue > 0 && (
                    <span className="min-w-[22px] px-1.5 py-0.5 rounded-md bg-red-100 text-red-800 text-xs font-bold text-center tabular-nums">
                      {overdue}<span className="sr-only"> lewat tenggat</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {tab === 'laporan' && view(summary, 'laporan', d => <ReportTab projects={d.projects} cashflow={d.cashflow} />)}
      {tab === 'piutang' && view(receivables, 'piutang', d => (
        <ReceivablesTab receivables={d.receivables} pending={tracking.data?.summary}
          canManage={['OWNER', 'FINANCE'].includes(user.role) || isFinanceDirector(user)}
          onChanged={() => { receivables.reload(); tracking.reload() }} />
      ))}
      {tab === 'budget' && view(projects, 'daftar project', d => (
        <BudgetTab projects={d} figures={figures} user={user} projectId={params.get('project')} />
      ))}
    </Shell>
  )
}
