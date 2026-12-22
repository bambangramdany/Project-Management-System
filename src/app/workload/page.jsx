'use client'
import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import clsx from 'clsx'
import { canScoreKpi, isFinanceDirector } from '@/lib/rbac'
import { sortByHierarchy } from '@/lib/teamGroups'
import KpiTeamBoard from '@/components/KpiTeamBoard'
import WorkloadBoard, { MyWorkload, isOverload } from '@/components/WorkloadBoard'
import WorkloadWeightsEditor from '@/components/WorkloadWeightsEditor'
import WorkloadTimeline from '@/components/WorkloadTimeline'
import MonthlyRecap from '@/components/MonthlyRecap'
import LoadError from '@/components/LoadError'

// Warna sel di tab Timeline Project.
const LOAD_COLOR = (score) => {
  if (score <= 0) return 'bg-gray-100 text-gray-400'
  if (score <= 2) return 'bg-green-100 text-green-700'
  if (score <= 4) return 'bg-yellow-100 text-yellow-700'
  if (score <= 6) return 'bg-orange-100 text-orange-700'
  return 'bg-red-100 text-red-700'
}

const MANAGER_ROLES = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF']

const FILTER_DIVISI = ['EVENT', 'CREATIVE', 'PH', 'FINANCE_HRGA']

const TABS = [
  { key: 'workload', label: 'Workload Tim' },
  { key: 'gantt', label: 'Timeline Project' },
  { key: 'kpi', label: 'Nilai KPI Tim' },
  { key: 'recap', label: 'Rekap Bulanan' },
]

const PERIODS = [
  { key: '30', label: '30 hari terakhir' },
  { key: 'month', label: 'Bulan ini' },
  { key: '90', label: '90 hari terakhir' },
  { key: 'custom', label: 'Pilih tanggal' },
]

function defaultDivisiFor(user) {
  if (!user) return ''
  if (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role)) return ''
  if (user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA') return ''
  return FILTER_DIVISI.includes(user.divisi) ? user.divisi : ''
}

export default function WorkloadPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [activeTab, setActiveTab] = useState('workload') // 'workload' | 'recap' | 'kpi'
  const [workload, setWorkload] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [filterDivisi, setFilterDivisi] = useState('')
  const filterDivisiSet = useRef(false)
  const [teamList, setTeamList] = useState([])
  const now = new Date()

  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const [kpiTeam, setKpiTeam] = useState([])
  const [kpiPeriod, setKpiPeriod] = useState(currentMonthStr)

  const toDateStr = (d) => d.toISOString().slice(0, 10)
  const defaultTo = toDateStr(now)
  const defaultFrom = toDateStr(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000))

  const [dateFrom, setDateFrom] = useState(defaultFrom)
  const [dateTo, setDateTo] = useState(defaultTo)
  const [periodKey, setPeriodKey] = useState('30')

  const fetchWorkload = (from, to) => {
    if (status !== 'authenticated') return
    setLoading(true)
    setLoadError(false)
    const isManager = MANAGER_ROLES.includes(session?.user.role)
    const params = `dateFrom=${from}&dateTo=${to}`
    fetch(`/api/workload?${params}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => {
        if (Array.isArray(data)) {
          if (isManager) {
            setWorkload(data.filter(w => w.user.id !== session?.user?.id))
          } else {
            setWorkload(data.filter(w => w.user.id === session?.user?.id))
          }
        }
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }

  const choosePeriod = (key) => {
    setPeriodKey(key)
    if (key === 'custom') return
    const to = toDateStr(now)
    const from = key === 'month'
      ? `${to.slice(0, 7)}-01`
      : toDateStr(new Date(now.getTime() - Number(key) * 24 * 60 * 60 * 1000))
    setDateFrom(from)
    setDateTo(to)
    fetchWorkload(from, to)
  }

  const pickDate = (from, to) => {
    setDateFrom(from)
    setDateTo(to)
    if (from && to && from <= to) fetchWorkload(from, to)
  }

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  // Pilihan divisi awal mengikuti divisi pengguna. Owner, direktur Finance/HRGA,
  // dan tim Finance tetap melihat semua divisi.
  useEffect(() => {
    if (status !== 'authenticated' || filterDivisiSet.current) return
    filterDivisiSet.current = true
    setFilterDivisi(defaultDivisiFor(session?.user))
  }, [status, session])

  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/team').then(r => r.json()).then(data => {
      const list = Array.isArray(data) ? data : []
      setTeamList(list)
      // KPI: Owner dan Direktur Finance & HRGA lihat semua. Lainnya hanya divisinya sendiri,
      // ditambah anggota yang memang boleh ia nilai (mis. PM lintas tim). Urut sesuai hierarki.
      const viewer = session?.user
      const seesAll = viewer?.role === 'OWNER' || isFinanceDirector(viewer)
      const visible = list.filter(m => !['OWNER', 'DIRECTOR'].includes(m.role))
        .filter(m => seesAll || m.divisi === viewer?.divisi || canScoreKpi(viewer, m))
      setKpiTeam(sortByHierarchy(visible))
    })
    fetchWorkload(dateFrom, dateTo)
  }, [status])

  const isManager = MANAGER_ROLES.includes(session?.user.role)

  const filtered = workload.filter(w => !filterDivisi || w.user.divisi === filterDivisi)
  const overloaded = filtered.filter(w => isOverload(w.loadScore)).length

  // Satu project bisa dikerjakan beberapa orang; dihitung sekali.
  const totalActive = new Set(filtered.flatMap(w => (w.projects || []).filter(p => p.involved).map(p => p.id))).size
  const hasData = workload.length > 0

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-6 sm:py-6 space-y-6">

        <div className="flex flex-col gap-4">
          <div>
            <h1 className="text-2xl sm:text-[1.75rem] font-extrabold leading-tight tracking-tight text-gray-900">{activeTab === 'recap' ? 'Rekap Bulanan' : 'Workload Tim'}</h1>
            {activeTab === 'workload' && filtered.length > 0 && !loadError && (
              <p className="mt-1 text-sm text-gray-600">
                {isManager && (overloaded > 0
                  ? <><span className="font-semibold text-red-700">{overloaded} dari {filtered.length} orang overload</span>, </>
                  : `${filtered.length} orang, tidak ada yang overload, `)}
                {totalActive} project aktif
              </p>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {isManager && (
              <div role="group" aria-label="Tampilan" className="grid grid-cols-4 lg:inline-flex gap-1 p-1 rounded-xl bg-gray-200/70">
                {TABS.map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={activeTab === tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={clsx(
                      'rounded-lg px-1 sm:px-2 lg:px-4 py-2 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm font-semibold leading-tight transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      activeTab === tab.key
                        ? 'bg-white text-brand-700 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'workload' && (
              <div className={clsx('grid gap-2', isManager ? 'grid-cols-2 sm:flex sm:flex-wrap' : 'grid-cols-1 sm:flex')}>
                {isManager && (
                  <select aria-label="Divisi" className="select text-sm sm:w-auto" value={filterDivisi} onChange={e => setFilterDivisi(e.target.value)}>
                    <option value="">Semua Divisi</option>
                    <option value="EVENT">Event</option>
                    <option value="CREATIVE">Creative</option>
                    <option value="PH">Production House</option>
                    <option value="FINANCE_HRGA">Finance / HR / GA</option>
                  </select>
                )}
                <select aria-label="Periode" className="select text-sm sm:w-auto" value={periodKey} onChange={e => choosePeriod(e.target.value)}>
                  {PERIODS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
                {periodKey === 'custom' && (
                  <div className="col-span-full grid grid-cols-2 gap-2 sm:flex">
                    <input aria-label="Dari" type="date" className="input text-sm py-1.5 min-w-0" value={dateFrom} max={dateTo} onChange={e => pickDate(e.target.value, dateTo)} />
                    <input aria-label="Sampai" type="date" className="input text-sm py-1.5 min-w-0" value={dateTo} min={dateFrom} onChange={e => pickDate(dateFrom, e.target.value)} />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* GANTT / TIMELINE TAB */}
        {activeTab === 'gantt' && isManager && (
          <WorkloadTimeline workload={workload} loadColor={LOAD_COLOR} initialDivisi={filterDivisi} />
        )}

        {activeTab === 'recap' && isManager && <MonthlyRecap />}

        {activeTab === 'workload' && loading && !hasData && <p className="text-center py-12 text-gray-500 text-sm">Memuat workload...</p>}
        {activeTab === 'workload' && !loading && loadError && (
          <div className="card"><LoadError what="data workload" onRetry={() => fetchWorkload(dateFrom, dateTo)} /></div>
        )}

        {/* Saat memuat ulang, daftar lama tetap tampil supaya detail yang terbuka tidak tertutup. */}
        {activeTab === 'workload' && !loadError && (hasData || !loading) && (
          isManager ? (
            <div aria-busy={loading} className="space-y-4">
              <WorkloadBoard
                members={filtered}
                showDivision={!filterDivisi}
                session={session}
                teamList={teamList}
                onChanged={() => fetchWorkload(dateFrom, dateTo)}
              />
              {['OWNER', 'DIRECTOR'].includes(session?.user?.role) && (
                <WorkloadWeightsEditor onSaved={() => fetchWorkload(dateFrom, dateTo)} />
              )}
            </div>
          ) : hasData ? (
            <MyWorkload data={workload[0]} session={session} />
          ) : (
            <p className="card px-5 py-8 text-sm text-gray-600">Belum ada data workload untuk akunmu.</p>
          )
        )}

        {/* TAB: NILAI KPI TIM */}
        {activeTab === 'kpi' && isManager && (
          kpiTeam.length === 0 ? (
            <div className="card p-8 text-center text-gray-400 space-y-2">
              <p className="font-medium">Tidak ada anggota tim yang bisa dinilai</p>
              <p className="text-xs">PM/Produser dapat menilai anggota yang berada di bawah koordinasinya.</p>
            </div>
          ) : (
            <KpiTeamBoard
              team={kpiTeam}
              session={session}
              period={kpiPeriod}
              onPeriodChange={setKpiPeriod}
            />
          )
        )}

      </main>
    </div>
  )
}
