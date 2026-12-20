'use client'
import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { StatusBadge } from '@/components/StatusBadge'
import Link from 'next/link'
import clsx from 'clsx'
import { KPI_BY_ROLE, KPI_SCORE_LABEL, KPI_DEADLINE_DAY, resolveKpiPeriod, STATUS_PIPELINE, STATUS_LABEL } from '@/lib/constants'
import { CROSS_TEAM_PM_EMAIL, canScoreKpi, isFinanceDirector } from '@/lib/rbac'
import { sortByHierarchy } from '@/lib/teamGroups'
import KpiCriteriaEditor from '@/components/KpiCriteriaEditor'
import KpiPanel from '@/components/KpiPanel'
import * as XLSX from 'xlsx'
import BackButton from '@/components/BackButton'
import LoadError from '@/components/LoadError'

const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']

const LOAD_COLOR = (score) => {
  if (score <= 0) return 'bg-gray-100 text-gray-400'
  if (score <= 2) return 'bg-green-100 text-green-700'
  if (score <= 4) return 'bg-yellow-100 text-yellow-700'
  if (score <= 6) return 'bg-orange-100 text-orange-700'
  return 'bg-red-100 text-red-700'
}

const LOAD_LABEL = (score) => {
  if (score <= 0) return 'Kosong'
  if (score <= 2) return 'Ringan'
  if (score <= 4) return 'Normal'
  if (score <= 6) return 'Padat'
  return 'Overload'
}

const formatScore = (score) => Number.isInteger(score) ? String(score) : score.toFixed(1)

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
  const [selectedUser, setSelectedUser] = useState(null)
  const [filterDivisi, setFilterDivisi] = useState('')
  const filterDivisiSet = useRef(false)
  const [distribusiOpen, setDistribusiOpen] = useState(true)
  const [teamList, setTeamList] = useState([])
  const now = new Date()

  // Rekap bulanan state
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const [recapMonth, setRecapMonth] = useState(currentMonthStr)
  const [kpiTeam, setKpiTeam] = useState([])
  const [kpiPeriod, setKpiPeriod] = useState(currentMonthStr)
  const [allProjects, setAllProjects] = useState([])
  const [recap, setRecap] = useState(null)
  const [recapLoading, setRecapLoading] = useState(false)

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
            const mine = data.filter(w => w.user.id === session?.user?.id)
            setWorkload(mine)
            if (mine.length > 0) setSelectedUser(mine[0])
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

  const fetchRecap = (month) => {
    setRecapLoading(true)
    fetch(`/api/workload/monthly-recap?month=${month}`)
      .then(r => r.json())
      .then(data => { setRecap(data); setRecapLoading(false) })
      .catch(() => setRecapLoading(false))
  }

  const exportRecapExcel = () => {
    if (!recap?.recap) return
    const [y, m] = recap.month.split('-')
    const monthName = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })

    const rows = sortByHierarchy(recap.recap, r => ({ role: r.role, divisi: r.divisi === '-' ? null : r.divisi })).map(r => ({
      'Nama': r.nama,
      'Jabatan': r.jabatan,
      'Divisi': r.divisi,
      'Total Tugas': r.totalTugas,
      'Selesai': r.selesai,
      'Belum Selesai': r.belumSelesai,
      'Terlambat': r.terlambat,
      'Completion Rate (%)': r.completionRate,
      'Hari Kerja': r.hariKerja,
      'Hari Dengan Update': r.hariUpdate,
      'Update Compliance (%)': r.updateCompliance,
      'On Track': r.onTrack,
      'Delayed': r.delayed,
      'Hold': r.hold,
      'Problem': r.problem,
      'Done (Update)': r.doneUpdates,
    }))

    const ws = XLSX.utils.json_to_sheet(rows)
    // Set column widths
    ws['!cols'] = [
      { wch: 22 }, { wch: 22 }, { wch: 16 },
      { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 18 },
      { wch: 12 }, { wch: 20 }, { wch: 22 },
      { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 14 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `Rekap ${monthName}`)
    XLSX.writeFile(wb, `Rekap-Tim-${recap.month}.xlsx`)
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
    fetch('/api/projects?light=1').then(r => r.json()).then(data => setAllProjects(Array.isArray(data) ? data : []))
    fetchWorkload(dateFrom, dateTo)
  }, [status])

  useEffect(() => {
    if (status !== 'authenticated') return
    if (activeTab === 'recap' && !recap) fetchRecap(recapMonth)
  }, [activeTab, status])

  const isManager = MANAGER_ROLES.includes(session?.user.role)

  const filtered = workload.filter(w => !filterDivisi || w.user.divisi === filterDivisi)
  const eventTeam = filtered.filter(w => w.user.divisi === 'EVENT')
  const creativeTeam = filtered.filter(w => w.user.divisi === 'CREATIVE')

  const totalActive = workload.reduce((sum, w) => sum + w.activeCount, 0)

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        <div className="flex flex-col gap-3">
          <BackButton />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-gray-900">Workload Tim</h1>
              <p className="text-sm text-gray-500">{totalActive} project aktif dalam periode ini</p>
            </div>
          </div>

          {isManager && (
            // Timeline Project (gantt) tidak terbaca di layar HP, jadi tab-nya hanya tampil mulai layar sm.
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-gray-100">
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={clsx(
                    'rounded-lg px-2 py-2 text-sm font-medium leading-tight transition-colors',
                    tab.key === 'gantt' && 'hidden sm:block',
                    activeTab === tab.key
                      ? 'bg-white text-brand-700 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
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

        {/* GANTT / TIMELINE TAB */}
        {activeTab === 'gantt' && isManager && (
          <>
            <p className="sm:hidden rounded-xl bg-white border border-gray-200 px-4 py-3 text-sm text-gray-600">
              Timeline Project hanya tampil di layar laptop.
            </p>
            <div className="hidden sm:block">
              <GanttView workload={workload} dateFrom={dateFrom} dateTo={dateTo} />
            </div>
          </>
        )}

        {/* REKAP BULANAN TAB */}
        {activeTab === 'recap' && isManager && (
          <div className="space-y-4">
            <div className="card p-4 flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-gray-500">Bulan</label>
                <input aria-label="Bulan"
                  type="month"
                  className="input text-sm py-1.5"
                  value={recapMonth}
                  onChange={e => setRecapMonth(e.target.value)}
                />
              </div>
              <button
                onClick={() => fetchRecap(recapMonth)}
                className="btn-primary text-sm py-1.5 px-4"
                disabled={recapLoading}
              >{recapLoading ? 'Memuat...' : 'Tampilkan'}</button>
              <button
                onClick={exportRecapExcel}
                disabled={!recap?.recap?.length}
                className="text-sm px-4 py-1.5 rounded-lg border border-green-500 text-green-700 hover:bg-green-50 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
              >⬇ Export Excel</button>
            </div>

            {recapLoading && <div className="text-center py-12 text-gray-400 text-sm">Memuat rekap...</div>}

            {!recapLoading && recap?.recap && (
              <div className="card overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Nama</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Jabatan</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Divisi</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Total Tugas</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-green-700 whitespace-nowrap">✓ Selesai</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-amber-700 whitespace-nowrap">Belum</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-red-600 whitespace-nowrap">⚠ Terlambat</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Completion %</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Hari Update</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap">Compliance %</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-blue-600 whitespace-nowrap">On Track</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-orange-600 whitespace-nowrap">Delayed</th>
                      <th className="text-center px-3 py-2.5 font-semibold text-red-600 whitespace-nowrap">Problem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {sortByHierarchy(recap.recap, r => ({ role: r.role, divisi: r.divisi === '-' ? null : r.divisi })).map(r => (
                      <tr key={r.userId} className="hover:bg-gray-50 transition-colors">
                        <td className="px-3 py-2.5 font-medium text-gray-900 whitespace-nowrap">{r.nama}</td>
                        <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">{r.jabatan}</td>
                        <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">{r.divisi}</td>
                        <td className="px-3 py-2.5 text-center font-semibold text-gray-700">{r.totalTugas}</td>
                        <td className="px-3 py-2.5 text-center font-semibold text-green-700">{r.selesai}</td>
                        <td className="px-3 py-2.5 text-center text-amber-700">{r.belumSelesai}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={r.terlambat > 0 ? 'font-bold text-red-600' : 'text-gray-400'}>
                            {r.terlambat}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={clsx(
                            'px-2 py-0.5 rounded-full font-semibold',
                            r.completionRate >= 80 ? 'bg-green-100 text-green-700' :
                            r.completionRate >= 50 ? 'bg-yellow-100 text-yellow-700' :
                            'bg-red-100 text-red-600'
                          )}>{r.completionRate}%</span>
                        </td>
                        <td className="px-3 py-2.5 text-center text-gray-600">
                          {r.hariUpdate}/{r.hariKerja}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={clsx(
                            'px-2 py-0.5 rounded-full font-semibold',
                            r.updateCompliance >= 80 ? 'bg-green-100 text-green-700' :
                            r.updateCompliance >= 50 ? 'bg-yellow-100 text-yellow-700' :
                            'bg-red-100 text-red-600'
                          )}>{r.updateCompliance}%</span>
                        </td>
                        <td className="px-3 py-2.5 text-center text-blue-600">{r.onTrack}</td>
                        <td className="px-3 py-2.5 text-center text-orange-600">{r.delayed}</td>
                        <td className="px-3 py-2.5 text-center text-red-600">{r.problem}</td>
                      </tr>
                    ))}
                    {recap.recap.length === 0 && (
                      <tr>
                        <td colSpan={13} className="text-center py-10 text-gray-400">Tidak ada data untuk bulan ini</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <div className="px-3 py-2 border-t border-gray-100 text-xs text-gray-400">
                  Hari kerja bulan ini: <strong>{recap.workdays} hari</strong> · Data per {new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'workload' && loading && <div className="text-center py-12 text-gray-400 text-sm">Memuat workload...</div>}
        {activeTab === 'workload' && !loading && loadError && (
          <div className="card"><LoadError what="data workload" onRetry={() => fetchWorkload(dateFrom, dateTo)} /></div>
        )}

        {activeTab === 'workload' && !loading && !loadError && isManager && (
          <>
            <details className="card overflow-hidden" open={distribusiOpen} onToggle={e => setDistribusiOpen(e.currentTarget.open)}>
              <summary className="px-5 py-3.5 flex items-center justify-between cursor-pointer select-none list-none hover:bg-gray-50 transition-colors border-b border-gray-100">
                <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">Distribusi Beban Kerja</h2>
                <span className="text-xs text-gray-400">▼</span>
              </summary>
              <div className="p-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {filtered.map(w => (
                  <button
                    key={w.user.id}
                    onClick={() => setSelectedUser(selectedUser?.user.id === w.user.id ? null : w)}
                    className={clsx(
                      'rounded-xl p-3 text-left transition-all duration-200 border-2 hover:shadow-sm hover:-translate-y-0.5',
                      selectedUser?.user.id === w.user.id ? 'border-brand-500 shadow-sm' : 'border-transparent',
                      LOAD_COLOR(w.loadScore)
                    )}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-8 h-8 rounded-full bg-white bg-opacity-60 flex items-center justify-center font-bold text-sm">
                        {w.user.name[0]}
                      </div>
                      <div>
                        <p className="text-sm font-semibold leading-tight">{w.user.name}</p>
                        <p className="text-xs opacity-70">{w.user.jobTitle || w.user.role}</p>
                      </div>
                    </div>
                    <div className="flex items-end justify-between">
                      <div>
                        <span className="text-2xl font-bold">{formatScore(w.loadScore)}</span>
                        <span className="text-xs opacity-70 ml-1">skor</span>
                      </div>
                      <span className="text-xs font-medium opacity-80">{LOAD_LABEL(w.loadScore)}</span>
                    </div>
                    <div className="flex gap-2 mt-1 text-xs opacity-70">
                      <span>{w.activeCount} project aktif</span>
                      <span>·</span>
                      <span>PIC: {w.picCount}</span>
                      <span>·</span>
                      <span>Member: {w.memberCount}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-3 mt-4 text-xs text-gray-500">
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-gray-200 inline-block" /> Kosong (0)</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-200 inline-block" /> Ringan (&le;2)</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-yellow-200 inline-block" /> Normal (&le;4)</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-orange-200 inline-block" /> Padat (&le;6)</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-200 inline-block" /> Overload (&gt;6)</span>
              </div>
              <p className="text-xs text-gray-400 mt-2">Skor dihitung dari bobot setiap fase project (lihat pengaturan skor di bawah).</p>
            </div>

            {(session?.user?.role === 'OWNER' || session?.user?.role === 'DIRECTOR') && (
              <WorkloadWeightsEditor />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TeamColumn title="Divisi Event" members={eventTeam} onSelect={setSelectedUser} selectedId={selectedUser?.user.id} accentClass="border-emerald-400" />
              <TeamColumn title="Divisi Creative" members={creativeTeam} onSelect={setSelectedUser} selectedId={selectedUser?.user.id} accentClass="border-purple-400" />
            </div>
            </details>
          </>
        )}

        {/* Detail panel — selected user or self */}
        {activeTab === 'workload' && (selectedUser || (!isManager && workload.length > 0)) && (
          <UserDetail data={selectedUser || workload[0]} session={session} teamList={teamList} canReassign={isManager} />
        )}

        {/* TAB: NILAI KPI TIM */}
        {activeTab === 'kpi' && isManager && (
          <div className="space-y-4">
            <div className="card p-4 flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-gray-500">Periode Penilaian</label>
                <input aria-label="Periode Penilaian"
                  type="month"
                  className="input text-sm py-1.5"
                  value={kpiPeriod}
                  onChange={e => setKpiPeriod(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-400 leading-relaxed">
                  Isi penilaian KPI bulanan untuk anggota tim yang menjadi tanggung jawab Anda.
                  Batas pengisian: <strong>akhir bulan pukul 23.59</strong>.
                </p>
              </div>
            </div>

            {kpiTeam.length === 0 ? (
              <div className="card p-8 text-center text-gray-400 space-y-2">
                <p className="font-medium">Tidak ada anggota tim yang bisa dinilai</p>
                <p className="text-xs">PM/Produser dapat menilai anggota yang berada di bawah koordinasinya.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {kpiTeam.map(m => (
                  <KpiPanel key={m.id} user={m} session={session} period={kpiPeriod} projects={allProjects} />
                ))}
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  )
}

function currentPeriod() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function WorkloadWeightsEditor() {
  const [open, setOpen] = useState(false)
  const [weights, setWeights] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (open && !weights) {
      fetch('/api/workload/weights').then(r => r.ok ? r.json() : null).then(setWeights)
    }
  }, [open])

  const setWeight = (status, key, value) => {
    setWeights(w => ({ ...w, [status]: { ...w[status], [key]: value } }))
    setSaved(false)
  }

  const save = async () => {
    setSaving(true)
    const res = await fetch('/api/workload/weights', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(weights),
    })
    setSaving(false)
    if (res.ok) {
      setWeights(await res.json())
      setSaved(true)
    }
  }

  return (
    <div className="card p-5">
      <button onClick={() => setOpen(o => !o)} className="flex items-center justify-between w-full text-left">
        <h3 className="text-sm font-semibold text-gray-700">Pengaturan Skor Beban Kerja</h3>
        <span className="text-xs text-gray-400">{open ? 'Tutup' : 'Atur'}</span>
      </button>
      {open && (
        <div className="mt-3">
          {!weights ? (
            <p className="text-sm text-gray-400">Memuat...</p>
          ) : (
            <>
              <p className="text-xs text-gray-500 mb-3">
                Atur seberapa besar setiap fase project menambah skor beban kerja seseorang.
                Bobot PIC berlaku untuk PM/penanggung jawab project, bobot Anggota untuk member lain
                yang ikut terlibat di project tersebut.
              </p>
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2 text-xs font-semibold text-gray-500 px-1">
                  <span>Fase</span>
                  <span>Bobot PIC</span>
                  <span>Bobot Anggota</span>
                </div>
                {STATUS_PIPELINE.map(status => (
                  <div key={status} className="grid grid-cols-3 gap-2 items-center">
                    <span className="text-sm text-gray-700">{STATUS_LABEL[status]}</span>
                    <input
                      type="number" step="0.5" min="0" className="input text-sm py-1"
                      value={weights[status]?.picWeight ?? 0}
                      onChange={e => setWeight(status, 'picWeight', e.target.value)}
                    />
                    <input
                      type="number" step="0.5" min="0" className="input text-sm py-1"
                      value={weights[status]?.memberWeight ?? 0}
                      onChange={e => setWeight(status, 'memberWeight', e.target.value)}
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <button onClick={save} disabled={saving} className="btn-primary text-xs px-3 py-1.5">
                  {saving ? 'Menyimpan...' : 'Simpan Skor'}
                </button>
                {saved && <span className="text-xs text-green-600">Tersimpan ✓</span>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function TeamColumn({ title, members, onSelect, selectedId, accentClass = 'border-emerald-400' }) {
  if (members.length === 0) return null
  return (
    <div className={`card p-4`}>
      <h3 className="text-sm font-semibold text-gray-700 mb-3">{title}</h3>
      <div className="space-y-2">
        {members.map(w => (
          <button
            key={w.user.id}
            onClick={() => onSelect(w)}
            className={clsx(
              'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors',
              selectedId === w.user.id ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-gray-50'
            )}
          >
            <div className={clsx('w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0', LOAD_COLOR(w.loadScore))}>
              {w.user.name[0]}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900">{w.user.name}</p>
              <p className="text-xs text-gray-400">{w.user.jobTitle}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-bold text-gray-800">{formatScore(w.loadScore)}</p>
              <p className="text-xs text-gray-400">skor</p>
            </div>
            <div className="w-16 bg-gray-100 rounded-full h-1.5 shrink-0">
              <div
                className={clsx('h-1.5 rounded-full', w.loadScore <= 2 ? 'bg-green-400' : w.loadScore <= 4 ? 'bg-yellow-400' : w.loadScore <= 6 ? 'bg-orange-400' : 'bg-red-400')}
                style={{ width: `${Math.min(100, (w.loadScore / 8) * 100)}%` }}
              />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function UserDetail({ data, session, teamList = [], canReassign = false }) {
  const [showAll, setShowAll] = useState(false)
  const [tasks, setTasks] = useState(data.tasks || [])
  const [reassigning, setReassigning] = useState(null)

  useEffect(() => { setTasks(data.tasks || []) }, [data])

  const handleReassign = async (taskId, assigneeId) => {
    setReassigning(taskId)
    await fetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assigneeId }),
    })
    setTasks(t => t.filter(x => x.id !== taskId))
    setReassigning(null)
  }

  const activeProjects = (data.projects || []).filter(p => p.involved)
  const displayed = showAll ? (data.projects || []) : activeProjects

  return (
    <div className="card p-5">
      <div className="flex items-center gap-3 mb-4 pb-2 border-b border-gray-100">
        <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-bold">
          {data.user.name[0]}
        </div>
        <div>
          <h2 className="text-base font-bold text-gray-900">{data.user.name}</h2>
          <p className="text-xs text-gray-500">{data.user.jobTitle} · Divisi {data.user.divisi}</p>
        </div>
        <div className="ml-auto flex gap-4 text-center">
          <div>
            <p className="text-lg font-bold text-brand-600">{data.activeCount}</p>
            <p className="text-xs text-gray-400">Aktif</p>
          </div>
          <div>
            <p className="text-lg font-bold text-gray-700">{data.picCount}</p>
            <p className="text-xs text-gray-400">Sebagai PIC</p>
          </div>
          <div>
            <p className="text-lg font-bold text-gray-700">{data.totalProjects}</p>
            <p className="text-xs text-gray-400">Total</p>
          </div>
        </div>
      </div>

      {KPI_BY_ROLE[data.user.role] && (
        <KpiPanel user={data.user} session={session} />
      )}

      {/* Active task list — for delegation/reassignment */}
      <div className="mb-4">
        <h3 className="text-xs font-semibold text-gray-600 mb-2">Tugas Berjalan ({tasks.length})</h3>
        {tasks.length === 0 ? (
          <p className="text-sm text-gray-400">Tidak ada tugas berjalan.</p>
        ) : (
          <div className="space-y-2">
            {tasks.map(t => (
              <div key={t.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-gray-100 hover:shadow-sm hover:border-gray-200 transition-all duration-200">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {t.project && <span className="text-xs text-gray-400 font-mono">{t.project.code}</span>}
                    <span className={clsx('text-xs px-1.5 py-0.5 rounded font-medium',
                      t.priority === 'HIGH' ? 'bg-red-100 text-red-600' : t.priority === 'LOW' ? 'bg-gray-100 text-gray-500' : 'bg-yellow-100 text-yellow-700')}>
                      {t.priority}
                    </span>
                    <span className="text-xs text-gray-400">{t.status}</span>
                  </div>
                  <p className="text-sm text-gray-800 truncate">{t.title}</p>
                  {t.project && <p className="text-xs text-gray-400 truncate">{t.project.name}</p>}
                </div>
                {canReassign && (
                  <select
                    className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 shrink-0"
                    value=""
                    disabled={reassigning === t.id}
                    onChange={e => e.target.value && handleReassign(t.id, e.target.value)}
                  >
                    <option value="">Delegasikan ke...</option>
                    {teamList.filter(u => u.id !== data.user.id).map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold text-gray-600">
          {showAll ? 'Semua Project' : 'Project Aktif'}
        </h3>
        <button onClick={() => setShowAll(!showAll)} className="text-xs text-brand-500 hover:text-brand-600">
          {showAll ? 'Tampilkan aktif saja' : `Tampilkan semua (${data.totalProjects})`}
        </button>
      </div>

      <div className="space-y-2">
        {displayed.map(p => (
          <Link key={p.id} href={`/projects/${p.id}`} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 hover:shadow-sm transition-all duration-200">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400 font-mono">{p.code}</span>
                {p.isPic && <span className="text-xs bg-brand-100 text-brand-700 px-1.5 rounded font-medium">PIC</span>}
              </div>
              <p className="text-sm text-gray-800 truncate">{p.name}</p>
              {p.startDate && (
                <p className="text-xs text-gray-400">{new Date(p.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
              )}
            </div>
            <StatusBadge status={p.status} />
          </Link>
        ))}
        {displayed.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-4">Tidak ada project aktif</p>
        )}
      </div>
    </div>
  )
}

// Gantt / Timeline view
const STATUS_GANTT_COLOR = {
  HOLD: 'bg-gray-300',
  PITCHING: 'bg-blue-400',
  WAITING_PITCH_RESULT: 'bg-yellow-400',
  PREPARATION: 'bg-orange-400',
  EVENT_DAY: 'bg-purple-500',
  REPORTING: 'bg-indigo-400',
  INVOICING: 'bg-teal-400',
  DONE: 'bg-green-400',
  FAILED: 'bg-red-300',
  CANCELED: 'bg-slate-300',
}

function GanttView({ workload, dateFrom, dateTo }) {
  const [groupBy, setGroupBy] = useState('person') // 'person' | 'division'
  const [ganttFrom, setGanttFrom] = useState(dateFrom || new Date().toISOString().slice(0, 10))
  const [ganttTo, setGanttTo] = useState(dateTo || new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10))
  const [hovered, setHovered] = useState(null)
  const [selected, setSelected] = useState(null) // project yang diketuk (HP tidak punya hover)

  const startD = new Date(ganttFrom)
  const endD = new Date(new Date(ganttTo).setHours(23,59,59,999))
  const totalDays = Math.max(1, Math.ceil((endD - startD) / 86400000))

  // Collect unique projects across all users
  const allProjects = []
  const seen = new Set()
  for (const w of workload) {
    for (const p of (w.projects || [])) {
      if (!seen.has(p.id) && (p.startDate || p.endDate)) {
        seen.add(p.id)
        allProjects.push({ ...p, picName: workload.find(x => x.projects?.some(pp => pp.id === p.id && pp.isPic))?.user?.name })
      }
    }
  }

  // Build rows
  const rows = groupBy === 'person'
    ? workload.filter(w => (w.projects || []).some(p => p.startDate || p.endDate)).map(w => ({
        label: w.user.name,
        sub: w.user.jobTitle || w.user.role,
        divisi: w.user.divisi,
        projects: (w.projects || []).filter(p => p.startDate || p.endDate),
        loadScore: w.loadScore,
      }))
    : (() => {
        const byDiv = {}
        for (const w of workload) {
          const d = w.user.divisi || 'Lainnya'
          if (!byDiv[d]) byDiv[d] = { label: d, sub: 'Divisi', divisi: d, projects: [], loadScore: 0, count: 0 }
          byDiv[d].count++
          byDiv[d].loadScore += w.loadScore
          for (const p of (w.projects || [])) {
            if ((p.startDate || p.endDate) && !byDiv[d].projects.find(x => x.id === p.id)) {
              byDiv[d].projects.push(p)
            }
          }
        }
        return Object.values(byDiv).map(d => ({ ...d, loadScore: d.count > 0 ? d.loadScore / d.count : 0 }))
      })()

  function barStyle(p) {
    const ps = p.startDate ? new Date(p.startDate) : startD
    const pe = p.endDate ? new Date(new Date(p.endDate).setHours(23,59,59,999)) : endD
    const left = Math.max(0, Math.min(100, ((ps - startD) / (endD - startD)) * 100))
    const right = Math.max(0, Math.min(100, ((endD - pe) / (endD - startD)) * 100))
    const width = Math.max(1, 100 - left - right)
    return { left: `${left}%`, width: `${width}%` }
  }

  // Month tick markers
  const monthTicks = []
  const cur = new Date(startD.getFullYear(), startD.getMonth(), 1)
  while (cur <= endD) {
    const pct = ((cur - startD) / (endD - startD)) * 100
    if (pct >= 0 && pct <= 92) {
      monthTicks.push({ pct, label: cur.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }) })
    }
    cur.setMonth(cur.getMonth() + 1)
  }

  // Today marker
  const todayPct = ((new Date() - startD) / (endD - startD)) * 100
  const showToday = todayPct >= 0 && todayPct <= 100

  const selectedProject = selected ? allProjects.find(p => p.id === selected) : null
  const fmtD = d => d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '?'

  return (
    <div className="card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-bold text-gray-800 flex items-center gap-2">Timeline Project</h2>
        <div className="flex gap-1 ml-auto">
          {[{k:'person',l:'Per Orang'},{k:'division',l:'Per Divisi'}].map(g => (
            <button key={g.k} onClick={() => setGroupBy(g.k)}
              className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${groupBy === g.k ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              {g.l}
            </button>
          ))}
        </div>
        <div className="flex gap-2 text-xs items-center w-full sm:w-auto">
          <input aria-label="Timeline dari" type="date" className="input text-xs py-1 min-w-0 flex-1 sm:flex-none sm:w-auto" value={ganttFrom} onChange={e => setGanttFrom(e.target.value)} />
          <span className="text-gray-400">–</span>
          <input aria-label="Timeline sampai" type="date" className="input text-xs py-1 min-w-0 flex-1 sm:flex-none sm:w-auto" value={ganttTo} onChange={e => setGanttTo(e.target.value)} />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">Tidak ada project dengan tanggal dalam rentang ini.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="flex gap-2 sm:min-w-[600px]">
          <div className="w-20 sm:w-36 shrink-0" />
          <div className="relative flex-1 h-6 border-b border-gray-200 mb-1">
            {monthTicks.map((t, i) => (
              <div key={i} className="absolute top-0 flex flex-col items-start" style={{ left: `${t.pct}%` }}>
                <div className="h-full border-l border-dashed border-gray-200" />
                <span className="text-xs text-gray-400 pl-1 whitespace-nowrap">{t.label}</span>
              </div>
            ))}
            {showToday && (
              <div className="absolute top-0 bottom-0 border-l-2 border-red-400 border-dashed" style={{ left: `${todayPct}%` }} />
            )}
          </div>
          <div className="hidden sm:block w-8 shrink-0" />
          </div>

          <div className="space-y-1.5 sm:min-w-[600px]">
            {rows.map((row, ri) => (
              <div key={ri} className="flex items-start gap-2">
                <div className="w-20 sm:w-36 shrink-0 pt-1 min-w-0">
                  <p className="text-xs font-semibold text-gray-800 truncate">{row.label}</p>
                  <p className="text-xs text-gray-500 truncate">{row.sub}</p>
                  <span className={`sm:hidden inline-block mt-0.5 text-xs font-bold px-1.5 py-0.5 rounded ${LOAD_COLOR(row.loadScore)}`}>
                    {formatScore(row.loadScore)}
                  </span>
                </div>
                <div className="flex-1 min-w-0 relative rounded bg-gray-50 border border-gray-100" style={{ height: `${Math.max(32, row.projects.length * 24 + 4)}px` }}>
                  {showToday && (
                    <div className="absolute top-0 bottom-0 w-px bg-red-300 opacity-50 z-10" style={{ left: `${todayPct}%` }} />
                  )}
                  {row.projects.map((p, pi) => {
                    const style = barStyle(p)
                    const color = STATUS_GANTT_COLOR[p.status] || 'bg-gray-300'
                    const isHov = hovered === p.id || selected === p.id
                    return (
                      <button type="button" key={p.id}
                        onMouseEnter={() => setHovered(p.id)}
                        onMouseLeave={() => setHovered(null)}
                        onClick={() => setSelected(selected === p.id ? null : p.id)}
                        aria-label={`${p.code} ${p.name}`}
                        className={`absolute rounded-sm text-white text-xs font-medium overflow-hidden text-ellipsis whitespace-nowrap px-1 text-left leading-5 transition-all ${color} ${isHov ? 'z-20 shadow-lg ring-2 ring-brand-900 opacity-100' : 'opacity-80'}`}
                        style={{ ...style, top: `${pi * 24 + 4}px`, height: '20px' }}
                        title={`${p.code} · ${p.name}\n${p.startDate ? new Date(p.startDate).toLocaleDateString('id-ID') : '?'} → ${p.endDate ? new Date(p.endDate).toLocaleDateString('id-ID') : '?'}\nStatus: ${STATUS_LABEL[p.status] || p.status}`}
                      >
                        {p.code}
                      </button>
                    )
                  })}
                </div>
                <div className={`hidden sm:block w-8 text-center shrink-0 text-xs font-bold px-1.5 py-0.5 rounded mt-1 ${LOAD_COLOR(row.loadScore)}`}>
                  {formatScore(row.loadScore)}
                </div>
              </div>
            ))}
          </div>

          {selectedProject ? (
            <div className="mt-3 rounded-xl bg-brand-50 px-3 py-2.5 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-gray-900">{selectedProject.code} · {selectedProject.name}</p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {fmtD(selectedProject.startDate)} – {fmtD(selectedProject.endDate)} · {STATUS_LABEL[selectedProject.status] || selectedProject.status}
                  {selectedProject.picName ? ` · PIC ${selectedProject.picName}` : ''}
                </p>
                <Link href={`/projects/${selectedProject.id}`} className="text-xs font-semibold text-brand-600 hover:underline mt-1 inline-block">Buka project</Link>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Tutup detail" className="text-gray-400 hover:text-gray-600 text-sm px-1">✕</button>
            </div>
          ) : (
            <p className="mt-3 text-xs text-gray-500">Ketuk bar untuk lihat detail project.</p>
          )}

          <div className="flex flex-wrap gap-x-3 gap-y-1.5 mt-3 text-xs text-gray-500">
            {showToday && (
              <span className="flex items-center gap-1">
                <span className="w-0.5 h-3 bg-red-400 inline-block" />
                Hari ini
              </span>
            )}
            {Object.entries(STATUS_GANTT_COLOR).map(([s, c]) => (
              <span key={s} className="flex items-center gap-1">
                <span className={`w-3 h-2 rounded-sm inline-block ${c}`} />
                {STATUS_LABEL[s] || s}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
