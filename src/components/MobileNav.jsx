'use client'
import Link from 'next/link'
import clsx from 'clsx'
import { signOut } from 'next-auth/react'
import { useEffect, useRef, useState } from 'react'
import { Squares2X2Icon, ChevronRightIcon, ArrowRightStartOnRectangleIcon } from '@heroicons/react/24/outline'
import { useIosKeyboardReset } from './useIosKeyboardReset'

// Navigasi HP (di bawah lg): bar 5 tombol di bawah layar + halaman Menu berisi kotak per kelompok.
// mainItems = menu tanpa group (Beranda, Tugas, Kalender, Projects); groups = menu lain yang sudah tersaring per jabatan.
export default function MobileNav({ mainItems, groups, isActive, pathname, user, avatarUrl, headerRef }) {
  const [open, setOpen] = useState(false)
  const [top, setTop] = useState(48)
  const menuButtonRef = useRef(null)
  const headingRef = useRef(null)
  useIosKeyboardReset()

  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    setTop(headerRef.current?.getBoundingClientRect().bottom ?? 48)
    headingRef.current?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(e) {
      if (e.key === 'Escape') { setOpen(false); menuButtonRef.current?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [open, headerRef])

  const onMainPage = mainItems.some(item => isActive(item.href))
  const menuActive = open || !onMainPage
  const profileActive = isActive('/profile')

  return (
    <>
      {open && (
        <div
          id="menu-hp"
          role="region"
          aria-label="Menu"
          className="lg:hidden fixed inset-x-0 z-[45] overflow-y-auto overscroll-contain bg-surface"
          style={{ top, bottom: 'calc(var(--bottom-nav-h) + env(safe-area-inset-bottom))' }}
        >
          <div className="max-w-lg mx-auto px-4 py-4">
            <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-900 focus:outline-none">Menu</h2>

            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              aria-current={profileActive ? 'page' : undefined}
              className="mt-3 flex items-center gap-3 rounded-2xl bg-white border border-gray-200 px-4 py-3 hover:border-brand-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <span
                className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center text-sm font-bold text-white shrink-0"
                style={!avatarUrl ? { background: '#25536A' } : {}}
              >
                {avatarUrl
                  ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                  : user?.name?.[0]?.toUpperCase()}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-gray-900 truncate">{user?.name}</span>
                <span className="block text-xs text-gray-500">Lihat profil saya</span>
              </span>
              <ChevronRightIcon className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
            </Link>

            {groups.map(group => (
              <section key={group.label} className="mt-5" aria-labelledby={`menu-hp-${group.label}`}>
                <h3 id={`menu-hp-${group.label}`} className="px-1 text-xs font-semibold text-gray-500">{group.label}</h3>
                <ul className="mt-2 grid grid-cols-4 gap-x-2 gap-y-3">
                  {group.items.map(item => {
                    const active = isActive(item.href)
                    const Icon = item.icon || Squares2X2Icon
                    return (
                      <li key={item.href}>
                        {item.disabled ? (
                          <span aria-disabled="true" title="Fitur buat quotation dinonaktifkan"
                            className="flex flex-col items-center gap-1.5 py-1 text-center opacity-40 cursor-not-allowed select-none">
                            <span className="w-12 h-12 rounded-2xl flex items-center justify-center bg-gray-100 border border-gray-200 text-gray-500">
                              <Icon className="w-6 h-6" aria-hidden="true" />
                            </span>
                            <span className="text-xs leading-tight text-gray-500">{item.short || item.label}</span>
                          </span>
                        ) : (
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={active ? 'page' : undefined}
                          className="flex flex-col items-center gap-1.5 rounded-xl py-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          <span className={clsx(
                            'w-12 h-12 rounded-2xl flex items-center justify-center transition-colors',
                            active ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-brand-700'
                          )}>
                            <Icon className="w-6 h-6" aria-hidden="true" />
                          </span>
                          <span className={clsx('text-xs leading-tight', active ? 'font-semibold text-brand-700' : 'text-gray-700')}>
                            {item.short || item.label}
                          </span>
                        </Link>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}

            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="mt-6 w-full flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white py-3 text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              <ArrowRightStartOnRectangleIcon className="w-5 h-5" aria-hidden="true" />
              Keluar
            </button>
          </div>
        </div>
      )}

      <nav
        data-bottom-nav
        aria-label="Menu bawah"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-white border-t border-gray-200 shadow-[0_-2px_12px_rgba(12,37,50,0.06)]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="grid grid-cols-5 max-w-lg mx-auto" style={{ height: 'var(--bottom-nav-h)' }}>
          {mainItems.map(item => {
            const active = !open && isActive(item.href)
            const Icon = item.icon || Squares2X2Icon
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={tabClass(active)}
                >
                  {active && <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-brand-600" aria-hidden="true" />}
                  <Icon className="w-6 h-6" aria-hidden="true" />
                  {item.tab || item.label}
                </Link>
              </li>
            )
          })}
          <li>
            <button
              ref={menuButtonRef}
              type="button"
              aria-expanded={open}
              aria-controls="menu-hp"
              onClick={() => setOpen(o => !o)}
              className={clsx(tabClass(menuActive), 'w-full')}
            >
              {menuActive && <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-brand-600" aria-hidden="true" />}
              <Squares2X2Icon className="w-6 h-6" aria-hidden="true" />
              Menu
            </button>
          </li>
        </ul>
      </nav>
    </>
  )
}

function tabClass(active) {
  return clsx(
    'relative flex h-full flex-col items-center justify-center gap-1 text-xs transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
    active ? 'font-semibold text-brand-600' : 'font-medium text-gray-500 hover:text-brand-700'
  )
}
