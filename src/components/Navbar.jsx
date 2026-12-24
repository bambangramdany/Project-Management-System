'use client'
import { useSession, signOut } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import {
  HomeIcon, ClipboardDocumentCheckIcon, CalendarDaysIcon, FolderIcon,
  UsersIcon, ChartBarIcon, StarIcon, TruckIcon, BuildingOfficeIcon, DocumentTextIcon, ReceiptPercentIcon,
  BanknotesIcon, WalletIcon, BookOpenIcon, IdentificationIcon, Cog6ToothIcon, VideoCameraIcon, ChatBubbleLeftRightIcon,
} from '@heroicons/react/24/outline'
import NotificationBell from './NotificationBell'
import MobileNav from './MobileNav'
import { CLIENT_PAGE_ROLES, isFinanceDirector, canManageWaGroup, isWaOnlySettings } from '@/lib/rbac'
import { useProfile } from '@/hooks/useProfile'

// Menu order: Daily → PM → Network → Commercial → Finance → Admin
//
// Kelompok akses:
//   Direksi      : OWNER, DIRECTOR
//   PM/Produser  : PROJECT_MANAGER, PRODUCER
//   Tim Ops      : MEMBER, PRODUCTION
//   Tim Finance  : FINANCE, FINANCE_STAFF
//
// Di HP: menu tanpa group jadi bar bawah (pakai label `tab`), menu ber-group jadi kotak di halaman Menu (pakai label `short`).
//
const NAV_ITEMS = [
  // Semua role
  { href: '/dashboard', label: 'Dashboard',  tab: 'Beranda',  icon: HomeIcon },
  { href: '/my-tasks',  label: 'Tugas Saya', tab: 'Tugas',    icon: ClipboardDocumentCheckIcon },
  { href: '/calendar',  label: 'Kalender',   tab: 'Kalender', icon: CalendarDaysIcon },

  // Direksi + PM/Produser + Tim Ops
  { href: '/projects',  label: 'Projects', tab: 'Projects', icon: FolderIcon }, // semua jabatan; isi tersaring di server (lib/projectAccess)

  // Direksi + PM/Produser + Finance
  { href: '/workload',  label: 'Workload Tim', short: 'Workload', icon: UsersIcon, group: 'Tim', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },

  // Direksi saja
  { href: '/reports',   label: 'Laporan Kinerja', short: 'Laporan', icon: ChartBarIcon, group: 'Tim', roles: ['OWNER', 'DIRECTOR'] },

  // Direksi + PM/Produser + Tim Ops + Finance (self-assessment & pairing)
  { href: '/scores',    label: 'Penilaian', icon: StarIcon, group: 'Tim', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'MEMBER', 'PRODUCTION', 'FINANCE', 'FINANCE_STAFF', 'STAGE_DESIGNER', 'INTERNSHIP', 'PROJECT_OFFICER'] },

  // Network: Direksi + PM/Produser + Finance (Tim Ops tidak perlu Klien)
  { href: '/vendors', label: 'Vendor', icon: TruckIcon, group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'MEMBER', 'PRODUCTION', 'FINANCE', 'PROJECT_OFFICER', 'INTERNSHIP'] },
  { href: '/clients', label: 'Klien',  icon: BuildingOfficeIcon, group: 'Bisnis', roles: CLIENT_PAGE_ROLES },

  // Commercial
  // Fitur buat quotation dihentikan (dibuat di Excel/Google Sheets, lalu di-upload di halaman project)
  { href: '/daftar-quotation', label: 'Daftar Quotation', short: 'No. Quot', icon: DocumentTextIcon, group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },
  { href: '/quotation', label: 'Quotation', disabled: true, icon: DocumentTextIcon, group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },
  { href: '/invoice',   label: 'Invoice',   icon: ReceiptPercentIcon, group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },

  // Finance: Direksi + PM/Produser + Finance
  { href: '/finance',     label: 'Finance',      icon: BanknotesIcon, group: 'Keuangan', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE'] },
  { href: '/finance-ops', label: 'Keuangan Ops', icon: WalletIcon, group: 'Keuangan', roles: ['OWNER', 'DIRECTOR', 'FINANCE'], financeOpsOk: true },

  // Referensi: semua role
  { href: '/peraturan', label: 'SOP & Peraturan', short: 'SOP', icon: BookOpenIcon, group: 'Lainnya' },
  { href: '/hr',        label: 'HR', icon: IdentificationIcon, group: 'Lainnya' },
  { href: '/meeting',   label: 'Meeting', short: 'Meeting', icon: VideoCameraIcon, group: 'Lainnya', also: ['/briefing'] },

  // Admin
  { href: '/settings', label: 'Pengaturan', icon: Cog6ToothIcon, group: 'Lainnya', settingsOnly: true },
]

export default function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const headerRef = useRef(null)
  const { profile } = useProfile()
  const avatarUrl = profile?.avatarUrl || null

  const canSeeAudit = session?.user.role === 'OWNER' || isFinanceDirector(session?.user)
  const canSeeCash = session?.user.role === 'OWNER' || session?.user.role === 'FINANCE' || isFinanceDirector(session?.user)
  const canSeeFinanceStaff = canSeeCash || session?.user.role === 'FINANCE_STAFF'
  const visibleItems = NAV_ITEMS.filter(item => {
    if (item.settingsOnly) return canSeeAudit || canManageWaGroup(session?.user)
    if (item.cashOnly) return canSeeCash
    if (item.financeStaffOk) return canSeeFinanceStaff
    if (item.financeOpsOk) return canSeeCash || session?.user.role === 'DIRECTOR'
    if (item.hrdOnly) return session?.user?.canHrdEvaluate || session?.user?.role === 'OWNER' || isFinanceDirector(session?.user)
    return !item.roles || item.roles.includes(session?.user.role)
  }).map(item => (item.settingsOnly && isWaOnlySettings(session?.user) ? { ...item, label: 'Notifikasi WA', icon: ChatBubbleLeftRightIcon } : item))

  const matches = href => pathname === href || pathname.startsWith(href + '/')
  const isActive = href => matches(href) || (NAV_ITEMS.find(i => i.href === href)?.also || []).some(matches)

  // Menu yang punya group digabung ke satu dropdown; group yang tersisa satu menu tampil sebagai link biasa.
  const navEntries = []
  for (const item of visibleItems) {
    if (!item.group) { navEntries.push({ type: 'link', item }); continue }
    const existing = navEntries.find(e => e.type === 'group' && e.label === item.group)
    if (existing) existing.items.push(item)
    else navEntries.push({ type: 'group', label: item.group, items: [item] })
  }
  const desktopEntries = navEntries.map(e => (e.type === 'group' && e.items.length === 1 ? { type: 'link', item: e.items[0] } : e))
  const mobileMainItems = navEntries.filter(e => e.type === 'link').map(e => e.item)
  const mobileGroups = navEntries.filter(e => e.type === 'group')

  async function stopImpersonating() {
    await fetch('/api/admin/impersonate/stop', { method: 'POST' })
    window.location.href = '/settings'
  }

  return (
    <>
    <nav ref={headerRef} data-app-header aria-label="Menu utama" className="sticky top-0 z-50 bg-ink" style={{ paddingTop: 'calc(env(safe-area-inset-top) + min(env(safe-area-inset-top), 1rem))' }}>
      {/* Mode app di iPhone: efek blur status bar iOS menjulur ke bawah safe area, jadi isi header diberi jarak tambahan. Di browser biasa nilainya 0. */}

      {session?.user.impersonating && (
        <div className="bg-amber-400 text-ink-900 text-xs text-center py-1 px-2 flex items-center justify-center gap-2 font-semibold">
          <span>Mode pengawasan: melihat sebagai <strong>{session.user.name}</strong></span>
          <button onClick={stopImpersonating} className="underline">Kembali ke akun saya</button>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center h-12 gap-3">
          <Link href="/dashboard" className="flex items-center gap-2 font-bold text-white shrink-0">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs font-black shadow-sm"
                 style={{ background: '#25536A' }}>W</div>
            <span className="hidden sm:block text-sm font-bold tracking-wide">Watermark PM</span>
          </Link>

          <ul className="hidden lg:flex flex-1 items-center gap-0.5 mx-2">
            {desktopEntries.map(entry => entry.type === 'link' ? (
              <li key={entry.item.href}>
                <Link
                  href={entry.item.href}
                  aria-current={isActive(entry.item.href) ? 'page' : undefined}
                  className={clsx(
                    'block px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap',
                    isActive(entry.item.href) ? 'text-white shadow-sm' : 'text-brand-200 hover:text-white hover:bg-white/10'
                  )}
                  style={isActive(entry.item.href) ? { background: '#25536A' } : {}}
                >
                  {entry.item.label}
                </Link>
              </li>
            ) : (
              <li key={entry.label}>
                <NavGroup label={entry.label} items={entry.items} isActive={isActive} pathname={pathname} />
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2 ml-auto shrink-0">
            {session && <NotificationBell />}
            {session && (
              <div className="hidden sm:flex items-center gap-2">
                <Link href="/profile" aria-label="Profil saya" className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center text-xs font-bold text-white shadow-sm hover:opacity-80 transition-opacity shrink-0"
                     style={!avatarUrl ? { background: '#25536A' } : {}}>
                  {avatarUrl
                    ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                    : session.user.name?.[0]?.toUpperCase()
                  }
                </Link>
                <Link href="/profile" className="hidden xl:inline text-xs text-brand-200 hover:text-white font-medium transition-colors">
                  {session.user.name}
                </Link>
                <button onClick={() => signOut({ callbackUrl: '/login' })}
                        className="text-xs text-brand-200 hover:text-white transition-colors">
                  Keluar
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

    </nav>

    {session && (
      <MobileNav
        mainItems={mobileMainItems}
        groups={mobileGroups}
        isActive={isActive}
        pathname={pathname}
        user={session.user}
        avatarUrl={avatarUrl}
        headerRef={headerRef}
      />
    )}
    </>
  )
}

function NavGroup({ label, items, isActive, pathname }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const buttonRef = useRef(null)
  const groupActive = items.some(i => isActive(i.href))
  const menuId = `menu-${label.toLowerCase()}`

  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    function onPointer(e) { if (!wrapRef.current?.contains(e.target)) setOpen(false) }
    function onKey(e) {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus() }
    }
    function onFocus(e) { if (!wrapRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
    }
  }, [open])

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(o => !o)}
        className={clsx(
          'flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap',
          groupActive ? 'text-white shadow-sm' : 'text-brand-200 hover:text-white hover:bg-white/10',
          open && !groupActive && 'bg-white/10 text-white'
        )}
        style={groupActive ? { background: '#25536A' } : {}}
      >
        {label}
        <svg className={clsx('w-3 h-3 transition-transform', open && 'rotate-180')} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <ul id={menuId} className="absolute left-0 top-full mt-1 min-w-[12rem] bg-white rounded-xl border border-brand-100 shadow-lg py-1 z-50">
          {items.map(item => (
            <li key={item.href}>
              {item.disabled ? (
                <span aria-disabled="true" title="Fitur buat quotation dinonaktifkan"
                  className="block px-4 py-2.5 text-sm text-gray-400 opacity-60 cursor-not-allowed select-none">
                  {item.label}
                </span>
              ) : (
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={clsx(
                  'block px-4 py-2.5 text-sm transition-colors',
                  isActive(item.href) ? 'font-semibold text-brand-800 bg-brand-50' : 'text-gray-700 hover:bg-brand-50 hover:text-brand-800'
                )}
              >
                {item.label}
              </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
