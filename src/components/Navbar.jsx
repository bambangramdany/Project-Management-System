'use client'
import { useSession, signOut } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import NotificationBell from './NotificationBell'
import { isFinanceDirector } from '@/lib/rbac'
import { useProfile } from '@/hooks/useProfile'

// ── Menu order: Daily → PM → Network → Commercial → Finance → Admin ──────────
//
// Kelompok akses:
//   Direksi      : OWNER, DIRECTOR
//   PM/Produser  : PROJECT_MANAGER, PRODUCER
//   Tim Ops      : MEMBER, PRODUCTION
//   Tim Finance  : FINANCE, FINANCE_STAFF
//
const NAV_ITEMS = [
  // ── Semua role ──
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/my-tasks',  label: 'Tugas Saya' },
  { href: '/calendar',  label: 'Kalender' },

  // ── Direksi + PM/Produser + Tim Ops ──
  { href: '/projects',  label: 'Projects' }, // semua jabatan; isi tersaring di server (lib/projectAccess)

  // ── Direksi + PM/Produser + Finance ──
  { href: '/workload',  label: 'Workload Tim', group: 'Tim', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },

  // ── Direksi saja ──
  { href: '/reports',   label: 'Laporan Kinerja', group: 'Tim', roles: ['OWNER', 'DIRECTOR'] },

  // ── Direksi + PM/Produser + Tim Ops + Finance (self-assessment & pairing) ──
  { href: '/scores',    label: 'Penilaian', group: 'Tim', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'MEMBER', 'PRODUCTION', 'FINANCE', 'FINANCE_STAFF', 'STAGE_DESIGNER', 'INTERNSHIP', 'PROJECT_OFFICER'] },

  // ── Network: Direksi + PM/Produser + Finance (Tim Ops tidak perlu Klien) ──
  { href: '/vendors', label: 'Vendor', group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'MEMBER', 'PRODUCTION', 'FINANCE', 'PROJECT_OFFICER', 'INTERNSHIP'] },
  { href: '/clients', label: 'Klien',  group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE'] },

  // ── Commercial ──
  { href: '/quotation', label: 'Quotation', group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },
  { href: '/invoice',   label: 'Invoice',   group: 'Bisnis', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'] },

  // ── Finance: Direksi + PM/Produser + Finance ──
  { href: '/finance',     label: 'Finance',      group: 'Keuangan', roles: ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE'] },
  { href: '/finance-ops', label: 'Keuangan Ops', group: 'Keuangan', roles: ['OWNER', 'DIRECTOR', 'FINANCE'], financeOpsOk: true },

  // ── Referensi: semua role ──
  { href: '/peraturan', label: 'SOP & Peraturan', group: 'Lainnya' },
  { href: '/hr',        label: 'HR', group: 'Lainnya' },

  // ── Admin ──
  { href: '/settings', label: 'Pengaturan', group: 'Lainnya', settingsOnly: true },
]

export default function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)
  const { profile } = useProfile()
  const avatarUrl = profile?.avatarUrl || null

  const canSeeAudit = session?.user.role === 'OWNER' || isFinanceDirector(session?.user)
  const canSeeCash = session?.user.role === 'OWNER' || session?.user.role === 'FINANCE' || isFinanceDirector(session?.user)
  const canSeeFinanceStaff = canSeeCash || session?.user.role === 'FINANCE_STAFF'
  const visibleItems = NAV_ITEMS.filter(item => {
    if (item.settingsOnly) return session?.user.role === 'OWNER' || canSeeAudit
    if (item.cashOnly) return canSeeCash
    if (item.financeStaffOk) return canSeeFinanceStaff
    if (item.financeOpsOk) return canSeeCash || session?.user.role === 'DIRECTOR'
    if (item.hrdOnly) return session?.user?.canHrdEvaluate || session?.user?.role === 'OWNER' || isFinanceDirector(session?.user)
    return !item.roles || item.roles.includes(session?.user.role)
  })

  const isActive = href => pathname === href || pathname.startsWith(href + '/')

  // Menu yang punya group digabung ke satu dropdown; group yang tersisa satu menu tampil sebagai link biasa.
  const navEntries = []
  for (const item of visibleItems) {
    if (!item.group) { navEntries.push({ type: 'link', item }); continue }
    const existing = navEntries.find(e => e.type === 'group' && e.label === item.group)
    if (existing) existing.items.push(item)
    else navEntries.push({ type: 'group', label: item.group, items: [item] })
  }
  const desktopEntries = navEntries.map(e => (e.type === 'group' && e.items.length === 1 ? { type: 'link', item: e.items[0] } : e))

  useEffect(() => { setMenuOpen(false) }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    function onKey(e) { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  async function stopImpersonating() {
    await fetch('/api/admin/impersonate/stop', { method: 'POST' })
    window.location.href = '/settings'
  }

  return (
    <nav aria-label="Menu utama" className="sticky top-0 z-50" style={{ background: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 50%, #1E1B4B 100%)' }}>
      <div className="h-0.5 w-full" style={{ background: 'linear-gradient(90deg, transparent, #A78BFA, #818CF8, #A78BFA, transparent)' }} />

      {session?.user.impersonating && (
        <div className="bg-amber-400 text-ink-900 text-xs text-center py-1 px-2 flex items-center justify-center gap-2 font-semibold">
          <span>Mode pengawasan: melihat sebagai <strong>{session.user.name}</strong></span>
          <button onClick={stopImpersonating} className="underline">Kembali ke akun saya</button>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center h-12 gap-3">
          <Link href="/dashboard" className="flex items-center gap-2 font-bold text-white shrink-0">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs font-black shadow-lg"
                 style={{ background: '#6D28D9' }}>W</div>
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
                    isActive(entry.item.href) ? 'text-white shadow-md' : 'text-violet-200 hover:text-white hover:bg-white/10'
                  )}
                  style={isActive(entry.item.href) ? { background: '#6D28D9' } : {}}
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
                     style={!avatarUrl ? { background: 'linear-gradient(135deg, #7C3AED, #A78BFA)' } : {}}>
                  {avatarUrl
                    ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                    : session.user.name?.[0]?.toUpperCase()
                  }
                </Link>
                <Link href="/profile" className="hidden xl:inline text-xs text-violet-200 hover:text-white font-medium transition-colors">
                  {session.user.name}
                </Link>
                <button onClick={() => signOut({ callbackUrl: '/login' })}
                        className="text-xs text-violet-200 hover:text-white transition-colors">
                  Keluar
                </button>
              </div>
            )}
            <button className="lg:hidden p-2.5 -mr-1 rounded-lg text-violet-200 hover:bg-white/10 transition-colors"
                    aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
                    aria-expanded={menuOpen}
                    aria-controls="menu-mobile"
                    onClick={() => setMenuOpen(!menuOpen)}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d={menuOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <div id="menu-mobile" className="lg:hidden border-t border-violet-800/50 px-4 py-3 overflow-y-auto max-h-[calc(100dvh-3rem)]"
             style={{ background: 'rgba(30, 27, 75, 0.98)', backdropFilter: 'blur(8px)' }}>
          {navEntries.map(entry => entry.type === 'link' ? (
            <MobileLink key={entry.item.href} item={entry.item} active={isActive(entry.item.href)} onNavigate={() => setMenuOpen(false)} />
          ) : (
            <div key={entry.label} className="mt-3 first:mt-0">
              <p className="px-3 pb-1 text-xs font-semibold text-violet-300">{entry.label}</p>
              {entry.items.map(item => (
                <MobileLink key={item.href} item={item} active={isActive(item.href)} onNavigate={() => setMenuOpen(false)} />
              ))}
            </div>
          ))}
          <div className="border-t border-violet-800/50 pt-3 mt-3 flex items-center justify-between">
            <Link href="/profile" onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 py-2 text-sm text-violet-200 hover:text-white font-medium transition-colors">
              <div className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center text-xs font-bold text-white shrink-0"
                   style={!avatarUrl ? { background: 'linear-gradient(135deg, #7C3AED, #A78BFA)' } : {}}>
                {avatarUrl
                  ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                  : session?.user.name?.[0]?.toUpperCase()
                }
              </div>
              {session?.user.name} · Profil Saya
            </Link>
            <button onClick={() => signOut({ callbackUrl: '/login' })}
                    className="px-3 py-2 text-sm text-violet-200 hover:text-white transition-colors">Keluar</button>
          </div>
        </div>
      )}
    </nav>
  )
}

function MobileLink({ item, active, onNavigate }) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={clsx(
        'block px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors',
        active ? 'text-white' : 'text-violet-200 hover:bg-white/10 hover:text-white'
      )}
      style={active ? { background: '#6D28D9' } : {}}
    >
      {item.label}
    </Link>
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
          groupActive ? 'text-white shadow-md' : 'text-violet-200 hover:text-white hover:bg-white/10',
          open && !groupActive && 'bg-white/10 text-white'
        )}
        style={groupActive ? { background: '#6D28D9' } : {}}
      >
        {label}
        <svg className={clsx('w-3 h-3 transition-transform', open && 'rotate-180')} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <ul id={menuId} className="absolute left-0 top-full mt-1 min-w-[12rem] bg-white rounded-xl border border-violet-100 shadow-lg py-1 z-50">
          {items.map(item => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={clsx(
                  'block px-4 py-2.5 text-sm transition-colors',
                  isActive(item.href) ? 'font-semibold text-violet-800 bg-violet-50' : 'text-gray-700 hover:bg-violet-50 hover:text-violet-800'
                )}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
