'use client'
import React, { Suspense, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { PROJECT_SCORE_CRITERIA, KPI_BY_ROLE, resolveKpiPeriod, isScoredKpi, isScorableProject } from '@/lib/constants'
import { sortByHierarchy } from '@/lib/teamGroups'
import { canScoreKpi, canScoreProjectMember, seesAllDivisi } from '@/lib/rbac'
import ProjectBonusTab from '@/components/ProjectBonusTab'
import KpiCriteriaEditor from '@/components/KpiCriteriaEditor'
import KpiTeamBoard from '@/components/KpiTeamBoard'
import PeriodSummary, { SummaryProgress } from '@/components/PeriodSummary'
import KpiMyResultPanel from '@/components/KpiMyResultPanel'
import KpiGapSummary from '@/components/KpiGapSummary'
import clsx from 'clsx'
import * as XLSX from 'xlsx'
import LoadError from '@/components/LoadError'
import { projectLabel } from '@/lib/projectLabel'
import { endsInMonth, periodLabel } from '@/lib/projectDates'
import { todayWIBStr } from '@/lib/holidays'

const KPI_SUMMARY_ROLES = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF']
const RATER_ROLES = ['PROJECT_MANAGER', 'PRODUCER', 'STAGE_DESIGNER', 'INTERNSHIP', 'PROJECT_OFFICER', 'PRODUCTION', 'MEMBER']

// Jarak tanggal event dari hari ini (WIB), ke depan maupun ke belakang.
// 0 bila sedang berlangsung; project tanpa tanggal di paling bawah.
function daysFromToday(p, now = new Date()) {
  const day = d => Math.floor((new Date(d).getTime() + 7 * 3600000) / 86400000)
  const from = p.startDate || p.endDate
  if (!from) return Number.MAX_SAFE_INTEGER
  const today = day(now)
  const start = day(from)
  const end = Math.max(day(p.endDate || from), start)
  if (today < start) return start - today
  return today > end ? today - end : 0
}

function fmt(v) {
  return v == null ? '-' : v.toFixed(1)
}

function CheckInScoreCard({ title, data }) {
  const KPI_LABEL = { 5: 'Istimewa', 4: 'Sangat Baik', 3: 'Baik', 2: 'Cukup', 1: 'Kurang' }
  const scoreColor = (pct) => pct >= 80 ? 'text-emerald-600' : pct >= 55 ? 'text-amber-600' : 'text-red-500'
  return (
    <div className="card p-4">
      <p className="text-sm font-semibold text-ink-800 mb-3">{title}</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-lg bg-teal-50 border border-teal-100 p-3">
          <p className="text-xs text-gray-500 mb-1">Check-in Pagi (batas 08:10)</p>
          <p className={`text-2xl font-bold ${scoreColor(data.morning.pct)}`}>{data.morning.pct}%</p>
          <p className="text-xs text-gray-400 mt-0.5">KPI: {data.morning.kpiScore}/5 · {KPI_LABEL[data.morning.kpiScore]}</p>
          <div className="mt-2 text-xs text-gray-400 space-y-0.5">
            <p>Tepat waktu: {data.morning.onTime} hari</p>
            <p>Terlambat: {data.morning.late} hari (50%)</p>
            <p>Tidak hadir: {data.morning.missed} hari (0%)</p>
          </div>
        </div>
        <div className="rounded-lg bg-teal-50 border border-teal-100 p-3">
          <p className="text-xs text-gray-500 mb-1">Laporan Progress Sore (17:00–21:00)</p>
          <p className={`text-2xl font-bold ${scoreColor(data.evening.pct)}`}>{data.evening.pct}%</p>
          <p className="text-xs text-gray-400 mt-0.5">KPI: {data.evening.kpiScore}/5 · {KPI_LABEL[data.evening.kpiScore]}</p>
          <div className="mt-2 text-xs text-gray-400 space-y-0.5">
            <p>Tepat waktu: {data.evening.onTime} hari</p>
            <p>Terlambat: {data.evening.late} hari (50%)</p>
            <p>Tidak hadir: {data.evening.missed} hari (0%)</p>
          </div>
        </div>
      </div>
      <p className="text-xs text-gray-400 mt-2">Periode {data.period} · {data.workDays} hari kerja · Skor 1–5 otomatis dihitung dari riwayat check-in</p>
    </div>
  )
}

export default function ScoresPage() {
  return (
    <Suspense fallback={null}>
      <Scores />
    </Suspense>
  )
}

function Scores() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get('tab')
  const userParam = searchParams.get('userId')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [allNotes, setAllNotes] = useState(null)
  const [directors, setDirectors] = useState([])
  const [checkInTeam, setCheckInTeam] = useState(null)
  const [checkInPeriod, setCheckInPeriod] = useState(resolveKpiPeriod())
  const [myCheckIn, setMyCheckIn] = useState(null)
  const [noteForm, setNoteForm] = useState({ directorId: '', message: '' })
  const [noteSent, setNoteSent] = useState(false)
  const [myProjects, setMyProjects] = useState([])
  const [scoreProjectId, setScoreProjectId] = useState('')
  const [projectMonth, setProjectMonth] = useState(() => todayWIBStr().slice(0, 7))
  const [projectsState, setProjectsState] = useState('loading') // loading | ready | error
  const [scoreProject, setScoreProject] = useState(null)
  const [myKpi, setMyKpi] = useState([])
  const [kpiPeriod, setKpiPeriod] = useState(resolveKpiPeriod())
  const [kpiAssessments, setKpiAssessments] = useState([])
  const [kpiLoading, setKpiLoading] = useState(true)
  const [kpiExpanded, setKpiExpanded] = useState(null)
  const [kpiCriteriaMap, setKpiCriteriaMap] = useState({})
  const [team, setTeam] = useState([])
  const [teamState, setTeamState] = useState('loading') // loading | ready | error
  const [teamKpiPeriod, setTeamKpiPeriod] = useState(resolveKpiPeriod())
  const [reminding, setReminding] = useState(false)
  const [reminded, setReminded] = useState(null)
  const [myResultPeriod, setMyResultPeriod] = useState(resolveKpiPeriod())
  const [excuses, setExcuses] = useState([])
  const [excusesLoading, setExcusesLoading] = useState(false)
  const [excuseFilter, setExcuseFilter] = useState('PENDING')
  const [excuseReviewNote, setExcuseReviewNote] = useState({})
  const [excuseReviewing, setExcuseReviewing] = useState(null)
  const [disiplinOpen, setDisiplinOpen] = useState(false)
  const [ringkasanOpen, setRingkasanOpen] = useState(false)

  // Tab default: PM/Producer/Admin langsung ke "Nilai Tim"; staff lihat skor diri sendiri dulu
  // Gunakan lazy init agar konsisten saat session belum tersedia di render pertama
  const [activeTab, setActiveTab] = useState('penilaian-saya')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  // Tab awal: dari link (?tab=kpi, dipakai pengingat WA), kalau tidak ada menurut jabatan
  useEffect(() => {
    if (!session?.user?.role) return
    if (tabParam === 'kpi') { setActiveTab('kpi'); return }
    const role = session.user.role
    const defaultTab = RATER_ROLES.includes(role) || KPI_SUMMARY_ROLES.includes(role) ? 'nilai-tim' : 'penilaian-saya'
    setActiveTab(defaultTab)
  }, [session?.user?.role, tabParam, userParam])

  useEffect(() => {
    if (status !== 'authenticated' || !session) return
    setLoading(true)
    setLoadError(false)
    fetch('/api/scores/summary')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(d => setData(d))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
    setTeamState('loading')
    fetch('/api/team').then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() }).then(members => {
      const list = Array.isArray(members) ? members : []
      setDirectors(list.filter(m => ['DIRECTOR', 'OWNER'].includes(m.role) && m.id !== session.user.id))
      // Penilaian Diri paling atas, lalu tim sesuai hierarki. Owner tidak menilai diri.
      const self = list.filter(m => m.id === session.user.id && m.role !== 'OWNER')
      const others = list.filter(m => m.id !== session.user.id && canScoreKpi(session.user, m))
      setTeam([...self, ...sortByHierarchy(others)])
      setTeamState('ready')
    }).catch(() => setTeamState('error'))
    if (session.user.role === 'OWNER') {
      fetch('/api/director-notes').then(r => r.json()).then(setAllNotes)
    }
    setProjectsState('loading')
    fetch('/api/projects?light=1&dates=1').then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() }).then(data => {
      const projects = Array.isArray(data) ? data : []
      setMyProjects(projects.filter(isScorableProject).sort((a, b) => daysFromToday(a) - daysFromToday(b)))
      setProjectsState('ready')
    }).catch(() => setProjectsState('error'))
    if (!KPI_SUMMARY_ROLES.includes(session.user.role)) {
      fetch(`/api/kpi?userId=${session.user.id}`).then(r => r.json()).then(data => {
        setMyKpi(Array.isArray(data) ? data : [])
      })
    }
    // Check-in score diri sendiri
    fetch(`/api/daily-checkin/scores?period=${resolveKpiPeriod()}`).then(r => r.ok ? r.json() : null).then(setMyCheckIn)
  }, [status, session, reloadKey])

  useEffect(() => {
    if (status !== 'authenticated') return
    const isAdmin = ['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF'].includes(session?.user?.role)
    if (isAdmin) {
      fetch(`/api/daily-checkin/team?period=${checkInPeriod}`).then(r => r.ok ? r.json() : null).then(d => {
        if (!d) { setCheckInTeam(null); return }
        const viewer = session.user
        const summary = (d.summary || []).filter(s => seesAllDivisi(viewer) || s.divisi === viewer.divisi)
        setCheckInTeam({ ...d, summary: sortByHierarchy(summary) })
      })
    }
  }, [status, session, checkInPeriod])

  useEffect(() => {
    if (status === 'authenticated' && KPI_SUMMARY_ROLES.includes(session.user.role)) {
      setKpiLoading(true)
      fetch(`/api/kpi?period=${kpiPeriod}`).then(r => r.json()).then(data => {
        const viewer = session.user
        const list = Array.isArray(data) ? data : []
        setKpiAssessments(list.filter(a => seesAllDivisi(viewer) || a.user?.divisi === viewer.divisi))
        setKpiLoading(false)
      })
    }
  }, [status, session, kpiPeriod])

  useEffect(() => {
    if (!scoreProjectId) { setScoreProject(null); return }
    fetch(`/api/projects/${scoreProjectId}`).then(r => r.json()).then(setScoreProject)
  }, [scoreProjectId])

  // Fetch excuses ketika tab review-alasan aktif atau filter berubah
  useEffect(() => {
    if (activeTab !== 'review-alasan') return
    if (!['OWNER', 'DIRECTOR'].includes(session?.user?.role)) return
    setExcusesLoading(true)
    fetch(`/api/daily-checkin/excuse?status=${excuseFilter}`)
      .then(r => r.json())
      .then(d => { setExcuses(Array.isArray(d) ? d : []); setExcusesLoading(false) })
      .catch(() => setExcusesLoading(false))
  }, [activeTab, excuseFilter, session?.user?.role])

  async function reviewExcuse(checkinId, type, decision, note) {
    setExcuseReviewing(`${checkinId}_${type}`)
    const res = await fetch('/api/daily-checkin/excuse', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkinId, type, decision, note }),
    })
    if (res.ok) {
      // Refresh list
      fetch(`/api/daily-checkin/excuse?status=${excuseFilter}`)
        .then(r => r.json())
        .then(d => setExcuses(Array.isArray(d) ? d : []))
    }
    setExcuseReviewing(null)
  }

  if (status === 'authenticated' && !loading && loadError) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="card w-full max-w-md"><LoadError what="data penilaian" onRetry={() => setReloadKey(k => k + 1)} /></div>
      </div>
    )
  }

  if (status !== 'authenticated' || loading || !data) {
    return (
      <div className="fixed inset-0 bg-surface flex items-center justify-center z-50">
        <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const canSubmitNote = !['OWNER', 'DIRECTOR'].includes(session.user.role)

  const deleteNote = async (id) => {
    if (!window.confirm('Hapus catatan ini? Catatan terhapus permanen dan tidak bisa dikembalikan.')) return
    const res = await fetch(`/api/director-notes?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) { window.alert('Catatan gagal dihapus. Coba lagi.'); return }
    setData(d => ({ ...d, myNotes: (d.myNotes || []).filter(n => n.id !== id) }))
    setAllNotes(list => Array.isArray(list) ? list.filter(n => n.id !== id) : list)
  }
  const teamSorted = sortByHierarchy(data.team || [], t => t.user)
  // Hanya project divisi sendiri, plus project lintas divisi yang menugaskan dia (tim-nya tetap harus dinilai)
  const monthProjects = myProjects.filter(p => endsInMonth(p, projectMonth) && (
    seesAllDivisi(session.user) || p.division === session.user.divisi ||
    p.pic?.id === session.user.id || p.members?.some(m => m.user?.id === session.user.id)
  ))

  // Jumlah orang di project, yang boleh dinilai user ini, dan yang sudah ia nilai
  const teamProgress = (p) => {
    const people = new Map([p.pic, ...(p.members || []).map(m => m.user)].filter(Boolean).map(u => [u.id, u]))
    const targets = [...people.values()].filter(u => canScoreProjectMember(session.user, u, p))
    const rated = new Set((p.scores || []).map(s => s.userId))
    return { total: people.size, targets: targets.length, done: targets.filter(u => rated.has(u.id)).length }
  }
  // Ringkasan bulan ini: hanya project yang punya orang untuk dinilai user ini
  const ratingProgress = monthProjects.map(teamProgress).filter(x => x.targets > 0)
  const projectSegments = ratingProgress.map(x => x.done === x.targets ? 0 : x.done > 0 ? 1 : 2)
  const peopleDone = ratingProgress.reduce((n, x) => n + x.done, 0)
  const peopleTotal = ratingProgress.reduce((n, x) => n + x.targets, 0)
  const markRated = (projectId, userId) => setMyProjects(list => list.map(p =>
    p.id === projectId ? { ...p, scores: [...(p.scores || []), { userId }] } : p))

  const exportExcel = () => {
    const wb = XLSX.utils.book_new()
    const period = checkInPeriod || kpiPeriod || resolveKpiPeriod()

    // Sheet 1: Ringkasan Akumulasi
    const summaryRows = [['Nama', 'Divisi', 'Jabatan', 'Skor Per Project', 'Penilaian Performa', 'Potongan', 'Gabungan']]
    if (data?.team) {
      teamSorted.forEach(({ user, summary }) => {
        summaryRows.push([
          user.name,
          user.divisi || '',
          user.jobTitle || user.role,
          summary.overall != null ? +summary.overall.toFixed(2) : '',
          summary.kpiOverall != null ? +summary.kpiOverall.toFixed(2) : '',
          summary.deduction || 0,
          summary.combinedOverall != null ? +summary.combinedOverall.toFixed(2) : '',
        ])
      })
    }
    const ws1 = XLSX.utils.aoa_to_sheet(summaryRows)
    XLSX.utils.book_append_sheet(wb, ws1, 'Ringkasan Penilaian')

    // Sheet 2: Disiplin Check-in
    if (checkInTeam?.summary?.length > 0) {
      const checkinRows = [
        ['Nama', 'Divisi', 'Hari Kerja',
          'Pagi – Tepat Waktu', 'Pagi – Terlambat', 'Pagi – Tidak Hadir', 'Pagi – Skor (%)',
          'Sore – Tepat Waktu', 'Sore – Terlambat', 'Sore – Tidak Hadir', 'Sore – Skor (%)'],
      ]
      checkInTeam.summary
        .forEach(s => {
          checkinRows.push([
            s.userName,
            s.divisi || s.role,
            checkInTeam.workDays,
            s.morning.onTime, s.morning.late, s.morning.missed, s.morning.score,
            s.evening.onTime, s.evening.late, s.evening.missed, s.evening.score,
          ])
        })
      const ws2 = XLSX.utils.aoa_to_sheet(checkinRows)
      XLSX.utils.book_append_sheet(wb, ws2, `Disiplin ${period}`)
    }

    // Sheet 3: Detail KPI per karyawan
    if (kpiAssessments.length > 0) {
      const kpiRows = [['Nama', 'Divisi', 'Kriteria KPI', 'Skor', 'Penilai', 'Komentar', 'Terlambat Input']]
      const byUser = {}
      kpiAssessments.forEach(a => {
        if (['OWNER', 'DIRECTOR'].includes(a.user.role)) return
        if (!byUser[a.userId]) byUser[a.userId] = { user: a.user, items: [] }
        byUser[a.userId].items.push(a)
      })
      sortByHierarchy(Object.values(byUser), x => x.user).forEach(({ user, items }) => {
        items.forEach(a => {
          kpiRows.push([
            user.name,
            user.divisi || '',
            a.kpiKey || '',
            isScoredKpi(a) ? a.score : '',
            a.evaluator?.name || '',
            a.comment || '',
            a.late ? 'Ya' : 'Tidak',
          ])
        })
      })
      const ws3 = XLSX.utils.aoa_to_sheet(kpiRows)
      XLSX.utils.book_append_sheet(wb, ws3, `KPI ${period}`)
    }

    XLSX.writeFile(wb, `Akumulasi_Penilaian_${period}.xlsx`)
  }

  const sendReminders = async () => {
    setReminding(true)
    const res = await fetch('/api/kpi/remind', { method: 'POST' })
    const result = res.ok ? await res.json() : null
    setReminding(false)
    setReminded(result)
  }

  const submitNote = async (e) => {
    e.preventDefault()
    if (!noteForm.directorId || !noteForm.message.trim()) return
    await fetch('/api/director-notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(noteForm),
    })
    setNoteForm({ directorId: '', message: '' })
    setNoteSent(true)
    setTimeout(() => setNoteSent(false), 3000)
  }

  // Tabs yang tersedia sesuai role
  const canRateTeam = team.length > 0 || KPI_SUMMARY_ROLES.includes(session.user.role) || RATER_ROLES.includes(session.user.role)
  const tabs = [
    // PM/Producer/Admin/Ops → bisa nilai tim atau per project
    ...(canRateTeam
      ? [
          { key: 'nilai-tim', label: 'Nilai Tim', desc: 'Lihat penilaian anggota tim' },
          { key: 'per-project', label: 'Penilaian Project', desc: 'Nilai tim di project bulan berjalan' },
        ]
      : []),
    // Satu-satunya tempat mengisi KPI bulanan (diri sendiri dan tim)
    { key: 'kpi', label: 'Penilaian Performa', desc: 'Isi penilaian diri & KPI tim' },
    // Semua (kecuali Owner & Director yang fokus ke penilaian tim) → lihat skor diri
    ...(!['OWNER', 'DIRECTOR'].includes(session.user.role)
      ? [{ key: 'penilaian-saya', label: 'Penilaian Saya', desc: 'Skor, KPI & disiplin saya sendiri' }]
      : []),
    // Semua bisa lihat akumulasi penilaian
    { key: 'akumulasi', label: 'Akumulasi', desc: 'Nilai akhir bulanan, kuartalan, tahunan' },
    // Director bisa review alasan keterlambatan
    ...(['OWNER', 'DIRECTOR'].includes(session.user.role)
      ? [{ key: 'review-alasan', label: 'Review Alasan', desc: 'Tinjau alasan terlambat/absen tim' }]
      : []),
  ]
  // Owner punya tab Nilai Tim saja (+ Semua Catatan), tidak ada tab diri sendiri

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-6 sm:py-6 space-y-5">

        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-gray-900">Penilaian Tim</h1>
              <p className="text-sm text-gray-500">
                {RATER_ROLES.includes(session.user.role)
                  ? 'Nilai tim di project Anda & pantau kinerja anggota'
                  : KPI_SUMMARY_ROLES.includes(session.user.role)
                  ? 'Ringkasan penilaian seluruh tim'
                  : 'Penilaian project & performa'}
              </p>
            </div>
            {KPI_SUMMARY_ROLES.includes(session.user.role) && (
              <button
                onClick={exportExcel}
                className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm transition-colors"
              >
                <span>⬇</span> Export Excel
              </button>
            )}
          </div>
          {tabs.length > 1 && (
            <div className="flex gap-1 border-b border-gray-200 overflow-x-auto">
              {tabs.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={clsx(
                    'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap',
                    activeTab === tab.key
                      ? 'border-brand-500 text-brand-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ══════════════════════════════════════════════
            TAB: NILAI TIM
        ══════════════════════════════════════════════ */}
        {(activeTab === 'nilai-tim' || tabs.length === 1) && (
        <div className="space-y-5">

          {RATER_ROLES.includes(session.user.role) && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 text-sm text-emerald-700">
              <span className="font-semibold">Cara memberi penilaian:</span>{' '}
              Penilaian per project ada di tab "Penilaian Project". Penilaian bulanan ada di tab "Penilaian Performa".
            </div>
          )}

          {/* Disiplin Harian Tim (admin) */}
          {['OWNER', 'DIRECTOR', 'FINANCE', 'FINANCE_STAFF'].includes(session.user.role) && (
            <div className="card overflow-hidden">
              <button onClick={() => setDisiplinOpen(o => !o)}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
                <div>
                  <p className="text-sm font-semibold text-ink-800 text-left">Disiplin Harian Tim</p>
                  <p className="text-xs text-gray-500 text-left">Rekap check-in pagi & laporan progress sore per anggota</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input type="month" className="input w-auto text-xs py-1" value={checkInPeriod}
                    onClick={e => e.stopPropagation()}
                    onChange={e => { e.stopPropagation(); setCheckInPeriod(e.target.value) }} />
                  <svg className={`w-4 h-4 text-gray-400 transition-transform ${disiplinOpen ? 'rotate-180' : ''}`}
                    fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </button>
              {disiplinOpen && (
                <div className="px-4 pb-4 border-t border-gray-100">
                  {!checkInTeam ? (
                    <p className="text-sm text-gray-400 pt-3">Memuat data...</p>
                  ) : checkInTeam.summary.length === 0 ? (
                    <p className="text-sm text-gray-400 pt-3">Belum ada data check-in untuk periode {checkInPeriod}.</p>
                  ) : (
                    <div className="space-y-2 pt-3">
                      {checkInTeam.summary
                        .map(s => (
                        <div key={s.userId} className="rounded-lg border border-gray-100 bg-white p-3">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div>
                              <p className="text-sm font-medium text-gray-800">{s.userName}</p>
                              <p className="text-xs text-gray-400">{s.divisi || s.role} · {checkInTeam.workDays} hari kerja</p>
                            </div>
                            <div className="flex gap-3 text-right">
                              <div>
                                <p className="text-xs text-gray-400">Pagi</p>
                                <p className="text-sm font-bold text-teal-700">{s.morning.score}%</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-400">Sore</p>
                                <p className="text-sm font-bold text-teal-700">{s.evening.score}%</p>
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs text-gray-500">
                            <p>Pagi: {s.morning.onTime} tepat · {s.morning.late} terlambat · {s.morning.missed} tidak hadir</p>
                            <p>Sore: {s.evening.onTime} tepat · {s.evening.late} terlambat · {s.evening.missed} tidak hadir</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Ringkasan penilaian seluruh tim (admin) */}
          {data.team && data.team.length > 0 && (
            <div className="card overflow-hidden">
              <button onClick={() => setRingkasanOpen(o => !o)}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
                <p className="text-sm font-semibold text-ink-800">Ringkasan Penilaian Tim</p>
                <svg className={`w-4 h-4 text-gray-400 transition-transform ${ringkasanOpen ? 'rotate-180' : ''}`}
                  fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            {ringkasanOpen && (
            <div className="px-4 pb-4 border-t border-gray-100">
              <p className="text-xs text-gray-500 mt-3 mb-3">
                "Per Project" = akumulasi dari penilaian di tiap project.
                "Penilaian Performa" = akumulasi dari penilaian performa bulanan.
                "Gabungan" = rata-rata keduanya.
              </p>
              <div className="sm:hidden space-y-3">
                {teamSorted.map(({ user, summary }) => (
                  <div key={user.id} className="border border-gray-100 rounded-lg p-3">
                    <p className="font-medium text-ink-800">{user.name}</p>
                    <p className="text-xs text-gray-400 mb-2">{user.jobTitle || user.role}</p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {(data.criteria || PROJECT_SCORE_CRITERIA).map(c => (
                        <div key={c.key} className="flex justify-between gap-2">
                          <span className="text-gray-400">{c.label}</span>
                          <span className="text-gray-700 font-medium">{fmt(summary.byCriteria[c.key])}</span>
                        </div>
                      ))}
                      <div className="flex justify-between gap-2">
                        <span className="text-gray-400">Per Project (Event)</span>
                        <span className="text-gray-700 font-medium">{fmt(summary.overall)}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-gray-400">Penilaian Performa</span>
                        <span className="text-gray-700 font-medium">{fmt(summary.kpiOverall)}</span>
                      </div>
                      <div className="col-span-2 flex justify-between gap-2 pt-1 border-t border-gray-100">
                        <span className="text-gray-500 font-medium">Gabungan</span>
                        <span className="text-brand-700 font-semibold">{fmt(summary.combinedOverall)}</span>
                      </div>
                      {summary.deduction > 0 && (
                        <div className="col-span-2 text-red-600 font-semibold">
                          Potongan: -{summary.deduction} ({summary.delayedCount} catatan, {summary.lateUpdateCount} terlambat)
                        </div>
                      )}
                    </div>
                    {summary.byProject && summary.byProject.length > 0 && (
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer text-brand-700 font-medium">Detail per project ({summary.byProject.length})</summary>
                        <div className="mt-2 space-y-1.5">
                          {summary.byProject.map(bp => (
                            <div key={bp.project?.id || Math.random()} className="bg-gray-50 rounded-lg p-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-gray-700 font-medium truncate">{bp.project ? projectLabel(bp.project) : 'Tanpa project'}</span>
                                <span className="font-semibold text-brand-700 shrink-0">{fmt(bp.overall)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                ))}
              </div>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-400 text-xs">
                      <th className="pb-2 pr-2">Nama</th>
                      {(data.criteria || PROJECT_SCORE_CRITERIA).map(c => (
                        <th key={c.key} className="pb-2 px-2 text-center">{c.label}</th>
                      ))}
                      <th className="pb-2 px-2 text-center">Per Project</th>
                      <th className="pb-2 px-2 text-center">Penilaian Performa</th>
                      <th className="pb-2 px-2 text-center">Potongan</th>
                      <th className="pb-2 pl-2 text-center">Gabungan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teamSorted.map(({ user, summary }) => (
                      <React.Fragment key={user.id}>
                      <tr className="border-t border-gray-100">
                        <td className="py-2 pr-2">
                          <p className="font-medium text-ink-800">{user.name}</p>
                          <p className="text-xs text-gray-400">{user.jobTitle || user.role}</p>
                        </td>
                        {(data.criteria || PROJECT_SCORE_CRITERIA).map(c => (
                          <td key={c.key} className="py-2 px-2 text-center text-gray-700">{fmt(summary.byCriteria[c.key])}</td>
                        ))}
                        <td className="py-2 px-2 text-center text-gray-700">{fmt(summary.overall)}</td>
                        <td className="py-2 px-2 text-center text-gray-700">{fmt(summary.kpiOverall)}</td>
                        <td className="py-2 px-2 text-center">
                          {summary.deduction > 0 ? (
                            <span className="text-xs text-red-600 font-semibold">
                              -{summary.deduction} ({summary.delayedCount} catatan)
                            </span>
                          ) : <span className="text-xs text-gray-300">-</span>}
                        </td>
                        <td className="py-2 pl-2 text-center font-semibold text-brand-700">{fmt(summary.combinedOverall)}</td>
                      </tr>
                      {summary.byProject && summary.byProject.length > 0 && (
                        <tr key={`${user.id}-detail`} className="border-t border-gray-50">
                          <td colSpan={(data.criteria || PROJECT_SCORE_CRITERIA).length + 5} className="pb-2 px-2">
                            <details className="text-xs">
                              <summary className="cursor-pointer text-brand-700 font-medium">Detail per project ({summary.byProject.length})</summary>
                              <div className="mt-2 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {summary.byProject.map(bp => (
                                  <div key={bp.project?.id || Math.random()} className="bg-gray-50 rounded-lg p-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-gray-700 font-medium truncate">{bp.project ? projectLabel(bp.project) : 'Tanpa project'}</span>
                                      <span className="font-semibold text-brand-700 shrink-0">{fmt(bp.overall)}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </details>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            )}
            </div>
          )}

          {/* Detail KPI bulanan (OWNER/DIRECTOR/FINANCE) */}
          {KPI_SUMMARY_ROLES.includes(session.user.role) && (() => {
            const byUser = {}
            const scored = kpiAssessments.filter(isScoredKpi)
            scored.forEach(a => {
              if (['OWNER', 'DIRECTOR'].includes(a.user.role)) return
              if (!byUser[a.userId]) byUser[a.userId] = { user: a.user, items: [] }
              byUser[a.userId].items.push(a)
            })
            const users = sortByHierarchy(Object.values(byUser), x => x.user)
            const byEvaluator = {}
            scored.forEach(a => {
              if (!byEvaluator[a.evaluatorId]) byEvaluator[a.evaluatorId] = { evaluator: a.evaluator, total: 0, late: 0 }
              byEvaluator[a.evaluatorId].total += 1
              if (a.late) byEvaluator[a.evaluatorId].late += 1
            })
            const evaluators = Object.values(byEvaluator).filter(e => e.late > 0)
            return (
              <div className="card p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 pb-2 border-b border-gray-100">
                  <div>
                    <p className="text-sm font-semibold text-ink-800">Detail Penilaian Performa</p>
                    <p className="text-xs text-gray-500">Rincian penilaian KPI per anggota tim</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="month" className="input w-auto" value={kpiPeriod} onChange={e => setKpiPeriod(e.target.value)} />
                    <button onClick={sendReminders} disabled={reminding} className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap">
                      {reminding ? 'Mengirim...' : 'Reminder Belum Isi'}
                    </button>
                  </div>
                </div>
                {reminded && (
                  <p className="text-xs text-gray-500 mb-2">
                    {reminded.remindedCount === 0
                      ? 'Semua penilai sudah mengisi KPI periode ini.'
                      : `Reminder dikirim ke ${reminded.remindedCount} penilai yang belum mengisi.`}
                  </p>
                )}
                {evaluators.length > 0 && (
                  <div className="mb-3 p-3 rounded-lg border-l-4 border-red-400 bg-red-50">
                    <p className="text-sm font-semibold text-red-600 mb-1">Ketepatan Pengisian KPI</p>
                    <ul className="text-sm text-gray-700 space-y-0.5">
                      {evaluators.map(e => (
                        <li key={e.evaluator?.id}>{e.evaluator?.name} · {e.late} dari {e.total} penilaian terlambat</li>
                      ))}
                    </ul>
                  </div>
                )}
                {kpiLoading && <p className="text-sm text-gray-400 text-center py-8">Memuat...</p>}
                {!kpiLoading && users.length === 0 && (
                  <p className="text-sm text-gray-400 text-center py-8">Belum ada penilaian KPI untuk periode ini</p>
                )}
                <div className="space-y-3">
                  {users.map(({ user, items }) => {
                    const overall = items.reduce((s, a) => s + a.score, 0) / items.length
                    const kpiDefs = kpiCriteriaMap[user.id] || KPI_BY_ROLE[user.role] || []
                    const isOpen = kpiExpanded === user.id
                    return (
                      <div key={user.id} className="border border-gray-100 rounded-lg p-3 hover:shadow-sm transition-all">
                        <button onClick={() => setKpiExpanded(isOpen ? null : user.id)} className="w-full flex items-center justify-between gap-3 text-left">
                          <div>
                            <p className="text-sm font-semibold text-gray-900">{user.name}</p>
                            <p className="text-xs text-gray-500">{user.jobTitle || user.role} · Divisi {user.divisi}</p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <p className="text-lg font-bold text-brand-700">{overall.toFixed(1)}</p>
                              <p className="text-xs text-gray-400">{items.length} penilaian</p>
                            </div>
                            <span className="text-gray-400">{isOpen ? '▲' : '▼'}</span>
                          </div>
                        </button>
                        {isOpen && (
                          <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
                            <KpiCriteriaEditor role={user.role} division={user.divisi} session={session} onChange={list => setKpiCriteriaMap(m => ({ ...m, [user.id]: list }))} />
                            {kpiDefs.map(def => {
                              const rows = items.filter(a => a.kpiKey === def.key)
                              if (rows.length === 0) return null
                              const avg = rows.reduce((s, a) => s + a.score, 0) / rows.length
                              return (
                                <div key={def.key} className="text-sm">
                                  <div className="flex items-center justify-between">
                                    <p className="text-gray-700">{def.label}</p>
                                    <span className="font-semibold text-brand-700">{avg.toFixed(1)}</span>
                                  </div>
                                  <div className="mt-1 space-y-1">
                                    {rows.map(r => (
                                      <p key={r.id} className="text-xs text-gray-400 pl-3">
                                        {r.evaluator?.name}: <span className="font-medium text-gray-600">{r.score}</span>
                                        {r.comment && <> · {r.comment}</>}
                                        {r.late && <span className="ml-2 px-1.5 py-0.5 rounded bg-red-100 text-red-600 text-xs font-medium">Telat input</span>}
                                      </p>
                                    ))}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          {/* Analisis Gap (Director/Owner only) */}
          {KPI_SUMMARY_ROLES.includes(session.user.role) && (
            <div className="card p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 pb-2 border-b border-gray-100">
                <div>
                  <p className="text-sm font-semibold text-ink-800">Analisis Gap · Self vs Atasan</p>
                  <p className="text-xs text-gray-500">Identifikasi ketidakselarasan penilaian diri dan supervisor per anggota tim</p>
                </div>
                <input
                  type="month"
                  className="input w-auto"
                  value={kpiPeriod}
                  onChange={e => setKpiPeriod(e.target.value)}
                />
              </div>
              <KpiGapSummary session={session} period={kpiPeriod} />
            </div>
          )}

          {/* Catatan dari tim untuk direktur */}
          {['DIRECTOR', 'OWNER'].includes(session.user.role) && (
            <div className="card p-4">
              <p className="text-sm font-semibold text-ink-800 mb-2">Catatan dari Tim (Anonim)</p>
              {(!data.myNotes || data.myNotes.length === 0) ? (
                <p className="text-sm text-gray-400">Belum ada catatan.</p>
              ) : (
                <ul className="space-y-2">
                  {data.myNotes.map(n => (
                    <li key={n.id} className="text-sm bg-gray-50 rounded-lg p-2.5 text-gray-700 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {n.message}
                        <p className="text-xs text-gray-400 mt-1">{new Date(n.createdAt).toLocaleDateString('id-ID')}</p>
                      </div>
                      <button onClick={() => deleteNote(n.id)} className="shrink-0 text-xs font-semibold text-red-600 hover:text-red-700 px-2 py-1">Hapus</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Owner: semua catatan dengan nama pengirim */}
          {allNotes && (
            <div className="card p-4">
              <p className="text-sm font-semibold text-ink-800 mb-2">Semua Catatan Tim untuk Direktur</p>
              {allNotes.length === 0 ? (
                <p className="text-sm text-gray-400">Belum ada catatan.</p>
              ) : (
                <ul className="space-y-2">
                  {allNotes.map(n => (
                    <li key={n.id} className="text-sm bg-gray-50 rounded-lg p-2.5 text-gray-700 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-gray-500 mb-1">Untuk <strong>{n.director?.name}</strong> dari <strong>{n.author?.name}</strong> ({n.author?.jobTitle})</p>
                        {n.message}
                        <p className="text-xs text-gray-400 mt-1">{new Date(n.createdAt).toLocaleDateString('id-ID')}</p>
                      </div>
                      <button onClick={() => deleteNote(n.id)} className="shrink-0 text-xs font-semibold text-red-600 hover:text-red-700 px-2 py-1">Hapus</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

        </div>
        )}

        {/* TAB: PENILAIAN PROJECT */}
        {activeTab === 'per-project' && (
          <div className="space-y-6">
          <PeriodSummary id="project-bulan" label="Bulan event" period={projectMonth}
            onPeriodChange={month => { setProjectMonth(month); setScoreProjectId('') }}>
            {projectsState === 'error' ? (
              <p className="text-sm text-amber-300">Penilaian bulan ini belum bisa dimuat.</p>
            ) : projectsState === 'loading' ? (
              <p className="text-sm text-brand-200">Memuat penilaian bulan ini...</p>
            ) : ratingProgress.length === 0 ? (
              <p className="text-sm text-brand-200">Tidak ada yang perlu Anda nilai di bulan ini.</p>
            ) : (
              <SummaryProgress
                done={projectSegments.filter(s => s === 0).length}
                total={ratingProgress.length}
                unit="project selesai dinilai"
                segments={projectSegments}
                note={`${projectSegments.filter(s => s === 1).length} baru sebagian · ${projectSegments.filter(s => s === 2).length} belum dimulai · ${peopleDone} dari ${peopleTotal} penilaian anggota terisi`}
              />
            )}
          </PeriodSummary>
          <div className="card p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold text-ink-800">Penilaian Project</p>
              <p className="text-xs text-gray-500 mt-0.5">Pilih project → nilai anggota tim yang terlibat. Event dinilai di bulan selesainya. Penilaian bersifat anonim untuk penerima.</p>
            </div>
            {projectsState === 'error' ? (
              <LoadError what="daftar project" onRetry={() => setReloadKey(k => k + 1)} />
            ) : projectsState === 'loading' ? (
              <p className="text-sm text-gray-500">Memuat daftar project...</p>
            ) : monthProjects.length === 0 ? (
              <p className="text-sm text-gray-500">Tidak ada project yang bisa dinilai di bulan ini.</p>
            ) : (
              <ul className="space-y-2">
                {monthProjects.map(p => {
                  const open = scoreProjectId === p.id
                  const progress = teamProgress(p)
                  return (
                    <li key={p.id} className="rounded-lg border border-gray-100">
                      <button type="button" aria-expanded={open} onClick={() => setScoreProjectId(open ? '' : p.id)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-3 text-left hover:bg-gray-50 transition-colors">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-ink-800">{projectLabel(p)}</span>
                          <span className="flex flex-wrap gap-x-2 text-xs text-gray-500 mt-0.5">
                            <span>{periodLabel(p)}</span>
                            <span aria-hidden="true">|</span>
                            <span>Tim terlibat: {progress.total} orang</span>
                            <span aria-hidden="true">|</span>
                            <span className={progress.targets > 0 && progress.done === progress.targets ? 'text-emerald-700 font-medium' : ''}>
                              {progress.targets > 0 ? `Sudah dinilai ${progress.done} dari ${progress.targets}` : 'Tidak ada yang perlu Anda nilai'}
                            </span>
                          </span>
                        </span>
                        <span className="text-xs text-gray-400 shrink-0">{open ? '▲' : '▼'}</span>
                      </button>
                      {open && (
                        <div className="px-3 pb-3 pt-3 border-t border-gray-100">
                          {scoreProject?.id === p.id
                            ? <ProjectBonusTab key={p.id} project={scoreProject} session={session} onSaved={userId => markRated(p.id, userId)} />
                            : <p className="text-sm text-gray-500">Memuat...</p>}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          </div>
        )}

        {/* TAB: PENILAIAN PERFORMA */}
        {activeTab === 'kpi' && (
          teamState === 'error' ? (
            <div className="card"><LoadError what="daftar tim" onRetry={() => setReloadKey(k => k + 1)} /></div>
          ) : teamState === 'loading' ? (
            <p className="text-center py-12 text-gray-500 text-sm">Memuat daftar tim...</p>
          ) : team.length === 0 ? (
            <p className="card px-5 py-8 text-sm text-gray-600">Tidak ada orang yang perlu kamu nilai.</p>
          ) : (
            <KpiTeamBoard
              key={userParam}
              team={team}
              session={session}
              period={teamKpiPeriod}
              onPeriodChange={setTeamKpiPeriod}
              initialUserId={userParam}
            />
          )
        )}

        {/* ══════════════════════════════════════════════
            TAB: PENILAIAN SAYA
        ══════════════════════════════════════════════ */}
        {activeTab === 'penilaian-saya' && !['OWNER', 'DIRECTOR'].includes(session.user.role) && (
        <div className="space-y-5">

          {data.mine.count === 0 ? (
            <div className="card px-4 py-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="text-sm font-semibold text-ink-800">Penilaian Saya (Per Project)</p>
              <p className="text-xs text-gray-500">Belum ada penilaian dari tim. Identitas penilai selalu dirahasiakan.</p>
            </div>
          ) : (
            <div className="card p-4">
              <p className="text-sm font-semibold text-ink-800 mb-3">Penilaian Saya (Per Project)</p>
              <div className="grid sm:grid-cols-3 gap-3 mb-2">
                {(data.criteria || PROJECT_SCORE_CRITERIA).map(c => (
                  <div key={c.key} className="bg-brand-50 rounded-lg p-3">
                    <p className="text-xs text-gray-500 mb-1">{c.label}</p>
                    <p className="text-lg font-bold text-brand-700">{fmt(data.mine.byCriteria[c.key])}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-400">Rata-rata: <span className="font-semibold text-ink-800">{fmt(data.mine.overall)}</span> dari {data.mine.count} penilaian · Identitas penilai dirahasiakan</p>
            </div>
          )}

          {/* KPI Gap — self vs supervisor */}
          {!KPI_SUMMARY_ROLES.includes(session.user.role) && (
            <div className="card p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <p className="text-sm font-semibold text-ink-800">Penilaian Performa Saya</p>
                  <p className="text-xs text-gray-500 mt-0.5">Perbandingan penilaian diri & atasan per kriteria</p>
                </div>
                <input
                  type="month"
                  className="input w-auto text-sm"
                  value={myResultPeriod}
                  onChange={e => setMyResultPeriod(e.target.value)}
                />
              </div>
              <KpiMyResultPanel session={session} period={myResultPeriod} onSelfAssess={() => setActiveTab('kpi')} />
            </div>
          )}

          {!KPI_SUMMARY_ROLES.includes(session.user.role) && myCheckIn && (
            <CheckInScoreCard title="Disiplin Harian Saya" data={myCheckIn} />
          )}

          {/* Kirim catatan ke direktur — hanya di tab Penilaian Saya */}
          {canSubmitNote && directors.length > 0 && (
            <div className="card p-4">
              <p className="text-sm font-semibold text-ink-800 mb-1">Sampaikan Catatan ke Direktur</p>
              <p className="text-xs text-gray-500 mb-3">Identitas Anda dirahasiakan dari direktur penerima.</p>
              <form onSubmit={submitNote} className="space-y-2">
                <select className="select" value={noteForm.directorId} onChange={e => setNoteForm(f => ({ ...f, directorId: e.target.value }))} required>
                  <option value="">Pilih direktur tujuan</option>
                  {directors.map(d => <option key={d.id} value={d.id}>{d.name} · {d.jobTitle || d.role}</option>)}
                </select>
                <textarea className="input" rows={3} placeholder="Tulis catatan Anda..." value={noteForm.message} onChange={e => setNoteForm(f => ({ ...f, message: e.target.value }))} required />
                <button type="submit" className="btn-primary">Kirim Catatan</button>
                {noteSent && <span className="ml-2 text-xs text-green-600">Catatan terkirim.</span>}
              </form>
            </div>
          )}
        </div>
        )}

        {/* ══════════════════════════════════════════════
            TAB: AKUMULASI
        ══════════════════════════════════════════════ */}
        {activeTab === 'akumulasi' && (
          <AkumulasiTab userId={session.user.id} isOwner={session.user.role === 'OWNER'} canHrdEvaluate={session.user.canHrdEvaluate} />
        )}

        {/* Tab Review Alasan (Director/Owner) */}
        {activeTab === 'review-alasan' && ['OWNER', 'DIRECTOR'].includes(session.user.role) && (
          <div className="space-y-4">
            <div className="card p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-bold text-gray-900">Review Alasan Keterlambatan</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Tinjau dan berikan keputusan atas alasan keterlambatan/absen tim</p>
                </div>
                <div className="grid grid-cols-4 gap-1 w-full sm:w-auto sm:flex sm:shrink-0">
                  {['PENDING', 'APPROVED', 'REJECTED', 'all'].map(s => (
                    <button key={s} onClick={() => setExcuseFilter(s)}
                      className={`min-w-0 px-1 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${excuseFilter === s ? 'bg-brand text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                      {s === 'PENDING' ? 'Pending' : s === 'APPROVED' ? '✓ Diterima' : s === 'REJECTED' ? '✗ Ditolak' : 'Semua'}
                    </button>
                  ))}
                </div>
              </div>

              {excusesLoading ? (
                <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" /></div>
              ) : excuses.length === 0 ? (
                <div className="text-center py-8 text-gray-400 text-sm">Tidak ada alasan {excuseFilter === 'PENDING' ? 'yang menunggu review' : excuseFilter === 'all' ? '' : excuseFilter === 'APPROVED' ? 'yang diterima' : 'yang ditolak'}</div>
              ) : (
                <div className="space-y-3">
                  {excuses.map(c => {
                    const items = []
                    if (c.morningReason) items.push({ type: 'morning', reason: c.morningReason, status: c.morningReasonStatus, reviewer: c.morningReasonReviewer, note: c.morningReasonNote, reviewedAt: c.morningReasonReviewedAt })
                    if (c.eveningReason) items.push({ type: 'evening', reason: c.eveningReason, status: c.eveningReasonStatus, reviewer: c.eveningReasonReviewer, note: c.eveningReasonNote, reviewedAt: c.eveningReasonReviewedAt })
                    return items.map(item => {
                      const key = `${c.id}_${item.type}`
                      const isReviewing = excuseReviewing === key
                      return (
                        <div key={key} className={`rounded-xl border p-4 space-y-3 ${
                          item.status === 'APPROVED' ? 'border-green-200 bg-green-50'
                          : item.status === 'REJECTED' ? 'border-red-100 bg-red-50'
                          : 'border-amber-200 bg-amber-50'
                        }`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-gray-900">{c.user?.name}</span>
                                <span className="text-xs text-gray-500">{c.user?.divisi}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${item.type === 'morning' ? 'bg-brand-100 text-brand-700' : 'bg-blue-100 text-blue-700'}`}>
                                  {item.type === 'morning' ? 'Pagi' : 'Sore'}
                                </span>
                                <span className="text-xs text-gray-400">{c.date}</span>
                              </div>
                              <p className="text-sm text-gray-700 mt-2 leading-relaxed">{item.reason}</p>
                            </div>
                            <span className={`shrink-0 text-xs px-2 py-1 rounded-lg font-semibold ${
                              item.status === 'APPROVED' ? 'bg-green-100 text-green-700'
                              : item.status === 'REJECTED' ? 'bg-red-100 text-red-700'
                              : 'bg-yellow-100 text-yellow-700'
                            }`}>
                              {item.status === 'APPROVED' ? '✓ Diterima' : item.status === 'REJECTED' ? '✗ Ditolak' : 'Pending'}
                            </span>
                          </div>

                          {item.status === 'APPROVED' || item.status === 'REJECTED' ? (
                            <div className="text-xs text-gray-500">
                              Diputuskan oleh <span className="font-semibold">{item.reviewer?.name}</span>
                              {item.reviewedAt ? ` pada ${new Date(item.reviewedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                              {item.note && <span> · Catatan: "{item.note}"</span>}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <input
                                value={excuseReviewNote[key] || ''}
                                onChange={e => setExcuseReviewNote(prev => ({ ...prev, [key]: e.target.value }))}
                                placeholder="Catatan (opsional)..."
                                className="w-full rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
                              />
                              <div className="flex gap-2">
                                <button
                                  disabled={isReviewing}
                                  onClick={() => reviewExcuse(c.id, item.type, 'APPROVED', excuseReviewNote[key])}
                                  className="px-4 py-1.5 rounded-lg bg-green-700 text-white text-sm font-bold hover:bg-green-800 disabled:opacity-50 transition-colors">
                                  {isReviewing ? '...' : '✓ Terima'}
                                </button>
                                <button
                                  disabled={isReviewing}
                                  onClick={() => reviewExcuse(c.id, item.type, 'REJECTED', excuseReviewNote[key])}
                                  className="px-4 py-1.5 rounded-lg bg-red-600 text-white text-sm font-bold hover:bg-red-700 disabled:opacity-50 transition-colors">
                                  {isReviewing ? '...' : '✗ Tolak'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  )
}

// Akumulasi Tab
function AkumulasiTab({ userId, isOwner, canHrdEvaluate }) {
  const today = new Date()
  const [viewType, setViewType] = useState('monthly') // monthly | quarterly | yearly
  const [period, setPeriod] = useState(() => {
    const y = today.getFullYear(), m = today.getMonth() + 1
    return `${y}-${String(m).padStart(2, '0')}`
  })
  const [viewUserId, setViewUserId] = useState(userId)
  const [team, setTeam] = useState([])
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (isOwner || canHrdEvaluate) {
      fetch('/api/team').then(r => r.json()).then(data => {
        if (Array.isArray(data)) setTeam(data.filter(u => u.role !== 'OWNER'))
      })
    }
  }, [isOwner, canHrdEvaluate])

  useEffect(() => {
    setLoading(true)
    fetch(`/api/hrd/accumulation?userId=${viewUserId}&period=${period}&type=${viewType}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { setResult(data); setLoading(false) })
      .catch(() => setLoading(false))
  }, [viewUserId, period, viewType])

  const periodOptions = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1)
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const label = d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
    return { val, label }
  })

  const scoreColor = (s) => s == null ? 'text-gray-400' : s >= 4 ? 'text-green-600' : s >= 3 ? 'text-amber-600' : 'text-red-500'
  const scoreLabel = (s) => s == null ? '-' : s >= 4.5 ? 'Istimewa' : s >= 3.5 ? 'Sangat Baik' : s >= 2.5 ? 'Baik' : s >= 1.5 ? 'Cukup' : 'Kurang'

  return (
    <div className="space-y-4">
      <div className="card p-3 flex flex-wrap gap-3 items-center">
        <div className="flex gap-1">
          {[['monthly', 'Per Bulan'], ['quarterly', 'Per 3 Bulan'], ['yearly', 'Per Tahun']].map(([v, l]) => (
            <button key={v} onClick={() => setViewType(v)}
              className={`text-xs px-3 py-1 rounded-full border transition-colors ${viewType === v ? 'bg-orange-700 text-white border-orange-500' : 'border-gray-200 text-gray-600 hover:border-orange-300'}`}>
              {l}
            </button>
          ))}
        </div>
        <select className="border border-gray-200 rounded px-2 py-1 text-sm"
          value={period} onChange={e => setPeriod(e.target.value)}>
          {periodOptions.map(o => <option key={o.val} value={o.val}>{o.label}</option>)}
        </select>
        {(isOwner || canHrdEvaluate) && team.length > 0 && (
          <select className="border border-gray-200 rounded px-2 py-1 text-sm"
            value={viewUserId} onChange={e => setViewUserId(e.target.value)}>
            <option value={userId}>Saya</option>
            {team.sort((a, b) => a.name.localeCompare(b.name)).map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        )}
      </div>

      {loading && <div className="text-center py-8 text-gray-400 text-sm">Menghitung...</div>}

      {!loading && !result && (
        <div className="card p-6 text-center text-gray-400 text-sm">
          Belum ada data penilaian untuk periode ini
        </div>
      )}

      {!loading && result && (
        <>
          <div className="card p-5">
            <div className="text-center mb-4">
              <p className="text-xs text-gray-500 mb-1">Nilai Akhir Tertimbang</p>
              <p className={`text-5xl font-bold ${scoreColor(result.finalScore)}`}>
                {result.finalScore != null ? result.finalScore.toFixed(2) : '-'}
              </p>
              <p className={`text-sm font-medium mt-1 ${scoreColor(result.finalScore)}`}>
                {scoreLabel(result.finalScore)}
              </p>
              <p className="text-xs text-gray-400 mt-1">{result.periodLabel}</p>
            </div>

            <div className="space-y-2">
              {[
                { label: 'KPI', score: result.components?.kpi, weight: result.weights?.kpi },
                { label: 'Absensi', score: result.components?.attendance, weight: result.weights?.attendance },
                { label: 'Sharing Session', score: result.components?.sharing, weight: result.weights?.sharing },
                { label: 'Attitude / Kedisiplinan', score: result.components?.attitude, weight: result.weights?.attitude },
                { label: 'Skill Development', score: result.components?.skill, weight: result.weights?.skill },
              ].map(({ label, score, weight }) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-36 shrink-0">{label}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${score >= 4 ? 'bg-green-400' : score >= 3 ? 'bg-amber-400' : score != null ? 'bg-red-400' : 'bg-gray-200'}`}
                      style={{ width: score != null ? `${(score / 5) * 100}%` : '0%' }} />
                  </div>
                  <span className={`text-xs font-semibold w-10 text-right ${scoreColor(score)}`}>
                    {score != null ? score.toFixed(2) : '-'}
                  </span>
                  <span className="text-xs text-gray-400 w-10 text-right">{weight != null ? `${weight}%` : ''}</span>
                </div>
              ))}
            </div>
          </div>

          {result.notes?.length > 0 && (
            <div className="card p-4 space-y-2">
              <p className="text-xs font-semibold text-gray-600">Catatan HRD</p>
              {result.notes.map((n, i) => (
                <div key={i} className="text-xs text-gray-600 border-l-2 border-orange-200 pl-3 py-1">{n}</div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
