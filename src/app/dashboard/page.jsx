'use client'
import { useEffect, useState, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import PushPrompt from '@/components/PushPrompt'
import { StatusBadge } from '@/components/StatusBadge'
import { ACTIVE_STATUSES, WON_STATUSES } from '@/lib/constants'
import { HEALTH_LABEL } from '@/lib/health'
import { isFinanceDirector } from '@/lib/rbac'
import { isWorkDay } from '@/lib/holidays'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { projectLabel } from '@/lib/projectLabel'
import { ChartBarIcon, UsersIcon, WalletIcon, BanknotesIcon, VideoCameraIcon, CalendarDaysIcon, ChevronDownIcon, ChevronRightIcon, ExclamationTriangleIcon, LockClosedIcon } from '@heroicons/react/24/outline'
const RevenueTrendCharts = dynamic(() => import('@/components/RevenueTrendChart'), { ssr: false })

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

  // Tanggal & jam WIB (toISOString() saja masih tanggal kemarin sebelum 07.00 WIB)
  const wibNow = new Date(Date.now() + 7 * 3600 * 1000)
  const today = wibNow.toISOString().slice(0, 10)
  const beforeBriefingClose = wibNow.getUTCHours() + wibNow.getUTCMinutes() / 60 <= 8 + 10 / 60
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

  // Hadir briefing tercatat otomatis saat masuk ruang. Banner hilang setelah masuk atau setelah ruang ditutup 08.10.
  if (!isWeekend && isWorkDay(today) && beforeBriefingClose && briefingLog === null) {
    banners.push({
      icon: VideoCameraIcon,
      title: 'Morning Briefing 08.00 WIB',
      sub: 'Ruang ditutup 08.10, masuk sekarang',
      action: 'Masuk',
      link: '/briefing',
    })
  }

  if (needsFin && finLog === null) {
    banners.push({
      icon: BanknotesIcon,
      title: 'Meeting Keuangan Jumat',
      sub: 'Catatan AR/AP minggu ini belum diisi',
      action: 'Isi',
      link: '/programs',
    })
  }

  if (banners.length === 0) return null

  // Pengingat tampil sebagai baris, sama dengan baris ringkasan di bawahnya (ikon dalam kotak brand-50,
  // judul + keterangan, aksi teks di kanan), supaya tidak jadi kotak biru yang lepas dari desain Beranda.
  return (
    <div className="card overflow-hidden divide-y divide-gray-100">
      {banners.map(b => (
        <Link key={b.link + b.title} href={b.link}
          className="flex items-center gap-3 px-4 sm:px-5 py-3 hover:bg-gray-50 active:bg-gray-100 transition-colors duration-150">
          <span className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0" aria-hidden="true">
            <b.icon className="w-5 h-5" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-gray-900">{b.title}</span>
            <span className="block text-xs text-gray-500">{b.sub}</span>
          </span>
          <span className="shrink-0 inline-flex items-center gap-0.5 text-sm font-semibold text-brand-700">
            {b.action}
            <ChevronRightIcon className="w-4 h-4" aria-hidden="true" />
          </span>
        </Link>
      ))}
    </div>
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

  // Collapsible section state (alerts) — default closed
  const [alertsOpen, setAlertsOpen] = useState(() => { try { return localStorage.getItem('dash_alerts_open') === 'true' } catch { return false } })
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

  // Statistik Tim dan Pencapaian Saya hanya menghitung project tahun berjalan.
  const currentYear = jakartaYear(Date.now())
  const thisYearProjects = projects.filter(p => projectYear(p) === currentYear)
  const attentionProjects = projects.filter(p => p.health && ['red', 'yellow'].includes(p.health.level))
    .sort((a, b) => attentionRank(a.health) - attentionRank(b.health))

  const uid = session?.user?.id
  const role = session?.user?.role
  const myProjects = thisYearProjects.filter(p =>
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
  // Direksi (OWNER, DIRECTOR; sama dengan grup Direksi di teamGroups.js) tidak perlu blok Pencapaian Saya.
  const isDireksi = ['OWNER', 'DIRECTOR'].includes(role)

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6">

        <AnnouncementBanner />
        <DisciplinaryBanner />
        <ProgramReminderBanner session={session} />
        <PushPrompt session={session} />

        {/* Di HP judul dan tombol satu baris supaya tampilan awal Beranda muat tanpa scroll. */}
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-gray-900">Dashboard</h1>
            <p className="text-xs sm:text-sm text-gray-500 truncate">Selamat datang, {session?.user.name}</p>
          </div>
          <div className="flex gap-1.5 sm:gap-2 shrink-0">
            {['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER'].includes(session?.user?.role) && (
              <Link href="/admin/audit"
                className="inline-flex items-center whitespace-nowrap text-xs sm:text-sm h-9 px-2.5 sm:px-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 font-medium">
                Audit Data
              </Link>
            )}
            {isLeadRole && (
              <Link href="/projects/new" className="btn-primary inline-flex items-center whitespace-nowrap h-9 py-0 max-sm:px-2.5 max-sm:text-xs">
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
              <SummaryRow storageKey="dash_stats_open" defaultOpen="desktop" icon={UsersIcon} title="Statistik Tim"
                figure={`${teamStats.year} · ${teamStats.all.active} project aktif · win rate ${teamStats.all.winRate !== null && teamStats.all.winRate !== undefined ? `${teamStats.all.winRate}%` : '-'}`}>
                <TeamStatsBody data={teamStats} />
                {/* Personal — hidden for Direksi and Finance/HRD */}
                {!isFinanceHrd && !isDireksi && (
                  <div className="px-4 sm:px-5 pb-5">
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
                                    <span className="truncate max-w-[160px]">{projectLabel(p)}</span>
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
                  </div>
                )}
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
          <section aria-labelledby="dash-alerts-title">
            <button type="button" onClick={() => toggleSection('dash_alerts_open', setAlertsOpen)} aria-expanded={alertsOpen}
              className="w-full flex items-center justify-between gap-3 py-2 text-left">
              <h2 id="dash-alerts-title" className="text-base font-semibold text-gray-900">
                Perlu tindakan segera
                <span className="ml-1.5 font-normal text-gray-400 tabular-nums">{((piutangAlerts?.count ?? 0) > 0 ? 1 : 0) + ((pendingPRCount?.count ?? 0) > 0 ? 1 : 0)}</span>
              </h2>
              <ChevronDownIcon className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ease-out ${alertsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {alertsOpen && <div className="border-b border-gray-200">
              {(piutangAlerts?.count ?? 0) > 0 && (
                <Link href="/finance" className="flex items-center gap-4 px-1 py-3 border-t border-gray-200 hover:bg-white/70 active:bg-white transition-colors duration-150 group">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 group-hover:text-red-700">Piutang jatuh tempo</p>
                    <p className="text-xs text-gray-500">{piutangAlerts.count} invoice melewati batas waktu pembayaran</p>
                  </div>
                  <p className="text-base font-semibold text-red-700 tabular-nums shrink-0">
                    {formatCompactRupiah(piutangAlerts.total)}
                  </p>
                </Link>
              )}
              {(pendingPRCount?.count ?? 0) > 0 && (
                <Link href="/finance" className="flex items-center gap-4 px-1 py-3 border-t border-gray-200 hover:bg-white/70 active:bg-white transition-colors duration-150 group">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 group-hover:text-amber-700">Pengajuan menunggu approval</p>
                    <p className="text-xs text-gray-500">{pendingPRCount.count} payment request belum disetujui</p>
                  </div>
                  <p className="text-base font-semibold text-amber-700 tabular-nums shrink-0">
                    {formatCompactRupiah(pendingPRCount.total)}
                  </p>
                </Link>
              )}
            </div>}
          </section>
        )}

        {/* Debt obligations — Owner / Finance / Directors */}
        {debtSummary && debtSummary.activeDebtCount > 0 && <DebtSummaryCard data={debtSummary} />}

        {attentionProjects.length > 0 && (
          <section aria-labelledby="dash-attention-title">
            <h2 id="dash-attention-title" className="text-base font-semibold text-gray-900 py-2">
              Perlu perhatian
              <span className="ml-1.5 font-normal text-gray-400 tabular-nums">{attentionProjects.length}</span>
            </h2>
            <div className="border-b border-gray-200">
              {attentionProjects.map(p => {
                const lead = attentionLead(p.health)
                const tone = p.health.level === 'red' ? 'text-red-700' : 'text-amber-700'
                return (
                  <Link key={p.id} href={`/projects/${p.id}`}
                    className="flex items-center gap-3 px-1 py-3 border-t border-gray-200 hover:bg-white/70 active:bg-white transition-colors duration-150">
                    <div className={`w-[4.5rem] shrink-0 ${tone}`}>
                      <p className="text-lg font-semibold leading-tight tabular-nums whitespace-nowrap">{lead.big}</p>
                      <p className="text-xs leading-tight">{lead.small}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{projectLabel(p)}</p>
                      <p className="text-xs text-gray-500 truncate">{attentionDetail(p)}</p>
                    </div>
                    <ChevronRightIcon className="w-4 h-4 text-gray-300 shrink-0" aria-hidden="true" />
                  </Link>
                )
              })}
            </div>
          </section>
        )}

      </main>
    </div>
  )
}

const STAGE_COLUMNS = [
  ['HOLD', 'Hold'], ['PITCHING', 'Pitching'], ['WAITING_PITCH_RESULT', 'Waiting Result'], ['PREPARATION', 'Preparation'],
  ['EVENT_DAY', 'Project Day'], ['POST_PRODUCTION', 'Post Production'], ['REPORTING', 'Reporting'], ['INVOICING', 'Invoicing'],
]

// Isi Statistik Tim: satu baris angka utama, lalu tabel posisi project aktif per tahap.
// Laptop: baris = tim. HP: baris = tahap, supaya muat tanpa geser ke samping.
function TeamStatsBody({ data }) {
  const { all, eo, ph, year } = data
  const teams = [
    { key: 'ALL', label: 'Keseluruhan', short: 'Semua', stats: all },
    { key: 'EVENT', label: 'Event Organizer', short: 'EO', stats: eo },
    { key: 'PH', label: 'Production House', short: 'PH', stats: ph },
  ]
  // Sisa di luar aktif dan selesai hanya bisa FAILED atau CANCELED.
  const closed = s => s.total - s.active - s.done
  const split = pick => `EO ${pick(eo)} · PH ${pick(ph)}`
  const metrics = [
    { label: 'Total project', value: all.total, sub: split(s => s.total) },
    { label: 'Sedang berjalan', value: all.active, sub: split(s => s.active) },
    { label: 'Selesai', value: all.done, sub: split(s => s.done) },
    { label: 'Gagal / batal', value: closed(all), sub: split(closed) },
    { label: 'Win rate', value: all.winRate !== null ? `${all.winRate}%` : '-', sub: all.pitched > 0 ? <>{split(s => `${s.won}/${s.pitched}`)}<span className="max-sm:sr-only"> pitch</span></> : 'belum ada hasil pitch' },
  ]
  const [topKey, topLabel] = STAGE_COLUMNS.reduce((best, s) => (all.pipeline[s[0]] > all.pipeline[best[0]] ? s : best))
  const cell = (team, stage, label) => <StageCell team={team} stage={stage} label={label} year={year} />

  return (
    <div>
      <div className="overflow-hidden border-b border-gray-100">
        <dl className="grid grid-cols-2 lg:grid-cols-5 -mr-px -mb-px">
          {metrics.map((m, i) => (
            <div key={m.label}
              className={`px-4 sm:px-5 py-3 lg:py-4 border-r border-b border-gray-100 ${i === 0 ? 'max-lg:col-span-2 max-lg:flex max-lg:items-baseline max-lg:gap-2' : ''}`}>
              <dt className="text-xs text-gray-500">{m.label}</dt>
              <dd className="text-xl lg:text-2xl font-semibold tracking-tight tabular-nums text-gray-900 mt-0.5">{m.value}</dd>
              <dd className={`text-xs text-gray-500 tabular-nums mt-0.5 ${i === 0 ? 'max-lg:ml-auto' : ''}`}>{m.sub}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="px-4 sm:px-5 py-4 sm:py-5">
        {all.active === 0 ? (
          <p className="text-sm text-gray-500">Tidak ada project aktif di tahun {year}.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">Posisi {all.active} project aktif</h3>
                <p className="text-xs text-gray-500 mt-0.5">Terbanyak di {topLabel}: {all.pipeline[topKey]} dari {all.active} project</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500 whitespace-nowrap">
                <span>Porsi project aktif tim</span>
                <span className="flex gap-[3px]" aria-hidden="true">
                  {['bg-brand-50', 'bg-brand-100', 'bg-brand-200', 'bg-brand-600'].map(c => <span key={c} className={`w-4 h-2.5 rounded-[3px] ${c}`} />)}
                </span>
                <span>40% ke atas</span>
              </div>
            </div>

            <table className="hidden lg:table w-full table-fixed border-separate border-spacing-0">
              <thead>
                <tr className="text-xs text-gray-500 align-bottom">
                  <th scope="col" className="w-[17%] pb-2 pr-3 text-left font-medium">Tim</th>
                  {STAGE_COLUMNS.map(([key, label]) => <th key={key} scope="col" className="px-1 pb-2 text-center font-medium">{label}</th>)}
                  <th scope="col" className="w-[8%] pb-2 pl-2 text-right font-medium">Aktif</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((team, i) => {
                  const line = `border-t ${i < 2 ? 'border-gray-200' : 'border-gray-100'}`
                  return (
                    <tr key={team.key}>
                      <th scope="row" className={`${line} py-1 pr-3 text-left text-sm text-gray-900 ${i === 0 ? 'font-semibold' : 'font-medium'}`}>{team.label}</th>
                      {STAGE_COLUMNS.map(([key, label]) => <td key={key} className={`${line} px-0.5 py-1`}>{cell(team, key, label)}</td>)}
                      <td className={`${line} py-1 pl-2 text-right text-sm font-semibold tabular-nums text-gray-900`}>{team.stats.active}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <table className="lg:hidden w-full table-fixed border-separate border-spacing-0">
              <thead>
                <tr className="text-xs text-gray-500">
                  <th scope="col" className="w-[40%] pb-2 text-left font-medium">Tahap</th>
                  {teams.map(team => <th key={team.key} scope="col" className="pb-2 text-center font-medium">{team.short}</th>)}
                </tr>
              </thead>
              <tbody>
                {STAGE_COLUMNS.map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row" className="border-t border-gray-100 py-0.5 pr-2 text-left text-sm font-medium text-gray-900">{label}</th>
                    {teams.map(team => <td key={team.key} className="border-t border-gray-100 p-0.5">{cell(team, key, label)}</td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-sm font-semibold text-gray-900">
                  <th scope="row" className="border-t border-gray-200 pt-3 text-left font-semibold">Aktif</th>
                  {teams.map(team => <td key={team.key} className="border-t border-gray-200 pt-3 text-center tabular-nums">{team.stats.active}</td>)}
                </tr>
              </tfoot>
            </table>
          </>
        )}
      </div>
    </div>
  )
}

// Satu kotak jumlah project. Makin gelap, makin besar porsinya dari project aktif tim itu.
function StageCell({ team, stage, label, year }) {
  const count = team.stats.pipeline[stage]
  const box = 'flex items-center justify-center h-11 lg:h-10 rounded-lg tabular-nums'
  if (count === 0) {
    // Alur EO tidak punya tahap Post Production (EO_STATUS_PIPELINE).
    const noStage = team.key === 'EVENT' && stage === 'POST_PRODUCTION'
    return <span className={`${box} text-gray-500 ${noStage ? 'text-xs' : 'text-sm'}`} title={noStage ? 'EO tidak punya tahap ini' : undefined}>{noStage ? 'n/a' : 0}</span>
  }
  const share = count / team.stats.active
  const tone = share >= 0.4 ? 'bg-brand-600 text-white' : share >= 0.25 ? 'bg-brand-200 text-brand-900' : share >= 0.1 ? 'bg-brand-100 text-brand-900' : 'bg-brand-50 text-brand-900'
  return (
    <Link href={`/projects?division=${team.key}&year=${year}&status=${stage}`} aria-label={`${team.label}, ${label}: ${count} project`}
      className={`${box} ${tone} text-sm font-semibold hover:ring-2 hover:ring-inset hover:ring-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-500 transition-shadow duration-150`}>
      {count}
    </Link>
  )
}

// Tahun menurut waktu Jakarta, sama dengan api/dashboard/team-stats dan filter tahun di halaman Projects.
function jakartaYear(date) {
  const t = new Date(date).getTime()
  return Number.isNaN(t) ? null : new Date(t + 7 * 60 * 60 * 1000).getUTCFullYear()
}

// Tahun project: tanggal mulai acara, atau tanggal dibuat bila tanggal mulai kosong.
function projectYear(p) {
  const d = p.startDate || p.createdAt
  return d ? jakartaYear(d) : null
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
    { key: 'opex', label: 'Opex', value: data.totalOpex, sub: 'biaya operasional', zeroSub: 'belum ada opex tercatat', href: '/opex' },
    { key: 'pitchgagal', label: 'Pitch gagal', value: data.pitchGagal.value, sub: `profit hilang ${formatCompactRupiah(data.pitchGagal.lostProfit)}`, zeroSub: data.pitchGagal.count ? `${data.pitchGagal.count} pitch kalah, nilai belum diisi` : 'tidak ada pitch kalah', href: '/projects?pitchResult=LOSE' },
    { key: 'aset', label: 'Aset', value: data.totalNilaiAset.value, sub: `${data.totalNilaiAset.count} aset tercatat`, zeroSub: data.totalNilaiAset.count ? `${data.totalNilaiAset.count} aset tercatat` : 'belum ada aset tercatat', href: '/assets' },
    ...(showDebt ? [{ key: 'hutang', label: 'Hutang', value: data.totalHutangAktif.value, sub: `bunga/bln ${formatCompactRupiah(data.totalHutangAktif.monthlyInterest)}`, zeroSub: data.totalHutangAktif.count ? `bunga/bln ${formatCompactRupiah(data.totalHutangAktif.monthlyInterest)}` : 'tidak ada hutang aktif', href: '/debts' }] : []),
  ]
  const zero = secondary.filter(c => !c.value)
  const shown = showAll ? secondary : secondary.filter(c => c.value)

  return (
    <section aria-labelledby="finance-hero-title">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="min-w-0">
          <h2 id="finance-hero-title" className="text-base font-semibold text-gray-900">Keuangan</h2>
          <p className="text-xs text-gray-400 flex items-center gap-1">
            <LockClosedIcon className="w-3 h-3" aria-hidden="true" />
            Direksi & Management
          </p>
        </div>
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

      {/* Desktop: satu blok navy selebar layar, Opex sampai Hutang jadi pita di bawahnya. HP: daftar terpisah seperti biasa. */}
      <div className="space-y-3">
        <div>
          <div className="rounded-2xl bg-ink text-white p-4 sm:p-6 overflow-hidden">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3 sm:gap-y-4">
              <Link href="/finance" className="col-span-2 lg:col-span-1 pb-3 sm:pb-4 lg:pb-0 border-b lg:border-b-0 lg:border-r border-white/10 group max-sm:flex max-sm:items-baseline max-sm:justify-between">
                <p className="text-xs text-brand-200">Omset</p>
                <p className="text-2xl sm:text-4xl font-semibold tracking-tight tabular-nums sm:mt-1 group-hover:text-brand-100 transition-colors duration-150">{formatCompactRupiah(data.totalOmset)}</p>
              </Link>
              <Link href="/finance" className="group lg:pl-2">
                <p className="text-xs text-brand-200">Nett profit</p>
                <p className="text-base sm:text-lg font-semibold tabular-nums mt-0.5 group-hover:text-brand-100 transition-colors duration-150">{formatCompactRupiah(data.aktualNettProfit)}</p>
                <p className="text-xs text-brand-200 mt-0.5">ekspektasi {formatCompactRupiah(data.ekspektasiProfit)}</p>
              </Link>
              <Link href="/invoice" className="group">
                <p className="text-xs text-brand-200">Piutang</p>
                <p className="text-base sm:text-lg font-semibold tabular-nums mt-0.5 group-hover:text-brand-100 transition-colors duration-150">{formatCompactRupiah(data.piutang.amount)}</p>
                <p className="text-xs text-brand-200 mt-0.5">{data.piutang.count} invoice belum dibayar</p>
              </Link>
            </div>
            {costsMissing && (
              <p className="flex gap-1.5 mt-3 text-xs text-amber-300">
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Biaya &amp; opex belum diisi, profit = omset</span>
                <span className="hidden sm:inline">Biaya project dan opex belum diisi, jadi profit sama dengan omset.</span>
              </p>
            )}
            <div className={`hidden lg:grid ${secondary.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} -mx-6 -mb-6 mt-5 bg-ink-700 divide-x divide-white/[0.08]`}>
              {secondary.map(c => (
                <Link key={c.key} href={c.href} className="group px-6 py-4 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-200 transition-colors duration-150">
                  <p className="text-xs text-brand-200">{c.label}</p>
                  <p className={`text-base font-semibold tabular-nums mt-0.5 transition-colors duration-150 ${c.value ? 'text-white group-hover:text-brand-100' : 'text-brand-300'}`}>{formatCompactRupiah(c.value)}</p>
                  <p className="text-xs text-brand-300 mt-0.5 truncate">{c.value ? c.sub : c.zeroSub}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="card overflow-hidden lg:hidden divide-y divide-gray-100">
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
              className="w-full flex items-center justify-between gap-3 px-4 py-2.5 sm:py-3 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors duration-150">
              <span className="text-xs text-gray-500">
                {showAll ? 'Sembunyikan yang Rp 0' : `${zero.map(c => c.label).join(', ')}: Rp 0`}
              </span>
              <span className="text-xs font-medium text-brand-700 shrink-0">{showAll ? 'Ringkas' : 'Semua angka'}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

// Satu baris ringkasan: judul + angka utama, ketuk untuk membuka isi lengkapnya.
// Status buka/tutup disimpan di localStorage (kunci yang sama dengan panel lama).
function SummaryRow({ storageKey, icon: Icon, title, figure, extra, children, defaultOpen = false }) {
  const [open, setOpen] = useState(() => {
    try {
      // defaultOpen="desktop": terbuka di laptop, tertutup di HP supaya tampilan awal muat tanpa scroll.
      const fallback = defaultOpen === 'desktop' ? window.matchMedia('(min-width: 1024px)').matches : defaultOpen
      const saved = localStorage.getItem(storageKey)
      return saved === null ? fallback : saved === 'true'
    } catch { return defaultOpen === true }
  })
  function toggle() {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(storageKey, String(next)) } catch {}
  }
  return (
    <div>
      <button type="button" onClick={toggle} aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 sm:px-5 py-2.5 sm:py-3.5 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors duration-150">
        <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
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

// Kolom kiri daftar "Perlu perhatian": angka yang paling mendesak untuk project itu.
function attentionLead(h) {
  if (h.daysToEvent !== null && h.daysToEvent !== undefined) return { big: `H-${h.daysToEvent}`, small: 'project' }
  if (h.overdueCount > 0) return { big: `${h.overdueCount} ${h.overdueCount > 1 ? 'tasks' : 'task'}`, small: 'late' }
  if (h.overrunPct > 0) return { big: `${h.overrunPct}%`, small: 'over budget' }
  return { big: '!', small: HEALTH_LABEL[h.level] || '' }
}

// Keterangan di bawah nama project, tanpa mengulang angka yang sudah tampil di kolom kiri.
function attentionDetail(p) {
  const h = p.health
  if (h.daysToEvent === undefined) return h.reasons.join(' · ')
  const lead = h.daysToEvent !== null ? 'event' : h.overdueCount > 0 ? 'task' : 'budget'
  const parts = []
  if (h.daysToEvent !== null) parts.push(`Event, status masih ${p.status}`)
  if (h.overdueCount > 0) parts.push(lead === 'task' ? 'Task lewat deadline' : `${h.overdueCount} task lewat deadline`)
  if (h.overrunPct > 0) parts.push(lead === 'budget' ? 'Budget melebihi rencana' : `Budget over ${h.overrunPct}%`)
  return parts.join(' · ')
}

// Urutan: Kritis dulu, lalu event terdekat, lalu task telat terbanyak.
function attentionRank(h) {
  const level = h.level === 'red' ? 0 : 1
  const days = h.daysToEvent ?? 99
  const overdue = Math.min(h.overdueCount || 0, 99)
  return level * 100000 + days * 1000 + (99 - overdue)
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
                  <p className="text-sm text-gray-800 truncate">{item.label} <span className="text-gray-400">{projectLabel(item.project)}</span></p>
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
    <section aria-labelledby="dash-debt-title">
      {/* Judul selalu tampil, ketuk untuk membuka rincian */}
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        className="w-full py-2 flex items-center justify-between text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <h2 id="dash-debt-title" className="text-base font-semibold text-gray-900">Kewajiban hutang</h2>
            <p className="text-xs text-gray-500">{data.activeDebtCount} pinjaman · {dueItems.length} cicilan jatuh tempo{overdueCount > 0 && <span className="ml-1 text-red-700 font-medium">({overdueCount} lewat tenggat)</span>}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          <div className="text-right">
            <p className="text-xs text-gray-500">Sisa pokok</p>
            <p className="text-base font-semibold text-gray-900 tabular-nums">{formatCompactRupiah(data.outstandingPrincipal)}</p>
          </div>
          <ChevronDownIcon className={`w-4 h-4 text-gray-400 transition-transform duration-200 ease-out ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
        </div>
      </button>

      {expanded && (
        <div className="pb-2 border-t border-gray-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 mb-4">
            <div className="p-3 rounded-xl bg-white">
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
                    <div key={item.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 p-2.5 rounded-lg bg-white">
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

          <div className="mt-4">
            <Link href="/debts" className="text-xs font-medium text-brand hover:underline">Kelola Hutang</Link>
          </div>
        </div>
      )}
    </section>
  )
}

function SkeletonBox({ className }) {
  return <div className={`bg-gray-200 animate-pulse rounded-lg ${className}`} />
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-surface">
      <div className="h-12 sticky top-0 z-50" style={{ background: '#0C2532' }} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6">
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
