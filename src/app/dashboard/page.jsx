'use client'
import { useEffect, useState, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import Navbar from '@/components/Navbar'
import TeamChipsGrouped from '@/components/TeamChipsGrouped'
import { StatusBadge } from '@/components/StatusBadge'
import { STATUS_LABEL, ACTIVE_STATUSES, WON_STATUSES, CATEGORY_LABEL, STATUS_GROUP_COLOR } from '@/lib/constants'
import { HEALTH_LABEL, HEALTH_COLOR, HEALTH_DOT } from '@/lib/health'
import { isFinanceDirector } from '@/lib/rbac'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { ChartBarIcon, UsersIcon, WalletIcon, BanknotesIcon, CalendarDaysIcon, ChevronDownIcon, ChevronRightIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline'
const RevenueTrendCharts = dynamic(() => import('@/components/RevenueTrendChart'), { ssr: false })

const PIPELINE_STAGES_EO = [
  { key: 'HOLD', label: 'Hold' },
  { key: 'PITCHING', label: 'Pitching' },
  { key: 'WAITING_PITCH_RESULT', label: 'Waiting Result' },
  { key: 'PREPARATION', label: 'Preparation' },
  { key: 'EVENT_DAY', label: 'Project Day' },
  { key: 'REPORTING', label: 'Reporting' },
  { key: 'INVOICING', label: 'Invoicing' },
]

const PIPELINE_STAGES_PH = [
  { key: 'HOLD', label: 'Hold' },
  { key: 'PITCHING', label: 'Pitching' },
  { key: 'WAITING_PITCH_RESULT', label: 'Waiting Result' },
  { key: 'PREPARATION', label: 'Preparation' },
  { key: 'EVENT_DAY', label: 'Project Day' },
  { key: 'POST_PRODUCTION', label: 'Post Production' },
  { key: 'REPORTING', label: 'Reporting' },
  { key: 'INVOICING', label: 'Invoicing' },
]

// Order for the morning briefing list — pitching through invoicing
const BRIEFING_ORDER = ['PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']

function getHoroscope(birthDate) {
  const d = new Date(birthDate)
  const m = d.getMonth() + 1
  const day = d.getDate()
  // Pick message variation based on today's date — rotates daily, no randomness for SSR safety
  const msgIdx = new Date().getDate() % 3
  const signs = [
    { sign: 'Capricorn',   symbol: '', from: [12,22], to: [1,19],  msgs: [
      "The stars have aligned perfectly for you today, Capricorn, your patience and perseverance are your greatest gifts. Wishing you a year full of well-deserved victories! ",
      "Capricorn, your quiet strength moves mountains. On this special day, may the universe return every ounce of dedication you've poured into your work and the people you love. ",
      "A true architect of dreams, Capricorn. Your ambition and discipline are legendary, here's to a birthday that marks the beginning of your greatest chapter yet! ",
    ]},
    { sign: 'Aquarius',    symbol: '', from: [1,20],  to: [2,18],  msgs: [
      "Aquarius, your visionary spirit lights up every room you walk into. On your special day, may the universe reward your brilliant, boundless mind! ",
      "You were born to change the world, Aquarius. Your originality and heart for humanity make you truly one of a kind, have a birthday as extraordinary as you are! ",
      "Dear Aquarius, your ideas spark revolutions and your kindness sparks connections. May this birthday be filled with the innovation and freedom your soul craves! ",
    ]},
    { sign: 'Pisces',      symbol: '', from: [2,19],  to: [3,20],  msgs: [
      "Dear Pisces, your creativity and empathy are truly a gift to everyone around you. May this birthday bring you the magic you so freely give to others! ",
      "Pisces, your imagination and compassion create ripples of beauty wherever you go. Here's to a birthday as dreamy and magical as your soul! ",
      "You feel the world more deeply than most, Pisces, and that sensitivity is your superpower. May this birthday fill your heart with all the wonder and love you deserve! ",
    ]},
    { sign: 'Aries',       symbol: '', from: [3,21],  to: [4,19],  msgs: [
      "Bold Aries, you lead the way with fire and courage! On your birthday, may your unstoppable energy open every door you've been meant to walk through. ",
      "Aries, your fearless spirit is the spark that ignites every room. Happy birthday to the trailblazer who never backs down from a challenge! ",
      "First and fiercest, Aries, your passion and drive inspire everyone around you. May this birthday charge you up for your most triumphant year yet! ",
    ]},
    { sign: 'Taurus',      symbol: '', from: [4,20],  to: [5,20],  msgs: [
      "Steadfast Taurus, your loyalty and warmth make you irreplaceable. Here's to a birthday as beautiful and abundant as the world you build for those you love! ",
      "Taurus, you are the rock everyone leans on, dependable, generous, and wonderful. On your special day, it's time for others to celebrate YOU! ",
      "Dear Taurus, your strength and grace make the world a more beautiful place. May this birthday bring you every comfort, joy, and well-deserved indulgence! ",
    ]},
    { sign: 'Gemini',      symbol: '', from: [5,21],  to: [6,20],  msgs: [
      "Gemini, your wit and adaptability are endlessly fascinating. May this birthday bring you twice the joy, twice the adventure, and twice the fun! ",
      "You light up every conversation and every room, Gemini. Your curiosity and charm make life so much more vibrant, here's to a birthday as lively as you! ",
      "Gemini, your dual nature is your superpower, clever and kind, bold and playful. May this birthday be a beautiful mix of everything your wonderful soul loves! ",
    ]},
    { sign: 'Cancer',      symbol: '', from: [6,21],  to: [7,22],  msgs: [
      "Caring Cancer, your heart holds an ocean of love. May this birthday fill you with the same warmth and happiness you generously pour into everyone else! ",
      "Cancer, your nurturing spirit creates a safe harbor for everyone you love. On your birthday, let others be that haven for you, you deserve it! ",
      "Dear Cancer, your emotional depth and fierce loyalty are rare treasures. Wishing you a birthday as warm, cozy, and full of love as you make everything around you! ",
    ]},
    { sign: 'Leo',         symbol: '', from: [7,23],  to: [8,22],  msgs: [
      "Magnificent Leo, the whole world brightens when you shine. On your birthday, may you roar with joy and receive the royal celebration you deserve! ",
      "Leo, your generosity, warmth, and unshakable confidence inspire everyone around you. Today, the spotlight is all yours, own it completely! ",
      "Born to lead and born to shine, Leo, your heart is as big as your presence. May this birthday be the grandest, most glorious day of your incredible year! ",
    ]},
    { sign: 'Virgo',       symbol: '', from: [8,23],  to: [9,22],  msgs: [
      "Detail-perfect Virgo, your dedication and thoughtfulness inspire everyone around you. Wishing you a birthday as beautifully curated as everything you do! ",
      "Virgo, your precision and care elevate everything you touch. Today, may every detail of your birthday be as perfect as you always make things for others! ",
      "Dear Virgo, your humble brilliance and servant heart make the world run better. Wishing you a birthday full of the peace, order, and beauty you bring to everyone else! ",
    ]},
    { sign: 'Libra',       symbol: '', from: [9,23],  to: [10,22], msgs: [
      "Harmonious Libra, you bring balance and grace wherever you go. May your birthday be surrounded by the beauty and love you always seek to create! ",
      "Libra, your sense of fairness, charm, and elegance make you a joy to be around. On your special day, may the scales tip toward pure happiness for you! ",
      "Dear Libra, your artistic soul and peaceful heart create harmony in every space you occupy. Wishing you a birthday as lovely and balanced as you are! ",
    ]},
    { sign: 'Scorpio',     symbol: '', from: [10,23], to: [11,21], msgs: [
      "Intense Scorpio, your passion and determination are truly unmatched. On your birthday, may the depth of your spirit carry you to extraordinary new heights! ",
      "Scorpio, your magnetic presence and unwavering focus make you unstoppable. Today, may the universe reveal all the wonderful things your power has been building toward! ",
      "Dear Scorpio, beneath your strength lies a loyalty and sensitivity few ever see, those who do are truly blessed. Wishing you a birthday as deep and transformative as your soul! ",
    ]},
    { sign: 'Sagittarius', symbol: '', from: [11,22], to: [12,21], msgs: [
      "Free-spirited Sagittarius, your optimism and sense of adventure inspire everyone around you. May this birthday launch you toward your most exciting chapter yet! ",
      "Sagittarius, your laughter is contagious and your wanderlust is legendary. Here's to a birthday full of new horizons, bold discoveries, and pure joy! ",
      "Dear Sagittarius, your philosophical mind and adventurous heart make life so much bigger and brighter. Wishing you a birthday as limitless as your spirit! ",
    ]},
  ]
  for (const s of signs) {
    const [fm, fd] = s.from
    const [tm, td] = s.to
    if (fm > tm) { // wraps year (Capricorn)
      if ((m === fm && day >= fd) || (m === 1 && day <= td)) return { ...s, msg: s.msgs[msgIdx] }
    } else {
      if ((m === fm && day >= fd) || (m > fm && m < tm) || (m === tm && day <= td)) return { ...s, msg: s.msgs[msgIdx] }
    }
  }
  return { ...signs[0], msg: signs[0].msgs[msgIdx] }
}

function AnnouncementBanner() {
  const [data, setData] = useState(null)
  const [dismissed, setDismissed] = useState(new Set())

  useEffect(() => {
    fetch('/api/announcements?format=dashboard').then(r => r.json()).then(d => setData(d)).catch(() => {})
  }, [])

  if (!data) return null

  const birthdayPeople = data.birthdayToday || []
  const announcements = (data.announcements || []).filter(a => !dismissed.has(a.id))

  if (birthdayPeople.length === 0 && announcements.length === 0) return null

  const TYPE_CONFIG = {
    WARNING: {
      gradient: '#b45309',
      rail: '#fbbf24',
      ring: '#fbbf24',
      tag: 'Peringatan',
      tagBg: 'rgba(251,191,36,.22)',
      tagColor: '#fde68a',
      textColor: '#fef3c7',
    },
    INFO: {
      gradient: '#1D4457',
      rail: '#5F8BA4',
      ring: '#3A6B86',
      tag: 'Informasi',
      tagBg: 'rgba(150,182,200,.2)',
      tagColor: '#C2D5E0',
      textColor: '#E0EAF0',
    },
    EVENT: {
      gradient: '#0369a1',
      rail: '#38bdf8',
      ring: '#0ea5e9',
      tag: 'Event',
      tagBg: 'rgba(56,189,248,.18)',
      tagColor: '#bae6fd',
      textColor: '#e0f2fe',
    },
    BIRTHDAY: {
      gradient: '#a21caf',
      rail: '#f9a8d4',
      ring: '#ec4899',
      tag: 'Ulang Tahun Hari Ini ',
      tagBg: 'rgba(249,168,212,.2)',
      tagColor: '#fbcfe8',
      textColor: '#fdf2f8',
    },
  }

  return (
    <div className="space-y-2.5 mb-2">
      {birthdayPeople.map(u => {
        const horo = u.birthDate ? getHoroscope(u.birthDate) : null
        const cfg = TYPE_CONFIG.BIRTHDAY
        return (
          <div key={u.id} className="relative overflow-hidden rounded-2xl flex items-stretch"
            style={{ background: cfg.gradient }}>
            <div className="w-1.5 flex-shrink-0" style={{ background: cfg.rail }} />
            <div className="flex-1 min-w-0 py-3 pr-3">
              <div className="text-xs font-extrabold rounded px-1.5 py-0.5 inline-block mb-1"
                style={{ background: cfg.tagBg, color: cfg.tagColor }}>{cfg.tag}</div>
              <p className="text-sm font-extrabold leading-snug" style={{ color: cfg.textColor }}>
                Happy Birthday, {u.name}! 
              </p>
              {horo && <p className="text-xs mt-1 leading-relaxed opacity-90" style={{ color: cfg.textColor }}>{horo.msg}</p>}
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {horo && (
                  <span className="text-xs font-bold rounded-full px-2 py-0.5 inline-flex items-center gap-1"
                    style={{ background: 'rgba(255,255,255,.18)', border: '1px solid rgba(255,255,255,.28)', color: cfg.textColor }}>
                    {horo.symbol} {horo.sign}
                  </span>
                )}
                <span className="text-sm tracking-wider select-none" style={{ letterSpacing: '4px' }}></span>
              </div>
            </div>
            <div className="absolute top-1.5 right-10 text-sm opacity-20 pointer-events-none select-none tracking-widest">
            </div>
          </div>
        )
      })}
      {announcements.map(ann => {
        const cfg = TYPE_CONFIG[ann.type] || TYPE_CONFIG.INFO
        return (
          <div key={ann.id} className="relative overflow-hidden rounded-2xl flex items-stretch"
            style={{ background: cfg.gradient }}>
            <div className="w-1.5 flex-shrink-0" style={{ background: cfg.rail }} />
            <div className="flex-1 min-w-0 py-3 pr-2">
              <div className="text-xs font-extrabold rounded px-1.5 py-0.5 inline-block mb-1"
                style={{ background: cfg.tagBg, color: cfg.tagColor }}>{cfg.tag}</div>
              <p className="text-sm font-extrabold leading-snug" style={{ color: cfg.textColor }}>{ann.title}</p>
              {ann.content && <p className="text-xs mt-0.5 leading-relaxed line-clamp-2 opacity-85" style={{ color: cfg.textColor }}>{ann.content}</p>}
            </div>
            <div className="flex-shrink-0 flex items-start pt-3 pr-3">
              <button onClick={() => setDismissed(d => new Set([...d, ann.id]))}
                className="w-6 h-6 rounded-full flex items-center justify-center text-xs transition-all"
                style={{ background: 'rgba(255,255,255,.18)', border: '1px solid rgba(255,255,255,.25)', color: cfg.textColor }}
                aria-label="Tutup">✕</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ProgramReminderBanner({ session }) {
  const [todayDay] = useState(() => new Date().getDay()) // 0=Sun,2=Tue,5=Fri
  const [briefingLog, setBriefingLog] = useState(undefined)
  const [finLog, setFinLog] = useState(undefined)

  const needsFin = (
    ['FINANCE','FINANCE_STAFF'].includes(session?.user?.role) ||
    (session?.user?.role === 'PROJECT_MANAGER' && ['EVENT','PH'].includes(session?.user?.divisi)) ||
    session?.user?.role === 'OWNER' ||
    (session?.user?.role === 'DIRECTOR' && session?.user?.divisi === 'FINANCE_HRGA')
  ) && todayDay === 5
  const isWeekend = todayDay === 0 || todayDay === 6

  const today = new Date().toISOString().slice(0, 10)
  function getTuesdayDate() {
    const d = new Date(); const diff = 2 - d.getDay(); const t = new Date(d); t.setDate(d.getDate() + diff); return t.toISOString().slice(0,10)
  }
  function getFridayDate() {
    const d = new Date(); const diff = 5 - d.getDay(); const t = new Date(d); t.setDate(d.getDate() + diff); return t.toISOString().slice(0,10)
  }

  useEffect(() => {
    if (isWeekend) return
    fetch(`/api/programs/briefing?date=${today}`).then(r => r.json()).then(d => setBriefingLog(d.log)).catch(() => setBriefingLog(null))
    if (needsFin) fetch(`/api/programs/finance-meeting?weekDate=${getFridayDate()}`).then(r => r.json()).then(d => setFinLog(d.log)).catch(() => setFinLog(null))
  }, [today, needsFin, isWeekend])

  const banners = []

  if (!isWeekend && briefingLog === null) {
    banners.push({
      gradient: '#0369a1',
      rail: '#38bdf8',
      tag: 'Morning Briefing 08:00 WIB',
      title: 'Catat kehadiran Morning Briefing hari ini',
      link: '/programs',
    })
  }

  if (needsFin && finLog === null) {
    banners.push({
      gradient: '#047857',
      rail: '#6ee7b7',
      tag: 'Meeting Keuangan Jumat',
      title: 'Isi catatan AR/AP meeting keuangan minggu ini',
      link: '/programs',
    })
  }

  if (banners.length === 0) return null

  return (
    <>
      {banners.map((b, i) => (
        <a key={i} href={b.link} className="block rounded-2xl overflow-hidden no-underline"
          style={{ background: b.gradient }}>
          <div className="flex items-stretch">
            <div className="w-1.5 flex-shrink-0" style={{ background: b.rail }} />
            <div className="flex-1 min-w-0 py-3 pr-3">
              <div className="text-xs font-extrabold rounded px-1.5 py-0.5 inline-block mb-1"
                style={{ background: 'rgba(255,255,255,.18)', color: 'rgba(255,255,255,.85)' }}>{b.tag}</div>
              <p className="text-sm font-extrabold text-white">{b.title}</p>
              <p className="text-xs text-white/70 mt-0.5">Klik untuk buka Program Mingguan</p>
            </div>
          </div>
        </a>
      ))}
    </>
  )
}

function DisciplinaryBanner() {
  const [records, setRecords] = useState([])

  useEffect(() => {
    fetch('/api/disciplinary')
      .then(r => r.json())
      .then(d => {
        if (Array.isArray(d)) setRecords(d.filter(r => !r.acknowledgedAt))
      })
      .catch(() => {})
  }, [])

  if (records.length === 0) return null

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: '#b91c1c' }}>
      <div className="flex items-stretch">
        <div className="w-1.5 flex-shrink-0" style={{ background: '#fca5a5' }} />
        <div className="flex-shrink-0 flex items-center justify-center px-3 py-3.5">
          <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl" style={{ background: 'rgba(252,165,165,.25)', border: '2px solid rgba(252,165,165,.4)' }}>
          </div>
        </div>
        <div className="flex-1 min-w-0 py-3 pr-3">
          <div className="text-xs font-extrabold rounded px-1.5 py-0.5 inline-block mb-1" style={{ background: 'rgba(252,165,165,.2)', color: '#fca5a5' }}>
            Dokumen Pembinaan
          </div>
          <p className="text-sm font-extrabold text-red-100">
            Kamu memiliki {records.length} dokumen pembinaan yang perlu dikonfirmasi
          </p>
          <a href="/hr/announcements" className="inline-block mt-2 text-xs font-semibold text-red-200 underline hover:text-white transition-colors">
            Buka & Konfirmasi
          </a>
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [cashPosition, setCashPosition] = useState(null)
  const [debtSummary, setDebtSummary] = useState(null)
  const [cashSummary, setCashSummary] = useState(null)
  const [overview, setOverview] = useState(null)
  const [overviewRange, setOverviewRange] = useState(null) // { from: 'YYYY-MM', to: 'YYYY-MM' }
  const [trendsData, setTrendsData] = useState(null)
  const [trendsYear, setTrendsYear] = useState(new Date().getFullYear())
  const [piutangAlerts, setPiutangAlerts] = useState(null)
  const [pendingPRCount, setPendingPRCount] = useState(null)
  const [teamStats, setTeamStats] = useState(null)

  // Collapsible section states (alerts, EO, PH) — default closed
  const [alertsOpen, setAlertsOpen] = useState(() => { try { return localStorage.getItem('dash_alerts_open') === 'true' } catch { return false } })
  const [eoOpen, setEoOpen] = useState(() => { try { return localStorage.getItem('dash_eo_open') === 'true' } catch { return false } })
  const [phOpen, setPhOpen] = useState(() => { try { return localStorage.getItem('dash_ph_open') === 'true' } catch { return false } })
  function toggleSection(key, setter) {
    setter(prev => {
      const next = !prev
      try { localStorage.setItem(key, String(next)) } catch {}
      return next
    })
  }

  const MANAGER_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF']

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && session?.user?.role && !MANAGER_ROLES.includes(session.user.role)) {
      router.replace('/my-tasks')
    }
  }, [status, session, router])

  const fetchProjects = () => {
    fetch('/api/projects?list=1').then(r => r.json()).then(data => {
      setProjects(Array.isArray(data) ? data : [])
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  // One combined request: projects + role-gated finance widgets, fetched
  // server-side in parallel instead of 4-5 separate client round-trips.
  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/dashboard/summary').then(r => r.ok ? r.json() : null).then(data => {
      if (!data) { setLoading(false); return }
      setProjects(Array.isArray(data.projects) ? data.projects : [])
      if (data.cashPosition) setCashPosition(data.cashPosition)
      if (data.cashSummary) setCashSummary(data.cashSummary)
      if (data.debtSummary) setDebtSummary(data.debtSummary)
      if (data.overview) {
        setOverview(data.overview)
        skipNextOverviewFetch.current = true
        setOverviewRange({ from: data.overview.from, to: data.overview.to })
      }
      if (data.piutangAlerts)  setPiutangAlerts(data.piutangAlerts)
      if (data.pendingPRCount) setPendingPRCount(data.pendingPRCount)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [status])

  const skipNextOverviewFetch = useRef(false)
  useEffect(() => {
    if (!overviewRange) return
    if (skipNextOverviewFetch.current) { skipNextOverviewFetch.current = false; return }
    const params = new URLSearchParams(overviewRange)
    fetch(`/api/finance/overview?${params}`).then(r => r.ok ? r.json() : null).then(data => { if (data) setOverview(data) }).catch(() => {})
  }, [overviewRange])

  // Fetch company-wide team stats (all roles, no user filter)
  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/dashboard/team-stats').then(r => r.ok ? r.json() : null).then(d => { if (d) setTeamStats(d) }).catch(() => {})
  }, [status])

  // Fetch trend charts (Owner/Finance/Director only)
  useEffect(() => {
    if (status !== 'authenticated') return
    const role = session?.user?.role
    if (!['OWNER', 'FINANCE', 'DIRECTOR'].includes(role) && !isFinanceDirector(session?.user)) return
    fetch(`/api/dashboard/trends?year=${trendsYear}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setTrendsData(data) })
      .catch(() => {})
  }, [status, trendsYear, session])

  if (status === 'loading' || loading) return <DashboardSkeleton />

  const activeProjects = projects.filter(p => ACTIVE_STATUSES.includes(p.status))
  const wonProjects = projects.filter(p => p.pitchResult === 'WIN')
  const loseProjects = projects.filter(p => p.pitchResult === 'LOSE')
  const pitchedTotal = wonProjects.length + loseProjects.length
  const winRate = pitchedTotal > 0 ? Math.round((wonProjects.length / pitchedTotal) * 100) : 0

  // Bagian divisi di Beranda hanya menampilkan project tahun berjalan.
  const currentYear = new Date().getFullYear()
  const thisYearProjects = projects.filter(p => projectYear(p) === currentYear)
  const eoProjects = thisYearProjects.filter(p => (p.division || 'EVENT') !== 'PH')
  const phProjects = thisYearProjects.filter(p => p.division === 'PH')
  const attentionProjects = projects.filter(p => p.health && ['red', 'yellow'].includes(p.health.level))
    .sort((a, b) => (a.health.level === 'red' ? -1 : 1) - (b.health.level === 'red' ? -1 : 1))

  const uid = session?.user?.id
  const role = session?.user?.role
  const myProjects = projects.filter(p =>
    p.picId === uid || p.members?.some(m => m.user?.id === uid)
  )
  const myActive   = myProjects.filter(p => ACTIVE_STATUSES.includes(p.status))
  const myWon      = myProjects.filter(p => p.pitchResult === 'WIN')
  const myLose     = myProjects.filter(p => p.pitchResult === 'LOSE')
  const myPitched  = myWon.length + myLose.length
  const myWinRate  = myPitched > 0 ? Math.round((myWon.length / myPitched) * 100) : 0
  const myAsPic    = myProjects.filter(p => p.picId === uid)
  const isLeadRole = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER', 'DIRECTOR'].includes(role)
  const isFinanceHrd = ['FINANCE', 'FINANCE_STAFF'].includes(role) ||
    (session?.user?.canHrdEvaluate && role !== 'OWNER') ||
    (role === 'DIRECTOR' && session?.user?.divisi === 'FINANCE_HRGA')

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        <AnnouncementBanner />
        <DisciplinaryBanner />
        <ProgramReminderBanner session={session} />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Dashboard</h1>
            <p className="text-sm text-gray-500">Selamat datang, {session?.user.name}</p>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            {['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER'].includes(session?.user?.role) && (
              <Link href="/admin/audit"
                className="text-sm px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 font-medium">
                Audit Data
              </Link>
            )}
            {isLeadRole && (
              <Link href="/projects/new" className="btn-primary self-start sm:self-auto">
                + Project Baru
              </Link>
            )}
          </div>
        </div>

        {/* Ringkasan keuangan — Owner / Finance / Directors only */}
        {overview && overviewRange && (
          <FinanceHero data={overview} range={overviewRange} setRange={setOverviewRange} role={session?.user?.role} />
        )}

        {/* Ringkasan lain: tiap baris menampilkan angka utamanya, ketuk untuk membuka isinya */}
        {(trendsData || teamStats || cashPosition || cashSummary) && (
          <div className="card overflow-hidden divide-y divide-gray-100">
            {trendsData && (
              <SummaryRow storageKey="dash_trends_open" icon={ChartBarIcon} title="Tren Revenue & Profit"
                figure={trendFigure(trendsData)}
                extra={<Sparkline values={trendsData.revenueTrend.map(r => (r.EO || 0) + (r.PH || 0))} />}>
                <div className="px-4 sm:px-5 py-4">
                  <RevenueTrendCharts data={trendsData} year={trendsYear} onYearChange={setTrendsYear} />
                </div>
              </SummaryRow>
            )}
            {teamStats && (
              <SummaryRow storageKey="dash_stats_open" icon={UsersIcon} title="Statistik Tim"
                figure={`${teamStats.all.active} project aktif · win rate ${teamStats.all.winRate !== null && teamStats.all.winRate !== undefined ? `${teamStats.all.winRate}%` : '-'}`}>
                <div className="pt-4">
          <div className="px-5 pb-5 space-y-4">
            {/* Row 1: Overall + EO + PH */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <OverviewCard
                title="Watermark Keseluruhan"
                gradient="#163646"
                labelColor="text-brand-200"
                data={teamStats.all}
                linkBase="/projects?division=ALL"
              />
              <OverviewCard
                title="Tim Event Organizer"
                gradient="#c2410c"
                labelColor="text-orange-200"
                data={teamStats.eo}
                linkBase="/projects?division=EVENT"
              />
              <OverviewCard
                title="Tim Production House"
                gradient="#1d4ed8"
                labelColor="text-blue-200"
                data={teamStats.ph}
                linkBase="/projects?division=PH"
              />
            </div>

            {/* Row 2: Personal — hidden for Finance/HRD */}
            {!isFinanceHrd && (
              <div className="card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center gap-2"
                  style={{ background: '#047857' }}>
                  <h3 className="text-sm font-bold text-white">Pencapaian Saya</h3>
                  <span className="ml-auto text-xs font-semibold text-emerald-200">{session?.user?.name?.split(' ')[0]}</span>
                </div>
                {myProjects.length === 0 ? (
                  <div className="p-6 text-center">
                    <p className="text-sm text-gray-400">Belum terlibat di project manapun tahun ini</p>
                    {isLeadRole && (
                      <Link href="/projects/new" className="text-xs text-brand-500 hover:underline mt-1 block">+ Buat project baru</Link>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-gray-100">
                    <div className="p-4">
                      <p className="text-xs text-gray-400">Project Saya</p>
                      <p className="text-2xl font-extrabold text-gray-900 mt-0.5">{myProjects.length}</p>
                      <p className="text-xs text-gray-400">
                        dari {teamStats.all.total} total
                        {teamStats.all.total > 0 && <span className="ml-1 font-semibold text-emerald-600">({Math.round(myProjects.length/teamStats.all.total*100)}%)</span>}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-gray-400">Aktif Sekarang</p>
                      <p className="text-2xl font-extrabold text-orange-500 mt-0.5">{myActive.length}</p>
                      <p className="text-xs text-gray-400">
                        dari {teamStats.all.active} aktif tim
                        {teamStats.all.active > 0 && <span className="ml-1 font-semibold text-orange-500">({Math.round(myActive.length/teamStats.all.active*100)}%)</span>}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-gray-400">Win Rate Saya</p>
                      <p className="text-2xl font-extrabold mt-0.5"
                        style={{ color: myPitched === 0 ? '#9ca3af' : myWinRate >= (teamStats.all.winRate ?? 0) ? '#16a34a' : '#dc2626' }}>
                        {myPitched > 0 ? `${myWinRate}%` : '-'}
                      </p>
                      <p className="text-xs text-gray-400">
                        {myPitched > 0
                          ? <>{myWon.length} menang dari {myPitched} pitch{myWinRate >= (teamStats.all.winRate ?? 0) ? ' ' : ''}</>
                          : 'belum ada pitch'}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-gray-400">{isLeadRole ? 'Saya sebagai PIC' : 'Selesai'}</p>
                      <p className="text-2xl font-extrabold text-blue-600 mt-0.5">
                        {isLeadRole ? myAsPic.length : myProjects.filter(p => p.status === 'DONE').length}
                      </p>
                      <p className="text-xs text-gray-400">{isLeadRole ? 'project dipimpin' : 'project lunas'}</p>
                    </div>
                    {myActive.length > 0 && (
                      <div className="col-span-2 sm:col-span-4 px-5 py-3 border-t border-gray-100 bg-gray-50">
                        <p className="text-xs font-semibold text-gray-400 mb-2">Project aktif saya</p>
                        <div className="flex flex-wrap gap-2">
                          {myActive.slice(0, 5).map(p => (
                            <Link key={p.id} href={`/projects/${p.id}`}
                              className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-white border border-gray-200 text-gray-700 hover:border-brand-300 hover:text-brand-700 transition-colors">
                              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${p.health?.level === 'red' ? 'bg-red-400' : p.health?.level === 'yellow' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                              <span className="truncate max-w-[160px]">{p.name}</span>
                            </Link>
                          ))}
                          {myActive.length > 5 && (
                            <Link href="/my-tasks" className="text-xs text-brand-500 hover:underline self-center">+{myActive.length - 5} lainnya</Link>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
                </div>
              </SummaryRow>
            )}
            {cashPosition && (
              <SummaryRow storageKey="dash_cashpos_open" icon={BanknotesIcon} title="Posisi Kas"
                figure={`Saldo ${formatCompactRupiah(cashPosition.cashBalance)}`}>
                <CashPositionBody data={cashPosition} />
              </SummaryRow>
            )}
            {cashSummary && (
              <SummaryRow storageKey="dash_cashcond_open" icon={WalletIcon} title="Kondisi Keuangan"
                figure={`Saldo kas ${formatCompactRupiah(cashSummary.cashBalance)}`}>
                <CashConditionBody data={cashSummary} />
              </SummaryRow>
            )}
          </div>
        )}

        {/* Finance alerts: overdue piutang + pending approvals */}
        {((piutangAlerts?.count ?? 0) > 0 || (pendingPRCount?.count ?? 0) > 0) && (
          <div className="card border-t-4 border-red-400 overflow-hidden">
            <button onClick={() => toggleSection('dash_alerts_open', setAlertsOpen)}
              className="w-full flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors">
              <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                Perlu Tindakan Segera
                {!alertsOpen && <span className="text-xs font-normal text-gray-400 ml-1">klik untuk membuka</span>}
              </h3>
              <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${alertsOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {alertsOpen && <div className="divide-y divide-gray-100">
              {(piutangAlerts?.count ?? 0) > 0 && (
                <Link href="/finance" className="flex items-center gap-4 px-5 py-3 hover:bg-red-50 transition-colors group">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 group-hover:text-red-600">Piutang Jatuh Tempo</p>
                    <p className="text-xs text-gray-500">{piutangAlerts.count} invoice melewati batas waktu pembayaran</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-red-600">
                      Rp {Math.round(piutangAlerts.total).toLocaleString('id-ID')}
                    </p>
                    <span className="text-xs text-red-700">lewat jatuh tempo</span>
                  </div>
                </Link>
              )}
              {(pendingPRCount?.count ?? 0) > 0 && (
                <Link href="/finance" className="flex items-center gap-4 px-5 py-3 hover:bg-orange-50 transition-colors group">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 group-hover:text-orange-600">Pengajuan Menunggu Approval</p>
                    <p className="text-xs text-gray-500">{pendingPRCount.count} payment request belum disetujui</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-orange-600">
                      Rp {Math.round(pendingPRCount.total).toLocaleString('id-ID')}
                    </p>
                    <span className="text-xs text-orange-700">menunggu</span>
                  </div>
                </Link>
              )}
            </div>}
          </div>
        )}

        {/* Debt obligations — Owner / Finance / Directors */}
        {debtSummary && debtSummary.activeDebtCount > 0 && <DebtSummaryCard data={debtSummary} />}

        {attentionProjects.length > 0 && (
          <div className="card border-t-4 border-blue-400">
            <div className="px-5 py-4 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2"><span className="w-6 h-6 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center text-xs">⚠</span>Project Perlu Perhatian ({attentionProjects.length})</h3>
            </div>
            <div className="divide-y divide-gray-50">
              {attentionProjects.map(p => (
                <Link key={p.id} href={`/projects/${p.id}`} className="px-5 py-3 flex items-center gap-3 hover:bg-gray-50 transition-colors">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${HEALTH_DOT[p.health.level]}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{p.name}</p>
                    <p className="text-xs text-gray-500 truncate">{p.health.reasons.join(' · ')}</p>
                  </div>
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium shrink-0 ${HEALTH_COLOR[p.health.level]}`}>
                    {HEALTH_LABEL[p.health.level]}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="card border-t-4 border-orange-400 overflow-hidden">
          <button onClick={() => toggleSection('dash_eo_open', setEoOpen)}
            className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors">
            <div className="text-left">
              <h3 className="text-sm font-semibold text-gray-700">Event Organizer (EO)</h3>
              <p className="text-xs text-gray-500 mt-0.5">{divisionCountLine(eoProjects)}</p>
            </div>
            <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${eoOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {eoOpen && (
            <div className="border-t border-gray-100 p-5">
              <DivisionSection projects={eoProjects} isPH={false}
                onProjectUpdate={updated => setProjects(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p))} />
            </div>
          )}
        </div>

        <div className="card border-t-4 border-blue-400 overflow-hidden">
          <button onClick={() => toggleSection('dash_ph_open', setPhOpen)}
            className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors">
            <div className="text-left">
              <h3 className="text-sm font-semibold text-gray-700">Production House (PH)</h3>
              <p className="text-xs text-gray-500 mt-0.5">{divisionCountLine(phProjects)}</p>
            </div>
            <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${phOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {phOpen && (
            <div className="border-t border-gray-100 p-5">
              <DivisionSection projects={phProjects} isPH={true}
                onProjectUpdate={updated => setProjects(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p))} />
            </div>
          )}
        </div>

      </main>
    </div>
  )
}

function OverviewCard({ title, gradient, labelColor, data, linkBase }) {
  const STAGE_LABEL = {
    HOLD: 'Hold', PITCHING: 'Pitching', WAITING_PITCH_RESULT: 'Waiting Result',
    PREPARATION: 'Preparation', EVENT_DAY: 'Project Day', POST_PRODUCTION: 'Post Production', REPORTING: 'Reporting', INVOICING: 'Invoicing',
  }
  return (
    <div className="card overflow-hidden">
      <div className="px-4 py-3 flex items-center gap-2" style={{ background: gradient }}>
        <h3 className="text-xs font-bold text-white truncate">{title}</h3>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-gray-100">
        <div className="p-3">
          <p className="text-xs text-gray-400">Total Project</p>
          <p className="text-xl font-extrabold text-gray-900">{data.total}</p>
          <p className="text-xs text-gray-400">sepanjang tahun ini</p>
        </div>
        <div className="p-3">
          <p className="text-xs text-gray-400">Sedang Berjalan</p>
          <p className="text-xl font-extrabold text-orange-500">{data.active}</p>
          <p className="text-xs text-gray-400">project aktif</p>
        </div>
        <div className="p-3">
          <p className="text-xs text-gray-400">Win Rate</p>
          <p className="text-xl font-extrabold text-green-600">{data.winRate !== null ? `${data.winRate}%` : '-'}</p>
          <p className="text-xs text-gray-400">{data.won} menang dari {data.pitched} pitch</p>
        </div>
        <div className="p-3">
          <p className="text-xs text-gray-400">Selesai</p>
          <p className="text-xl font-extrabold text-blue-600">{data.done}</p>
          <p className="text-xs text-gray-400">project lunas</p>
        </div>
      </div>
      <div className="px-4 py-2.5 border-t border-gray-100 bg-gray-50">
        <div className="flex gap-1.5 flex-wrap">
          {Object.entries(data.pipeline).map(([key, cnt]) => {
            if (cnt === 0) return null
            return (
              <Link key={key} href={`${linkBase}${linkBase.includes('?') ? '&' : '?'}status=${key}`}
                className="flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600 hover:border-brand-300 hover:text-brand-700 transition-colors">
                <span className="w-3.5 h-3.5 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-[8px]">{cnt}</span>
                {STAGE_LABEL[key]}
              </Link>
            )
          })}
          {Object.values(data.pipeline).every(v => v === 0) && (
            <span className="text-xs text-gray-400">Tidak ada project aktif</span>
          )}
        </div>
      </div>
    </div>
  )
}

// Satu definisi hitungan untuk judul divisi di Beranda:
// berjalan = status aktif selain Hold, hold = status Hold.
function divisionCountLine(projects) {
  const hold = projects.filter(p => p.status === 'HOLD').length
  const running = projects.filter(p => p.status !== 'HOLD' && ACTIVE_STATUSES.includes(p.status)).length
  return `${running} berjalan · ${hold} hold · ${new Date().getFullYear()}`
}

// Tahun project: tanggal mulai acara, atau tanggal dibuat bila tanggal mulai kosong.
function projectYear(p) {
  const d = new Date(p.startDate || p.createdAt)
  return Number.isNaN(d.getTime()) ? null : d.getFullYear()
}

function DivisionSection({ projects, isPH, onProjectUpdate }) {
  const { data: session } = useSession()
  const [allUsers, setAllUsers] = useState([])
  useEffect(() => {
    fetch('/api/team').then(r => r.ok ? r.json() : []).then(d => setAllUsers(Array.isArray(d) ? d : [])).catch(() => {})
  }, [])
  const PIPELINE_STAGES = isPH ? PIPELINE_STAGES_PH : PIPELINE_STAGES_EO
  const active = projects.filter(p => ACTIVE_STATUSES.includes(p.status))
  const countByStatus = {}
  PIPELINE_STAGES.forEach(s => { countByStatus[s.key] = projects.filter(p => p.status === s.key).length })
  // Sort for morning briefing: Pitching -> Waiting Result -> Preparation -> Event Day -> Reporting -> Invoicing
  const briefingActive = [...active].sort((a, b) => BRIEFING_ORDER.indexOf(a.status) - BRIEFING_ORDER.indexOf(b.status))
  const role = session?.user?.role
  const canEditBase = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER'].includes(role)

  return (
    <div className="space-y-4">
      {/* Pipeline overview, ordered to end with Reporting & Invoicing for morning briefing */}
      <div className="card p-5 border-t-4 border-orange-400">
        <h3 className="text-sm font-semibold text-gray-700 mb-4 pb-2 border-b border-gray-100 flex items-center gap-2">Pipeline Project</h3>
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1">
          {PIPELINE_STAGES.map((stage, i) => (
            <Link key={stage.key} href={`/projects?division=${isPH ? 'PH' : 'EVENT'}&status=${stage.key}`} className="group text-center shrink-0 min-w-[60px]">
              <div className="relative">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-orange-50 border-2 border-orange-200 flex items-center justify-center mx-auto text-base font-bold text-orange-600 group-hover:bg-orange-100 group-hover:scale-110 group-hover:border-orange-300 transition-all duration-200">
                  {countByStatus[stage.key]}
                </div>
                {i < PIPELINE_STAGES.length - 1 && (
                  <div className="hidden sm:block absolute top-1/2 -right-1 w-2 h-0.5 bg-gray-200" />
                )}
              </div>
              <p className="text-xs sm:text-xs text-gray-500 mt-1 leading-tight">{stage.label}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* Active projects list — ordered for morning briefing */}
      <div className="card border-t-4 border-emerald-400">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">Project Aktif (urutan briefing)</h3>
          <Link href="/projects" className="text-xs text-orange-500 hover:text-orange-600">Lihat semua</Link>
        </div>
        <div className="divide-y divide-gray-100">
          {briefingActive.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-8">Tidak ada project aktif</p>
          )}
          {ACTIVE_STATUSES.filter(s => briefingActive.some(p => p.status === s)).map(s => {
            const projectsInStatus = briefingActive.filter(p => p.status === s)
            return (
              <details key={s} className="group">
                <summary className={clsx('px-5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none list-none', STATUS_GROUP_COLOR[s] || 'bg-gray-500 text-white')}>
                  <span className="flex items-center gap-2 text-sm font-bold">
                    {STATUS_LABEL[s] || s}
                    <span className="text-xs font-normal opacity-80">({projectsInStatus.length})</span>
                  </span>
                  <span className="text-xs group-open:rotate-180 transition-transform">▼</span>
                </summary>
                <div className="divide-y divide-gray-50 border-t border-gray-50">
                  {projectsInStatus.map(p => (
                    <ProjectRow key={p.id} project={p} canEdit={canEditBase || (role === 'DIRECTOR' && p.division === session?.user?.divisi)} onProjectUpdate={onProjectUpdate} allUsers={allUsers} pipeline={PIPELINE_STAGES} />
                  ))}
                </div>
              </details>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ProjectRow({ project: p, canEdit, onProjectUpdate, allUsers = [], pipeline = PIPELINE_STAGES_EO }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)

  function startEdit() {
    setForm({
      status:    p.status,
      briefDate: p.briefDate ? p.briefDate.slice(0, 10) : '',
      startDate: p.startDate ? p.startDate.slice(0, 10) : '',
      endDate:   p.endDate   ? p.endDate.slice(0, 10)   : '',
      picId:     p.picId || '',
      memberIds: (p.members?.map(m => m.user?.id).filter(Boolean)) || [],
      note:      '',
    })
    setOpen(true)
  }

  function toggleMember(uid) {
    setForm(f => ({
      ...f,
      memberIds: f.memberIds.includes(uid) ? f.memberIds.filter(id => id !== uid) : [...f.memberIds, uid],
    }))
  }

  async function save() {
    setSaving(true)
    const data = {
      status:    form.status,
      briefDate: form.briefDate || null,
      startDate: form.startDate || null,
      endDate:   form.endDate   || null,
      picId:     form.picId     || null,
      memberIds: form.memberIds,
    }
    if (form.note.trim()) {
      data.notes = p.notes
        ? `${p.notes}\n[${new Date().toLocaleDateString('id-ID')}] ${form.note.trim()}`
        : form.note.trim()
    }
    const res = await fetch(`/api/projects/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    setSaving(false)
    if (res.ok) {
      const updated = await res.json()
      // Update lokal — tidak perlu re-fetch seluruh halaman, scroll tetap di tempat
      onProjectUpdate?.({ ...updated, client: p.client, pic: allUsers.find(u => u.id === form.picId) ? { id: form.picId, name: allUsers.find(u => u.id === form.picId)?.name } : p.pic })
      setOpen(false)
    }
    else alert('Gagal menyimpan perubahan')
  }

  return (
    <div className="px-5 py-3.5 hover:bg-gray-50 transition-colors">
      <div className="flex items-start gap-3">
        <Link href={`/projects/${p.id}`} className="flex-1 min-w-0">
          <span className="text-xs text-gray-400 font-mono">{p.code} · {CATEGORY_LABEL[p.category] || p.category}</span>
          <p className="text-sm font-medium text-gray-900 mt-0.5 truncate">{p.name}</p>
          <p className="text-xs text-gray-500">{p.client?.name} · PIC: {p.pic?.name || '-'}</p>
          {(p.startDate || p.endDate) && (
            <p className="text-xs text-orange-500 font-medium mt-0.5">
              {p.startDate ? new Date(p.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '?'}
              {p.endDate && p.endDate !== p.startDate ? ` – ${new Date(p.endDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
            </p>
          )}
        </Link>
        <div className="shrink-0 mt-0.5 flex items-center gap-2">
          {canEdit && (
            <button
              onClick={() => open ? setOpen(false) : startEdit()}
              className="text-xs text-gray-400 hover:text-orange-500 border border-gray-200 rounded px-1.5 py-0.5"
            >
              {open ? 'Tutup' : 'Update'}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-3 p-3 rounded-lg bg-gray-50 border border-gray-100 space-y-3">
          {/* Baris 1: Status */}
          <div>
            <label className="label">Stage / Status</label>
            <select aria-label="Stage / Status" className="select text-sm" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
              {pipeline.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              <option value="DONE">Done</option>
              <option value="FAILED">Failed</option>
              <option value="CANCELED">Canceled</option>
            </select>
          </div>
          {/* Baris 2: Tanggal */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="min-w-0">
              <label className="label">Tgl Brief</label>
              <input aria-label="Tgl Brief" type="date" className="input text-sm" value={form.briefDate} onChange={e => setForm(f => ({ ...f, briefDate: e.target.value }))} />
            </div>
            <div className="min-w-0">
              <label className="label">Tgl Mulai</label>
              <input aria-label="Tgl Mulai" type="date" className="input text-sm" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} />
            </div>
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <label className="label">Tgl Selesai</label>
              <input aria-label="Tgl Selesai" type="date" className="input text-sm" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} />
            </div>
          </div>
          {/* Baris 3: PIC */}
          {allUsers.length > 0 && (
            <div>
              <label className="label">PIC / Project Manager</label>
              <select aria-label="PIC / Project Manager" className="select text-sm" value={form.picId} onChange={e => setForm(f => ({ ...f, picId: e.target.value }))}>
                <option value="">Belum ada PIC</option>
                {allUsers.map(u => <option key={u.id} value={u.id}>{u.name}{u.jobTitle ? ` (${u.jobTitle})` : ''}</option>)}
              </select>
            </div>
          )}
          {/* Baris 4: Anggota Tim */}
          {allUsers.length > 0 && (
            <div>
              <label className="label">Anggota Tim</label>
              <TeamChipsGrouped users={allUsers} selectedIds={form.memberIds || []} onToggle={toggleMember} />
            </div>
          )}
          <div>
            <label className="label">Catatan Tambahan</label>
            <textarea aria-label="Catatan Tambahan" className="input text-sm" rows={2} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Opsional, catatan update ini" />
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={saving} className="btn-primary text-xs px-3 py-1.5">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button onClick={() => setOpen(false)} className="btn-secondary text-xs px-3 py-1.5">Batal</button>
            <Link href={`/projects/${p.id}`} className="text-xs px-3 py-1.5 text-gray-400 hover:text-brand-600 ml-auto">
              Buka Detail
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}

function formatRupiah(n) {
  return 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
}

// Compact display: "Rp 6,6 M" (miliar) / "Rp 234 jt" (juta) / plain rupiah for small values
function formatCompactRupiah(n) {
  const v = Math.round(n || 0)
  const abs = Math.abs(v)
  if (abs >= 1_000_000_000) return `Rp ${(v / 1_000_000_000).toFixed(1).replace('.', ',')} M`
  if (abs >= 1_000_000) return `Rp ${Math.round(v / 1_000_000)} jt`
  return formatRupiah(v)
}

const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function MonthYearSelect({ value, onChange }) {
  const [y, m] = value.split('-').map(Number)
  const years = []
  const nowY = new Date().getFullYear()
  for (let yr = nowY - 2; yr <= nowY + 1; yr++) years.push(yr)
  return (
    <div className="flex items-center gap-1">
      <select className="select text-xs py-1 w-16 px-1" value={m} onChange={e => onChange(`${y}-${String(Number(e.target.value)).padStart(2, '0')}`)}>
        {MONTH_LABEL.map((lbl, i) => <option key={i} value={i + 1}>{lbl}</option>)}
      </select>
      <select className="select text-xs py-1 w-[4.5rem] px-1" value={y} onChange={e => onChange(`${e.target.value}-${String(m).padStart(2, '0')}`)}>
        {years.map(yr => <option key={yr} value={yr}>{yr}</option>)}
      </select>
    </div>
  )
}

const DEBT_ROLES = ['OWNER', 'DIRECTOR', 'FINANCE'] // Hutang termasuk Finance (PPh 21)

function formatRangeLabel(range) {
  const [fy, fm] = range.from.split('-').map(Number)
  const [ty, tm] = range.to.split('-').map(Number)
  if (fy === ty) return fm === tm ? `${MONTH_LABEL[fm - 1]} ${fy}` : `${MONTH_LABEL[fm - 1]}–${MONTH_LABEL[tm - 1]} ${fy}`
  return `${MONTH_LABEL[fm - 1]} ${fy} – ${MONTH_LABEL[tm - 1]} ${ty}`
}

// Ringkasan keuangan: omset sebagai angka utama, nett profit dan piutang di bawahnya,
// angka lain jadi daftar ringkas. Angka yang Rp 0 digabung satu baris supaya tidak memenuhi layar.
function FinanceHero({ data, range, setRange, role }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const showDebt = DEBT_ROLES.includes(role)
  // Biaya project + opex nol: profit otomatis sama dengan omset, beri tahu supaya angkanya tidak menyesatkan.
  const costsMissing = data.totalOmset > 0 && data.aktualNettProfit === data.totalOmset

  const secondary = [
    { key: 'opex', label: 'Opex', value: data.totalOpex, sub: 'biaya operasional', href: '/opex' },
    { key: 'pitchgagal', label: 'Pitch gagal', value: data.pitchGagal.value, sub: `profit hilang ${formatCompactRupiah(data.pitchGagal.lostProfit)}`, href: '/projects?pitchResult=LOSE' },
    { key: 'aset', label: 'Aset', value: data.totalNilaiAset.value, sub: `${data.totalNilaiAset.count} aset tercatat`, href: '/assets' },
    ...(showDebt ? [{ key: 'hutang', label: 'Hutang', value: data.totalHutangAktif.value, sub: `bunga/bln ${formatCompactRupiah(data.totalHutangAktif.monthlyInterest)}`, href: '/debts' }] : []),
  ]
  const zero = secondary.filter(c => !c.value)
  const shown = showAll ? secondary : secondary.filter(c => c.value)

  return (
    <section aria-labelledby="finance-hero-title">
      <div className="flex items-center justify-between gap-3 mb-2">
        <h2 id="finance-hero-title" className="text-base font-semibold text-gray-900">Keuangan</h2>
        <button type="button" onClick={() => setPickerOpen(v => !v)} aria-expanded={pickerOpen}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white border border-gray-200 text-xs font-medium text-brand-700 hover:border-brand-300 active:scale-[0.97] transition-[transform,border-color] duration-150 ease-out">
          <CalendarDaysIcon className="w-4 h-4" aria-hidden="true" />
          {formatRangeLabel(range)}
          <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform duration-200 ease-out ${pickerOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {pickerOpen && (
        <div className="card mb-3 px-4 py-3 flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <span>Dari</span>
          <MonthYearSelect value={range.from} onChange={v => setRange(r => ({ ...r, from: v }))} />
          <span>Sampai</span>
          <MonthYearSelect value={range.to} onChange={v => setRange(r => ({ ...r, to: v }))} />
        </div>
      )}

      <div className="lg:grid lg:grid-cols-3 lg:gap-4 space-y-3 lg:space-y-0">
        <div className="lg:col-span-2 space-y-3">
          <div className="rounded-2xl bg-ink text-white p-5 sm:p-6">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-4">
              <Link href="/finance" className="col-span-2 lg:col-span-1 pb-4 lg:pb-0 border-b lg:border-b-0 lg:border-r border-white/10 group">
                <p className="text-xs text-brand-200">Omset</p>
                <p className="text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums mt-1 group-hover:text-brand-100 transition-colors duration-150">{formatCompactRupiah(data.totalOmset)}</p>
              </Link>
              <Link href="/finance" className="group lg:pl-2">
                <p className="text-xs text-brand-200">Nett profit</p>
                <p className="text-lg font-semibold tabular-nums mt-0.5 group-hover:text-brand-100 transition-colors duration-150">{formatCompactRupiah(data.aktualNettProfit)}</p>
                <p className="text-xs text-brand-200 mt-0.5">ekspektasi {formatCompactRupiah(data.ekspektasiProfit)}</p>
              </Link>
              <Link href="/invoice" className="group">
                <p className="text-xs text-brand-200">Piutang</p>
                <p className="text-lg font-semibold tabular-nums mt-0.5 group-hover:text-brand-100 transition-colors duration-150">{formatCompactRupiah(data.piutang.amount)}</p>
                <p className="text-xs text-brand-200 mt-0.5">{data.piutang.count} invoice belum dibayar</p>
              </Link>
            </div>
          </div>
          {costsMissing && (
            <div className="flex gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-800">
              <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-px" aria-hidden="true" />
              <span>Biaya project dan opex belum diisi, jadi profit sama dengan omset.</span>
            </div>
          )}
        </div>

        <div className="card overflow-hidden self-start divide-y divide-gray-100">
          {shown.map(c => (
            <Link key={c.key} href={c.href} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 active:bg-gray-100 transition-colors duration-150">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-900">{c.label}</p>
                <p className="text-xs text-gray-500 truncate">{c.sub}</p>
              </div>
              <p className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">{formatCompactRupiah(c.value)}</p>
              <ChevronRightIcon className="w-4 h-4 text-gray-400 shrink-0" aria-hidden="true" />
            </Link>
          ))}
          {zero.length > 0 && (
            <button type="button" onClick={() => setShowAll(v => !v)} aria-expanded={showAll}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors duration-150">
              <span className="text-xs text-gray-500">
                {showAll ? 'Sembunyikan yang Rp 0' : `${zero.map(c => c.label).join(', ')}: Rp 0`}
              </span>
              <span className="text-xs font-medium text-brand-700 shrink-0">{showAll ? 'Ringkas' : 'Semua angka'}</span>
            </button>
          )}
        </div>
      </div>
      <p className="text-xs text-gray-400 mt-2">Hanya terlihat oleh Direksi & Management.</p>
    </section>
  )
}

// Satu baris ringkasan: judul + angka utama, ketuk untuk membuka isi lengkapnya.
// Status buka/tutup disimpan di localStorage (kunci yang sama dengan panel lama).
function SummaryRow({ storageKey, icon: Icon, title, figure, extra, children }) {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(storageKey) === 'true' } catch { return false }
  })
  function toggle() {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(storageKey, String(next)) } catch {}
  }
  return (
    <div>
      <button type="button" onClick={toggle} aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 sm:px-5 py-3.5 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors duration-150">
        <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-gray-900">{title}</span>
          {figure && <span className="block text-xs text-gray-500 truncate tabular-nums">{figure}</span>}
        </span>
        {extra}
        <ChevronDownIcon className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && <div className="border-t border-gray-100">{children}</div>}
    </div>
  )
}

function trendFigure(trendsData) {
  const now = new Date()
  const rows = trendsData.revenueTrend || []
  if (trendsData.year === now.getFullYear() && rows[now.getMonth()]) {
    const r = rows[now.getMonth()]
    return `Omset ${MONTH_LABEL[now.getMonth()]} ${formatCompactRupiah((r.EO || 0) + (r.PH || 0))}`
  }
  const total = rows.reduce((sum, r) => sum + (r.EO || 0) + (r.PH || 0), 0)
  return `Omset ${trendsData.year} ${formatCompactRupiah(total)}`
}

function Sparkline({ values }) {
  const max = Math.max(0, ...values)
  if (!(max > 0) || values.length < 2) return null
  const w = 56, h = 20
  const points = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 text-brand-400" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function CashPositionBody({ data }) {
  return (
    <div className="px-5 pb-5 pt-4">
      <div className="flex justify-end mb-2">
        <Link href="/cashflow" className="text-xs font-medium text-brand hover:underline">Kelola Kas</Link>
      </div>
      <div className="mb-4 p-3 rounded-lg bg-gray-50 border border-gray-100">
        <p className="text-xs text-gray-500">Saldo Kas Saat Ini</p>
        <p className={`text-2xl font-bold ${data.cashBalance < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatRupiah(data.cashBalance)}</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
        <div className="p-3 rounded-lg bg-orange-50">
          <p className="text-xs text-gray-500">Menunggu Approval</p>
          <p className="text-lg font-bold text-orange-600">{formatRupiah(data.pendingApproval.amount)}</p>
          <p className="text-xs text-gray-400">{data.pendingApproval.count} pengajuan</p>
        </div>
        <div className="p-3 rounded-lg bg-blue-50">
          <p className="text-xs text-gray-500">Siap Dibayar</p>
          <p className="text-lg font-bold text-blue-600">{formatRupiah(data.readyToPay.amount)}</p>
          <p className="text-xs text-gray-400">{data.readyToPay.count} pengajuan</p>
        </div>
        <div className="p-3 rounded-lg bg-green-50">
          <p className="text-xs text-gray-500">Sudah Dibayar Bulan Ini</p>
          <p className="text-lg font-bold text-green-600">{formatRupiah(data.paidThisMonth.amount)}</p>
          <p className="text-xs text-gray-400">{data.paidThisMonth.count} pembayaran</p>
        </div>
      </div>

      {data.upcoming.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-gray-600 mb-2">Jatuh Tempo 14 Hari ke Depan</p>
          <div className="space-y-1.5">
            {data.upcoming.map(item => (
              <Link key={item.id} href={`/projects/${item.project.id}`} className="flex items-center gap-3 px-3 py-2 rounded-lg border border-gray-100 hover:bg-gray-50 hover:shadow-sm transition-all duration-200">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-800 truncate">{item.label} <span className="text-gray-400">{item.project.name}</span></p>
                  <p className="text-xs text-gray-400">{new Date(item.neededDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-gray-800">{formatRupiah(item.amount)}</p>
                  {item.hasPendingPayment ? (
                    <p className="text-xs text-blue-500">Sudah diajukan</p>
                  ) : (
                    <p className="text-xs text-red-500">Belum diajukan</p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, sub, color }) {
  return (
    <div className="card p-4 hover:shadow-sm hover:-translate-y-0.5 transition-all duration-200">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${color}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </div>
  )
}

function DivisionSummaryCard({ title, projects }) {
  const active = projects.filter(p => ACTIVE_STATUSES.includes(p.status))
  const won = projects.filter(p => p.pitchResult === 'WIN')
  const lose = projects.filter(p => p.pitchResult === 'LOSE')
  const pitchedTotal = won.length + lose.length
  const winRate = pitchedTotal > 0 ? Math.round((won.length / pitchedTotal) * 100) : 0
  const done = projects.filter(p => p.status === 'DONE')

  return (
    <div className="card p-4">
      <h3 className="text-sm font-semibold text-gray-700 mb-3">{title}</h3>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-gray-500">Total Project</p>
          <p className="text-xl font-bold text-gray-900">{projects.length}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Aktif</p>
          <p className="text-xl font-bold text-orange-600">{active.length}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Win Rate</p>
          <p className="text-xl font-bold text-green-600">{winRate}%</p>
          <p className="text-xs text-gray-400">{won.length} dari {pitchedTotal} pitch</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Selesai</p>
          <p className="text-xl font-bold text-blue-600">{done.length}</p>
        </div>
      </div>
    </div>
  )
}

function CashConditionBody({ data }) {
  return (
    <div className="px-5 pb-5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
            <div className="p-3 rounded-lg bg-gray-50 border border-gray-100">
              <p className="text-xs text-gray-500">Saldo Kas Saat Ini</p>
              <p className={`text-2xl font-bold ${data.cashBalance < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatRupiah(data.cashBalance)}</p>
            </div>
            <div className="p-3 rounded-lg bg-orange-50">
              <p className="text-xs text-gray-500">Kebutuhan Dana Menunggu Cair</p>
              <p className="text-2xl font-bold text-orange-600">{formatRupiah(data.pendingDisbursement)}</p>
              <p className="text-xs text-gray-400 mt-0.5">Pengajuan yang sudah disetujui/dalam proses approval</p>
            </div>
          </div>
    </div>
  )
}

function DebtSummaryCard({ data }) {
  const dueItems = [...data.overdue, ...data.dueThisMonth]
  const overdueCount = data.overdue?.length || 0
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="card border-t-4 border-teal-400 overflow-hidden">
      {/* Header — always visible, clickable to expand/collapse */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full p-5 flex items-center justify-between text-left hover:bg-gray-50/60 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div>
            <p className="text-sm font-semibold text-gray-700">Kewajiban Hutang</p>
            <p className="text-xs text-gray-400">{data.activeDebtCount} pinjaman · {dueItems.length} cicilan jatuh tempo{overdueCount > 0 && <span className="ml-1 text-red-500 font-medium">({overdueCount} lewat tenggat)</span>}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-gray-400">Sisa pokok</p>
            <p className="text-sm font-bold text-gray-900">{formatRupiah(data.outstandingPrincipal)}</p>
          </div>
          <span className={`text-gray-400 transition-transform duration-200 text-lg leading-none ${expanded ? 'rotate-180' : ''}`}>⌄</span>
        </div>
      </button>

      {expanded && (
        <div className="px-5 pb-5 border-t border-gray-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 mb-4">
            <div className="p-3 rounded-xl bg-gray-50">
              <p className="text-xs text-gray-500">Sisa Pokok Hutang</p>
              <p className="text-lg font-bold text-gray-900 break-words">{formatRupiah(data.outstandingPrincipal)}</p>
              <p className="text-xs text-gray-400">{data.activeDebtCount} pinjaman aktif</p>
            </div>
            <div className="p-3 rounded-xl bg-orange-50">
              <p className="text-xs text-gray-500">Wajib Dibayar Bulan Ini</p>
              <p className="text-lg font-bold text-orange-600 break-words">{formatRupiah(data.monthlyObligation)}</p>
              <p className="text-xs text-gray-400">{dueItems.length} cicilan</p>
            </div>
          </div>

          {dueItems.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-2">Cicilan Jatuh Tempo</p>
              <div className="space-y-2">
                {dueItems.map(item => {
                  const overdue = new Date(item.dueDate) < new Date()
                  const total = item.principalAmount + item.interestAmount
                  return (
                    <div key={item.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 p-2.5 rounded-lg bg-gray-50">
                      <div className="min-w-0">
                        <p className="text-sm text-gray-800">
                          <span className="break-words">{item.lenderName} · cicilan ke-{item.installmentNo}</span>
                          {overdue && <span className="ml-2 inline-block text-xs px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-medium align-middle">Lewat Tenggat</span>}
                        </p>
                        <p className="text-xs text-gray-400">Jatuh tempo {new Date(item.dueDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })}</p>
                      </div>
                      <p className="text-sm font-semibold text-gray-800 shrink-0">{formatRupiah(total)}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-gray-100">
            <Link href="/debts" className="text-xs font-medium text-brand hover:underline">Kelola Hutang</Link>
          </div>
        </div>
      )}
    </div>
  )
}

function SkeletonBox({ className }) {
  return <div className={`bg-gray-200 animate-pulse rounded-lg ${className}`} />
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-surface">
      <div className="h-12 sticky top-0 z-50" style={{ background: '#0C2532' }} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <SkeletonBox className="h-6 w-32" />
            <SkeletonBox className="h-4 w-48" />
          </div>
          <SkeletonBox className="h-9 w-28" />
        </div>

        <div className="lg:grid lg:grid-cols-3 lg:gap-4 space-y-3 lg:space-y-0">
          <div className="lg:col-span-2 rounded-2xl bg-ink p-5 sm:p-6 space-y-4">
            <div className="h-3 w-16 rounded bg-white/10 animate-pulse" />
            <div className="h-9 w-40 rounded-lg bg-white/10 animate-pulse" />
            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/10">
              <div className="h-10 rounded-lg bg-white/10 animate-pulse" />
              <div className="h-10 rounded-lg bg-white/10 animate-pulse" />
            </div>
          </div>
          <div className="card p-4 space-y-3">
            {[...Array(3)].map((_, i) => <SkeletonBox key={i} className="h-8 w-full" />)}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="card overflow-hidden">
              <div className="px-4 py-3 bg-gray-100">
                <SkeletonBox className="h-5 w-40" />
              </div>
              <div className="grid grid-cols-2 divide-x divide-y divide-gray-100">
                {[...Array(4)].map((_, j) => (
                  <div key={j} className="p-4 space-y-2">
                    <SkeletonBox className="h-3 w-16" />
                    <SkeletonBox className="h-7 w-12" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="card divide-y divide-gray-100">
          <div className="px-5 py-3 flex items-center gap-2">
            <SkeletonBox className="h-5 w-48" />
          </div>
          {[...Array(4)].map((_, i) => (
            <div key={i} className="px-5 py-4 flex items-center gap-3">
              <SkeletonBox className="h-9 w-9 rounded-full shrink-0" />
              <div className="flex-1 space-y-2 min-w-0">
                <SkeletonBox className="h-4 w-3/4" />
                <SkeletonBox className="h-3 w-1/2" />
              </div>
              <SkeletonBox className="h-5 w-16 rounded-full shrink-0" />
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="fixed inset-0 bg-surface flex items-center justify-center z-50">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-gray-500 mt-3">Memuat...</p>
      </div>
    </div>
  )
}
