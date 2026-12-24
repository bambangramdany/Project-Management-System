'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Link from 'next/link'
import LoadError from '@/components/LoadError'
import { sortByHierarchy } from '@/lib/teamGroups'
import { seesAllDivisi } from '@/lib/rbac'
import { canOpenAttitude, canEvaluateAttitude } from '@/lib/attitudeAccess'

const VIEWER_ROLES = ['OWNER', 'DIRECTOR', 'FINANCE', 'PROJECT_MANAGER', 'PRODUCER']

const DIVISI_LABEL = {
  EVENT:        'Event Organizer',
  CREATIVE:     'Creative',
  PH:           'Production House',
  FINANCE_HRGA: 'Finance & HRGA',
}

const ROLE_LABEL = {
  PROJECT_MANAGER: 'Project Manager',
  PRODUCTION:      'Production',
  PROJECT_OFFICER: 'Project Officer',
  CREATIVE_LEAD:   'Creative Lead',
  GRAPHIC_DESIGNER:'Graphic Designer',
  STAGE_DESIGNER:  'Stage Designer',
  MOTION_GRAPHICS: 'Motion Graphics/Multimedia Designer',
  CONTENT_CREATOR: 'Content Creator',
  INTERNSHIP:      'Magang',
  MEMBER:          'Staff',
  DIRECTOR:        'Direktur',
  FINANCE:         'Finance',
  FINANCE_STAFF:   'Finance Staff',
  PRODUCER:        'Producer',
  EDITOR:          'Editor',
}

const LOW_RATE = 60
const rateText = v => (v < LOW_RATE ? 'text-red-700' : 'text-ink')
const rateBar  = v => (v < LOW_RATE ? 'bg-red-600' : 'bg-brand')

// Kolom tabel di layar lebar; dipakai judul kolom dan tiap baris supaya sejajar.
const COLS = 'lg:grid lg:grid-cols-[minmax(150px,1fr)_130px_130px_56px_56px_230px_44px] lg:gap-4 lg:items-center'

// Rincian total skor per komponen. Rumusnya sama dengan /api/reports/team-performance:
// komponen yang belum dinilai dihitung 0, jadi "max" turun sebesar bobotnya.
function scoreParts(u, w) {
  const fromFive = v => (v === null ? null : (v / 5) * 100)
  const parts = [
    { key: 'kpi',     label: 'KPI',     weight: w.kpiWeight,        pct: fromFive(u.kpiAvg),           color: 'bg-ink' },
    { key: 'absensi', label: 'Absensi', weight: w.attendanceWeight, pct: u.checkInRate,                color: 'bg-brand-500' },
    { key: 'sharing', label: 'Sharing', weight: w.sharingWeight,    pct: u.sharingCount >= 1 ? 100 : 50, color: 'bg-brand-300' },
    { key: 'sikap',   label: 'Sikap',   weight: w.attitudeWeight,   pct: fromFive(u.attitudeScore),    color: 'bg-brand-400' },
    { key: 'skill',   label: 'Skill',   weight: w.skillWeight,      pct: fromFive(u.skillScore),       color: 'bg-brand-200' },
  ].map(p => ({ ...p, points: p.pct === null ? 0 : (p.pct * p.weight) / 100 }))
  const max = parts.reduce((s, p) => s + (p.pct === null ? 0 : p.weight), 0)
  const missing = parts.reduce((s, p) => s + (p.pct === null ? p.weight : 0), 0)
  return { parts, max, missing }
}

function ScoreBar({ score }) {
  return (
    <span aria-hidden="true" className="flex gap-0.5 h-2 rounded-full overflow-hidden bg-gray-100">
      {score.parts.map(p => p.points > 0 && (
        <span key={p.key} className={p.color} style={{ width: `${p.points}%` }} />
      ))}
      {score.missing > 0 && (
        <span className="ml-auto" style={{ width: `${score.missing}%`, background: 'repeating-linear-gradient(135deg,#E9B96E 0 3px,#FFF6E5 3px 6px)' }} />
      )}
    </span>
  )
}

function RateMeter({ value, count, days }) {
  return (
    <span className="block">
      <span className="flex items-baseline gap-2">
        <span className={`text-base font-bold tabular-nums ${rateText(value)}`}>{value}%</span>
        <span className="text-xs text-gray-500">{days > 0 ? `${count}/${days} hari` : 'cuti'}</span>
      </span>
      <span aria-hidden="true" className="block h-1 rounded-full bg-gray-100 overflow-hidden mt-1.5">
        <span className={`block h-full ${rateBar(value)}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </span>
    </span>
  )
}

function Chevron({ open }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      className={`shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

function DetailItem({ label, dot, value, note }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-xs text-gray-500">
        {dot && <span aria-hidden="true" className={`w-2 h-2 rounded-sm ${dot}`} />}
        {label}
      </p>
      <p className="text-base font-extrabold text-ink tabular-nums mt-1">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{note}</p>
    </div>
  )
}

function UserDetail({ user, score, canSeeHistory }) {
  const note = {
    kpi:     user.kpiAvg === null ? 'Belum ada nilai' : `Nilai ${user.kpiAvg.toFixed(1)} dari 5 (${user.kpiCount} item)`,
    absensi: `Check-in pagi ${user.morningCount} dari ${user.activeDays} hari`,
    sharing: user.sharingCount >= 1 ? `${user.sharingCount} sesi` : '0 sesi, dihitung setengah',
    sikap:   user.attitudeScore === null ? 'Belum diisi' : `Nilai ${user.attitudeScore.toFixed(1)} dari 5`,
    skill:   user.skillScore === null ? 'Belum diisi' : `Nilai ${user.skillScore.toFixed(1)} dari 5`,
  }
  return (
    <div className="px-4 lg:px-5 pt-1 pb-4 bg-brand-50">
      {/* Tanpa total skor (mis. KPI sendiri masih terkunci) rincian poin tidak ditampilkan */}
      {user.totalScore !== null && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 py-2">
          {score.parts.map(p => (
            <DetailItem key={p.key} label={`${p.label} (${p.weight}%)`} dot={p.color} note={note[p.key]}
              value={p.pct === null ? 'Belum dinilai' : `${p.points.toFixed(1)} poin`} />
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 py-2 border-t border-brand-100">
        <DetailItem label="Update tugas" value={`${user.uniqueUpdateDays} hari`} note="Hari aktif" />
        <DetailItem label="Laporan sore" value={`${user.eveningCount} kali`} note="Bulan ini" />
        <DetailItem label="Tepat waktu" value={user.onTimeRate === null ? '-' : `${user.onTimeRate}%`} note="Info saja, tidak masuk skor" />
      </div>
      {canSeeHistory && (
        <Link href={`/reports/riwayat-kerja?userId=${user.id}`}
          className="inline-flex items-center min-h-[44px] text-xs font-bold text-brand-700 underline underline-offset-2">
          Lihat riwayat kerja {user.name}
        </Link>
      )}
    </div>
  )
}

function UserRow({ user, weights, expanded, onToggle, canSeeHistory }) {
  const score = scoreParts(user, weights)
  const role = user.jobTitle || ROLE_LABEL[user.role] || user.role
  const hasTotal = user.totalScore !== null
  const five = v => (v === null
    ? <span className="text-xs text-gray-500">Belum</span>
    : <span className="text-base font-bold tabular-nums text-ink">{v.toFixed(1)}</span>)
  const total = hasTotal
    ? <span className="whitespace-nowrap"><span className="text-2xl font-extrabold tabular-nums text-ink">{user.totalScore}</span><span className="text-xs text-gray-500"> / {score.max}</span></span>
    : <span className="text-xs text-gray-500">Belum ada data</span>

  return (
    <div className={`border-b border-gray-100 last:border-b-0 ${expanded ? 'bg-brand-50' : ''}`}>
      {/* Layar lebar: baris tabel. Seluruh baris bisa diklik; tombol panah untuk keyboard. */}
      <div onClick={onToggle} className={`hidden ${COLS} px-5 py-3.5 cursor-pointer hover:bg-brand-50/60 transition-colors`}>
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink">{user.name}</p>
          <p className="text-xs text-gray-500 mt-0.5">{role}</p>
        </div>
        <RateMeter value={user.checkInRate} count={user.morningCount} days={user.activeDays} />
        <RateMeter value={user.updateRate} count={user.uniqueUpdateDays} days={user.activeDays} />
        <div>{five(user.kpiAvg)}</div>
        <div>{five(user.attitudeScore)}</div>
        <div>
          <p className={hasTotal ? 'mb-1' : ''}>{total}</p>
          {hasTotal && <ScoreBar score={score} />}
        </div>
        <button type="button" onClick={e => { e.stopPropagation(); onToggle() }} aria-expanded={expanded} aria-label={`Rincian ${user.name}`}
          className="w-11 h-11 grid place-items-center rounded-xl border border-gray-200 bg-white text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Chevron open={expanded} />
        </button>
      </div>

      {/* HP dan tablet: kartu */}
      <button type="button" onClick={onToggle} aria-expanded={expanded}
        className="lg:hidden block w-full text-left p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500">
        <span className="flex justify-between items-start gap-3 mb-2.5">
          <span className="min-w-0">
            <span className="block text-base font-extrabold text-ink">{user.name}</span>
            <span className="block text-xs text-gray-500">{role}</span>
          </span>
          <span className="flex items-center gap-2 text-ink">{total}<Chevron open={expanded} /></span>
        </span>
        {hasTotal && <ScoreBar score={score} />}
        <span className="flex justify-between gap-2 mt-2.5 text-xs text-gray-500">
          <span>Check-in <strong className={rateText(user.checkInRate)}>{user.checkInRate}%</strong></span>
          <span>Update <strong className={rateText(user.updateRate)}>{user.updateRate}%</strong></span>
          <span>KPI <strong className="text-ink">{user.kpiAvg === null ? '-' : user.kpiAvg.toFixed(1)}</strong></span>
        </span>
      </button>

      {expanded && <UserDetail user={user} score={score} canSeeHistory={canSeeHistory} />}
    </div>
  )
}

function Stat({ label, value, note, low }) {
  return (
    <div className="flex-1 basis-40 px-5 py-4">
      <p className="text-xs font-semibold text-gray-500">{label}</p>
      <p className="flex items-baseline gap-2 flex-wrap mt-1">
        <span className={`text-3xl font-extrabold tracking-tight tabular-nums ${low ? 'text-red-700' : 'text-ink'}`}>{value}</span>
        <span className="text-xs text-gray-500">{note}</span>
      </p>
    </div>
  )
}

// Riwayat Kerja dan Siklus Invoice disimpan di menu supaya judul halaman tidak penuh tombol.
function ReportMenu({ links }) {
  const [open, setOpen] = useState(false)
  if (!links.length) return null
  return (
    <div className="relative shrink-0" onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Menu laporan lain"
        className="w-11 h-11 grid place-items-center rounded-xl border border-gray-200 bg-white text-ink hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <nav className="absolute right-0 top-[52px] z-20 w-52 bg-white border border-gray-200 rounded-xl p-1.5 shadow-lg">
            {links.map(l => (
              <Link key={l.href} href={l.href}
                className="flex items-center min-h-[44px] px-3 rounded-lg text-sm font-semibold text-brand-700 hover:bg-brand-50">
                {l.label}
              </Link>
            ))}
          </nav>
        </>
      )}
    </div>
  )
}

export default function ReportsPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [data, setData]     = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [month, setMonth]   = useState(() => new Date().toISOString().slice(0, 7))
  const [divisi, setDivisi] = useState('')
  const [sortCol, setSortCol] = useState('hierarchy')
  const [sortDir, setSortDir] = useState('desc')
  const [expanded, setExpanded] = useState({})
  const [search, setSearch]  = useState('')
  // Pilihan divisi awal mengikuti divisi pengguna (sama dengan Workload dan Kalender).
  // Owner, Direktur Finance & HRGA, dan tim Finance mulai dari Semua Divisi.
  const [divisiReady, setDivisiReady] = useState(false)
  const divisiSet = useRef(false)

  useEffect(() => {
    if (status !== 'authenticated' || divisiSet.current) return
    divisiSet.current = true
    const u = session?.user
    if (!seesAllDivisi(u) && DIVISI_LABEL[u?.divisi]) setDivisi(u.divisi)
    setDivisiReady(true)
  }, [status, session])

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && !VIEWER_ROLES.includes(session.user.role)) router.push('/my-tasks')
  }, [status, session, router])

  const load = useCallback(() => {
    setLoading(true)
    setLoadError(false)
    const params = new URLSearchParams({ month })
    if (divisi) params.set('divisi', divisi)
    fetch(`/api/reports/team-performance?${params}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(d => setData(d))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }, [month, divisi])

  useEffect(() => { if (status === 'authenticated' && divisiReady) load() }, [status, divisiReady, load])

  function toggleSort(col) {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
  }

  // Sama dengan aturan di /api/work-history: Owner & Direktur HRD semua, Direktur divisi sendiri
  const canSeeHistory = u => {
    const v = session?.user
    if (!v || v.id === u.id) return false
    if (v.role === 'OWNER' || (v.role === 'DIRECTOR' && v.divisi === 'FINANCE_HRGA')) return true
    return v.role === 'DIRECTOR' && v.divisi === u.divisi
  }

  const users = data?.users || []
  const filtered = users.filter(u =>
    !search || u.name.toLowerCase().includes(search.toLowerCase())
  )

  // Default: urut hierarki jabatan. Klik judul kolom untuk urut per skor.
  const sorted = sortCol === 'hierarchy'
    ? sortByHierarchy(filtered)
    : [...filtered].sort((a, b) => {
        const av = a[sortCol] ?? -1, bv = b[sortCol] ?? -1
        return sortDir === 'desc' ? bv - av : av - bv
      })

  // Group by divisi
  const grouped = {}
  sorted.forEach(u => {
    const key = u.divisi || 'LAINNYA'
    if (!grouped[key]) grouped[key] = []
    grouped[key].push(u)
  })

  const SortHead = ({ col, label }) => (
    <button type="button" onClick={() => toggleSort(col)}
      className={`text-left text-xs font-bold hover:text-brand-600 ${sortCol === col ? 'text-brand-600' : 'text-gray-500'}`}>
      {label} {sortCol === col ? (sortDir === 'desc' ? '↓' : '↑') : ''}
    </button>
  )

  const monthLabel = new Date(month + '-15').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })

  // Ringkasan
  const weights = data?.weights
  const hasData = filtered.length > 0 && !!weights
  const average = key => Math.round(filtered.reduce((s, u) => s + u[key], 0) / filtered.length)
  const avgCheckIn = hasData ? average('checkInRate') : 0
  const avgUpdate  = hasData ? average('updateRate') : 0
  const scored = hasData ? filtered.filter(u => u.totalScore !== null) : []
  const avgScore = scored.length ? Math.round(scored.reduce((s, u) => s + u.totalScore, 0) / scored.length) : null
  const maxes = [...new Set(scored.map(u => scoreParts(u, weights).max))]
  const avgNote = avgScore === null ? 'belum ada data'
    : maxes.length === 1 ? `dari maksimal ${maxes[0]}` : 'skor maksimal berbeda per orang'

  // Anggota yang nilai Sikap/Skill dari HRD belum diisi (bobotnya terhitung 0)
  const noHrd = hasData ? filtered.filter(u => u.attitudeScore === null || u.skillScore === null) : []
  const noHrdMaxes = [...new Set(noHrd.filter(u => u.totalScore !== null).map(u => scoreParts(u, weights).max))]

  const viewer = session?.user
  // Tombol isi hanya bila ada anggota yang kosong dan memang boleh dinilai oleh pembaca
  const canFill = canOpenAttitude(viewer) && noHrd.some(u => canEvaluateAttitude(viewer, u))
  const menuLinks = [
    ...(['OWNER', 'DIRECTOR'].includes(viewer?.role) ? [{ href: '/reports/riwayat-kerja', label: 'Riwayat Kerja' }] : []),
    ...(['OWNER', 'DIRECTOR', 'FINANCE'].includes(viewer?.role) ? [{ href: '/reports/siklus-invoice', label: 'Siklus Invoice' }] : []),
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 pt-3 pb-6 sm:py-6 space-y-5">

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">Laporan Kinerja Tim</h1>
            <p className="text-sm text-gray-500 mt-1">{monthLabel} · {filtered.length} anggota</p>
          </div>
          <ReportMenu links={menuLinks} />
        </div>

        <div className="flex flex-wrap gap-2">
          <input type="month" aria-label="Bulan" value={month} onChange={e => e.target.value && setMonth(e.target.value)}
            className="input h-11 flex-1 sm:flex-none sm:w-48" />
          <select aria-label="Divisi" value={divisi} onChange={e => setDivisi(e.target.value)} className="select h-11 flex-1 sm:flex-none sm:w-52">
            <option value="">Semua Divisi</option>
            {Object.entries(DIVISI_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <input aria-label="Cari nama" className="input h-11 sm:w-52" placeholder="Cari nama..." value={search} onChange={e => setSearch(e.target.value)} />
          <select aria-label="Urutkan" value={sortCol} className="select h-11 lg:hidden sm:w-52"
            onChange={e => { setSortCol(e.target.value); setSortDir('desc') }}>
            <option value="hierarchy">Urut jabatan</option>
            <option value="totalScore">Skor tertinggi</option>
            <option value="checkInRate">Check-in tertinggi</option>
            <option value="updateRate">Update tertinggi</option>
            <option value="kpiAvg">KPI tertinggi</option>
          </select>
        </div>

        {!loading && !loadError && noHrd.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5">
            <div className="flex-1 basis-64">
              <p className="text-sm font-bold text-amber-900">
                Sikap/Skill {monthLabel} belum diisi untuk {noHrd.length} dari {filtered.length} anggota
              </p>
              <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                Bagian yang kosong dihitung 0{noHrdMaxes.length === 1 ? `, jadi skor tertinggi mereka hanya ${noHrdMaxes[0]}` : ', jadi skor tertinggi mereka di bawah 100'}.
              </p>
            </div>
            {canFill && (
              <Link href={`/scores?tab=sikap&periode=${month}`}
                className="inline-flex items-center min-h-[44px] rounded-xl bg-amber-900 px-4 text-sm font-bold text-white hover:bg-amber-950">
                Isi penilaian sikap
              </Link>
            )}
          </div>
        )}

        {!loading && !loadError && hasData && (
          <div className="flex flex-wrap bg-white rounded-2xl border border-gray-200">
            <Stat label="Skor rata-rata" value={avgScore ?? '-'} note={avgNote} />
            <Stat label="Check-in pagi" value={`${avgCheckIn}%`} low={avgCheckIn < LOW_RATE}
              note={avgCheckIn < LOW_RATE ? `rata-rata, di bawah ${LOW_RATE}%` : 'rata-rata'} />
            <Stat label="Update tugas" value={`${avgUpdate}%`} low={avgUpdate < LOW_RATE}
              note={avgUpdate < LOW_RATE ? `rata-rata, di bawah ${LOW_RATE}%` : 'rata-rata'} />
          </div>
        )}

        {weights && (
          <p className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-gray-500">
            <span className="font-semibold">Bobot skor:</span>
            {scoreParts({ kpiAvg: null, attitudeScore: null, skillScore: null, checkInRate: 0, sharingCount: 0 }, weights).parts.map(p => (
              <span key={p.key} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={`w-2 h-2 rounded-sm ${p.color}`} />
                {p.label} {p.weight}%
              </span>
            ))}
          </p>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
            {[1,2,3,4,5].map(i => (
              <div key={i} className="flex gap-4 px-4 py-4 border-b border-gray-50">
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 bg-gray-100 rounded w-40 animate-pulse" />
                  <div className="h-2.5 bg-gray-100 rounded w-24 animate-pulse" />
                </div>
                {[1,2,3,4,5].map(j => <div key={j} className="w-16 h-3.5 bg-gray-100 rounded animate-pulse" />)}
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="bg-white rounded-2xl border border-gray-100"><LoadError what="laporan kinerja tim" onRetry={load} /></div>
        ) : !hasData ? (
          <div className="bg-white rounded-2xl border border-gray-100 px-6 py-12 text-center">
            <p className="text-gray-400 text-sm">Tidak ada data untuk periode ini</p>
          </div>
        ) : (
          Object.entries(grouped).map(([div, divUsers]) => (
            <details key={div} open className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <summary className="px-5 py-3 border-b border-gray-100 flex items-center gap-2 cursor-pointer select-none list-none hover:bg-gray-50 transition-colors">
                <span className="text-sm font-bold text-ink">{DIVISI_LABEL[div] || div}</span>
                <span className="text-xs text-gray-500">{divUsers.length} orang</span>
              </summary>
              <div className={`hidden ${COLS} px-5 py-3 border-b border-gray-200`}>
                <button type="button" onClick={() => setSortCol('hierarchy')} title="Urut sesuai jabatan"
                  className={`text-left text-xs font-bold hover:text-brand-600 ${sortCol === 'hierarchy' ? 'text-brand-600' : 'text-gray-500'}`}>
                  Nama
                </button>
                <SortHead col="checkInRate" label="Check-in" />
                <SortHead col="updateRate" label="Update tugas" />
                <SortHead col="kpiAvg" label="KPI" />
                <SortHead col="attitudeScore" label="Sikap" />
                <SortHead col="totalScore" label="Total skor" />
                <span />
              </div>
              {divUsers.map(user => (
                <UserRow key={user.id} user={user} weights={weights} canSeeHistory={canSeeHistory(user)}
                  expanded={!!expanded[user.id]}
                  onToggle={() => setExpanded(p => ({ ...p, [user.id]: !p[user.id] }))} />
              ))}
            </details>
          ))
        )}

        <p className="text-xs text-gray-400 text-center pb-4">
          Data real-time · {data?.workDays ?? 0} hari kerja dihitung sampai hari ini · Skor total dihitung berdasarkan bobot yang dikonfigurasi di pengaturan evaluasi
        </p>
      </main>
    </div>
  )
}
