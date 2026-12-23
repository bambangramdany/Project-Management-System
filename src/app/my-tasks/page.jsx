'use client'
import { useEffect, useState, useCallback, createContext, useContext, useMemo, useRef, Fragment } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Link from 'next/link'
import { MySharingSessionCard, AllSharingSessionsTable } from '@/components/SharingSessionCard'
import EventDayBanner from '@/components/EventDayBanner'
import PersonalStatsWidget from '@/components/PersonalStatsWidget'
import DisciplinePanel from '@/components/DisciplinePanel'
import DialogKeyboard from '@/components/DialogKeyboard'
import MyTasksLayout, { PageHeading, Section } from '@/components/MyTasksLayout'
import BriefingInAppCard from '@/components/BriefingInAppCard'
import { ChevronDownIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { MORNING_DEADLINE_HOUR_WIB, EVENING_DEADLINE_HOUR_WIB, EVENING_START_HOUR_WIB, EVENT_GRACE_HOUR_WIB, hourWIBOf } from '@/lib/checkinTime'
import CategoryPicker, { isCategoryComplete } from '@/components/CategoryPicker'
import { taxonomyKeyFor, categoryLabel, INVOICE_DELAY_REASONS, timingTakesCategory } from '@/lib/taskCategories'
import { sortByHierarchy, roleStyle } from '@/lib/teamGroups'
import { projectLabel } from '@/lib/projectLabel'

// Kategori tugas: context untuk semua TaskCard di halaman ini
const CategoryCtx = createContext({ categoryKey: null, recent: [], saveCategory: async () => ({ ok: false }) })

function topCategories(items) {
  const count = {}
  for (const i of items) {
    if (!i.categoryGroup || !i.categoryDetail || i.categoryDetail === 'Lainnya') continue
    if (i.categoryGroup === 'Menunggu brief') continue
    const k = i.categoryGroup + '\u0000' + i.categoryDetail
    count[k] = (count[k] || 0) + 1
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k.split('\u0000'))
}

function CategoryProvider({ children }) {
  const { data: session } = useSession()
  const [items, setItems] = useState([])
  const reloadRef = useRef(null)
  const categoryKey = taxonomyKeyFor(session?.user)
  const recent = useMemo(() => topCategories(items), [items])
  const saveCategory = useCallback(async (item, cat) => {
    const url = item.kind === 'task' ? `/api/tasks/${item.id}` : `/api/my-tasks/personal/${item.id}`
    const res = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cat) })
    if (res.ok) { reloadRef.current?.(); return { ok: true } }
    const err = await res.json().catch(() => ({}))
    return { ok: false, error: err.error || 'Gagal menyimpan kategori' }
  }, [])
  const value = useMemo(() => ({ categoryKey, recent, saveCategory, setItems, reloadRef }), [categoryKey, recent, saveCategory])
  return <CategoryCtx.Provider value={value}>{children}</CategoryCtx.Provider>
}

// Constants

const STATUS_OPTIONS = [
  { value: 'ON_TRACK',  label: 'Berjalan',   color: 'bg-green-500',  text: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-300' },
  { value: 'DELAYED',   label: 'Terlambat',  color: 'bg-amber-500',  text: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-300' },
  { value: 'HOLD',      label: 'Hold',       color: 'bg-orange-400', text: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300' },
  { value: 'PROBLEM',   label: 'Bermasalah', color: 'bg-red-500',    text: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-300' },
  { value: 'DONE',      label: 'Selesai',    color: 'bg-blue-500',   text: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-300' },
]
const STATUS_MAP  = Object.fromEntries(STATUS_OPTIONS.map(s => [s.value, s]))
const NOTE_REQUIRED = ['DELAYED', 'HOLD', 'PROBLEM']

function fmtDate(d) {
  if (!d) return null
  const dt = new Date(d)
  const today = new Date(); today.setHours(0,0,0,0)
  const diff = Math.floor((dt - today) / 86400000)
  if (diff < 0) return { label: `Terlambat ${Math.abs(diff)} hari`, urgent: true }
  if (diff === 0) return { label: 'Deadline hari ini', urgent: true }
  if (diff === 1) return { label: 'Besok', urgent: false }
  return { label: dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }), urgent: false }
}

// Komentar kartu tugas (dipakai kartu tim dan kartu tugas sendiri)

// Notifikasi komentar membuka /my-tasks?komentar=<kind>-<id>. Lonceng mengirim event
// 'wm:komentar' setelah pindah URL karena halaman tidak dimuat ulang; push HP membuka
// halaman baru sehingga cukup dibaca saat mount.
const itemKey = i => `${i.kind}-${i.id}`
function useKomentarTarget() {
  const [target, setTarget] = useState(null)
  useEffect(() => {
    const update = () => {
      const key = new URLSearchParams(window.location.search).get('komentar')
      setTarget(key ? { key, at: Date.now() } : null)
    }
    update()
    window.addEventListener('wm:komentar', update)
    window.addEventListener('popstate', update)
    return () => {
      window.removeEventListener('wm:komentar', update)
      window.removeEventListener('popstate', update)
    }
  }, [])
  return target
}

// Buka tab / bagian yang memuat kartu tujuan
function useRevealTarget(items, reveal) {
  const target = useKomentarTarget()
  useEffect(() => {
    if (!target) return
    const it = items.find(i => itemKey(i) === target.key)
    if (it) reveal(it)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])
}

const scrolledFor = new Set()

function commentTime(d) {
  const t = new Date(d)
  const day = x => x.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' })
  const time = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'
  if (day(t) === day(new Date())) return time
  return `${t.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })}, ${time}`
}

function useTaskComments(item) {
  const [showComments, setShowComments] = useState(false)
  const [comments, setComments] = useState(null) // null = belum dimuat
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const cardRef = useRef(null)
  const inputRef = useRef(null)
  const url = `/api/tasks/${item.id}/comments${item.kind === 'personal' ? '?kind=personal' : ''}`

  async function load() {
    const res = await fetch(url)
    if (res.ok) setComments(await res.json())
    else setComments(c => c || [])
  }

  function toggleComments() {
    const next = !showComments
    setShowComments(next)
    if (next) load()
  }

  // Dibuka dari notifikasi: panel kartu ini langsung terbuka dan kartunya digulir ke tengah
  const target = useKomentarTarget()
  useEffect(() => {
    if (!target || target.key !== itemKey(item)) return
    setShowComments(true)
    load()
    // Kartu yang sama bisa tampil dua kali (Task Project + tab anggota): gulir ke yang pertama saja
    if (scrolledFor.has(target.at)) return
    scrolledFor.add(target.at)
    setTimeout(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 400)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  async function send(e) {
    e.preventDefault()
    if (!text.trim() || sending) return
    setSending(true)
    setError('')
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text.trim() }),
      })
      if (res.ok) {
        const c = await res.json()
        setComments(prev => [...(prev || []), c])
        setText('')
      } else {
        const err = await res.json().catch(() => ({}))
        setError(err.error || 'Komentar gagal dikirim, coba lagi.')
      }
    } catch {
      setError('Komentar gagal dikirim, cek koneksi lalu coba lagi.')
    }
    setSending(false)
  }

  const count = comments ? comments.length : (item.commentCount || 0)
  return { showComments, toggleComments, comments, count, text, setText, sending, error, setError, send, cardRef, inputRef }
}

function CommentsPanel({ cm, className = '' }) {
  const { comments, text, setText, sending, error, setError, send, inputRef } = cm
  return (
    <div className={`border-t border-gray-100 px-3 pt-2 pb-3 space-y-2 bg-gray-50/50 ${className}`}>
      {comments === null ? (
        <p className="text-xs text-gray-400 py-1">Memuat...</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-gray-400 py-1 italic">Belum ada komentar</p>
      ) : (
        <div className="space-y-2">
          {comments.map(c => (
            <div key={c.id} className="flex gap-2">
              <div className="w-5 h-5 rounded-full bg-brand-100 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-xs font-bold text-brand-600">{(c.author?.name || '?').charAt(0)}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-700">{c.author?.name}
                  <span className="font-normal text-gray-400 ml-1">{commentTime(c.createdAt)}</span>
                </p>
                <p className="text-[13px] text-gray-700 leading-snug whitespace-pre-wrap break-words">{c.content}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={send} className="flex gap-2 pt-1">
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={e => { setText(e.target.value); if (error) setError('') }}
          placeholder={comments?.length ? 'Tulis balasan...' : 'Tulis komentar...'}
          enterKeyHint="send"
          className="flex-1 min-w-0 text-base sm:text-[13px] px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white focus:outline-none focus:border-brand-300"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-brand-700 transition-colors shrink-0"
        >
          {sending ? '...' : 'Kirim'}
        </button>
      </form>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

// ReadOnlyTaskCard (monitoring — dengan panel komentar)

function ReadOnlyTaskCard({ item, hideAssignee = false, hideProject = false, tint = '' }) {
  const lastStatus = STATUS_MAP[item.latestUpdate?.status]
  const savedAtStr = item.latestUpdate?.savedAt
    ? new Date(item.latestUpdate.savedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'
    : null

  const cm = useTaskComments(item)
  const { showComments, toggleComments } = cm

  const timingLabel = { daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan', yearly: 'Tahunan', periodic: 'Berkala' }[item.timing]
  const lateText = (() => {
    if (item.dueDate) {
      const overdueDays = Math.floor((Date.now() - new Date(item.dueDate)) / 86400000)
      if (overdueDays > 0) return `Terlambat ${overdueDays} hari`
    }
    if (lastStatus) return null
    const ref = item.latestUpdate?.savedAt || item.createdAt
    if (!ref) return null
    const days = Math.floor((Date.now() - new Date(ref)) / 86400000)
    return days > 0 ? `${days} hari lalu` : null
  })()
  const role = !hideAssignee && item.assignee ? roleStyle(item.assignee.role) : null
  const sep = <span className="text-gray-300">|</span>

  const statusPill = lastStatus ? (
    <span className={`text-xs px-2 py-0.5 rounded-lg font-semibold whitespace-nowrap ${lastStatus.bg} ${lastStatus.text} border ${lastStatus.border}`}>{lastStatus.label}</span>
  ) : (
    <span className="text-xs px-2 py-0.5 rounded-lg font-semibold whitespace-nowrap bg-white/70 text-gray-500 border border-gray-200">Belum update</span>
  )
  const lateEl = lateText && <span className="text-xs font-semibold text-red-600 whitespace-nowrap">{lateText}</span>

  // Info di belakang judul; pemisah "|" hanya di antara isi, tidak pernah di depan.
  const meta = [
    timingLabel && <span key="t" className="font-semibold text-orange-600">{timingLabel}</span>,
    item.project && !hideProject && (
      <Link key="p" href={`/projects/${item.project.id}`} className="text-brand-500 hover:underline">{projectLabel(item.project, item.clientName)}</Link>
    ),
    savedAtStr && <span key="u" className="text-gray-500 whitespace-nowrap">Update {savedAtStr}</span>,
    <button key="k" onClick={toggleComments} className="text-gray-500 hover:text-brand-600 underline-offset-2 hover:underline whitespace-nowrap">
      {showComments ? 'Tutup komentar' : `Komentar${cm.count ? ` (${cm.count})` : ''}`}
    </button>,
    item.latestUpdate?.note && <span key="n" className="text-gray-500 italic truncate max-w-[220px]">{item.latestUpdate.note}</span>,
  ].filter(Boolean)

  // Desktop: satu baris [nama] Judul | Harian | Project | Update | Komentar ... status.
  // HP: judul selebar kartu (maks 2 baris), di bawahnya baris info + status di kanan.
  return (
    <div ref={cm.cardRef} className={`rounded-xl border transition-colors ${tint || (role ? role.card : 'bg-white border-gray-100')}`}>
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="flex-1 min-w-0 sm:flex sm:items-center sm:gap-x-2 sm:gap-y-0.5 sm:flex-wrap">
          <p className="text-sm font-medium text-gray-900 leading-snug line-clamp-2 sm:line-clamp-none break-words">
            {item.assignee && !hideAssignee && (
              <span className={`text-xs font-semibold mr-1.5 ${role?.text || 'text-brand-600'}`}>{item.assignee.name}</span>
            )}
            {item.title}
          </p>
          <div className="mt-1 sm:mt-0 flex items-center gap-x-2 gap-y-1 flex-wrap text-xs">
            <span className="hidden sm:inline text-gray-300">|</span>
            {meta.map((m, i) => (
              <Fragment key={i}>{i > 0 && sep}{m}</Fragment>
            ))}
            <span className="sm:hidden ml-auto flex items-center gap-2">{lateEl}{statusPill}</span>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          {lateEl}
          {statusPill}
        </div>
      </div>

      {showComments && <CommentsPanel cm={cm} className="rounded-b-xl" />}
    </div>
  )
}

// TaskCard

function TaskCard({ item, onSave, readOnly = false, onDelete }) {
  const { categoryKey, recent, saveCategory } = useContext(CategoryCtx)
  const categoryApplies = !!categoryKey && !item.isInvoice && !(item.kind === 'personal' && !timingTakesCategory(item.timing))
  const hasCategory = !!item.categoryGroup
  const needsCategory = categoryApplies && !hasCategory
  const [cat, setCat] = useState({ categoryGroup: item.categoryGroup || '', categoryDetail: item.categoryDetail || '', categoryOther: item.categoryOther || '' })
  const [editingCat, setEditingCat] = useState(false)
  const [reason, setReason] = useState('')
  const [statusVal, setStatusVal] = useState(item.latestUpdate?.status || '')
  const [note, setNote] = useState(item.hasTodayUpdate ? (item.latestUpdate?.note || '') : '')
  const [showNote, setShowNote] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const cm = useTaskComments(item)

  const currentStatus = STATUS_MAP[statusVal]
  const lastStatus    = STATUS_MAP[item.latestUpdate?.status]
  const dateInfo = fmtDate(item.dueDate)
  const needNote = NOTE_REQUIRED.includes(statusVal)

  useEffect(() => {
    if (NOTE_REQUIRED.includes(statusVal)) setShowNote(true)
  }, [statusVal])

  const showReason = item.isInvoice && needNote
  const showPicker = categoryApplies && (editingCat || (needsCategory && !!statusVal))

  async function save() {
    if (!statusVal) { setError('Pilih status dulu'); return }
    if (needsCategory && !isCategoryComplete(cat)) { setError('Pilih kategori dulu'); return }
    if (showReason && !reason) { setError('Pilih alasan tertunda'); return }
    if (needNote && !note.trim()) { setError('Isi penjelasan kendala'); return }
    setError(''); setSaving(true)
    const extra = {}
    if (needsCategory || (editingCat && isCategoryComplete(cat))) Object.assign(extra, cat)
    if (showReason) extra.reason = reason
    const ok = await onSave(item, statusVal, note, extra)
    setSaving(false)
    if (ok === false) return
    setEditingCat(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  async function saveCategoryOnly() {
    if (!isCategoryComplete(cat)) { setError('Pilih kategori dulu'); return }
    setError(''); setSaving(true)
    const r = await saveCategory(item, cat)
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setEditingCat(false)
  }

  if (readOnly) {
    return <ReadOnlyTaskCard item={item} />
  }

  return (
    <div ref={cm.cardRef} className={`rounded-2xl border-2 overflow-hidden transition-all duration-300 ${
      saved ? 'border-green-400 bg-green-50/30' :
      item.hasTodayUpdate ? 'border-green-200 bg-white' :
      dateInfo?.urgent ? 'border-red-200 bg-red-50/20' :
      'border-gray-100 bg-white'
    }`}>
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-gray-900 leading-tight">{item.title}</p>
            {item.project ? (
              <Link href={`/projects/${item.project.id}`} className="text-xs text-brand-500 hover:underline mt-0.5 block">
                {projectLabel(item.project, item.clientName)}
              </Link>
            ) : (item.clientName || item.projectName) ? (
              <p className="text-xs text-gray-400 mt-0.5">{[item.clientName, item.projectName].filter(Boolean).join(' · ')}</p>
            ) : null}
            {item.description && <p className="text-xs text-gray-400 mt-1 line-clamp-2">{item.description}</p>}
            {categoryApplies && (
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                {hasCategory ? (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100">{categoryLabel(item)}</span>
                ) : (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Kategori belum diisi</span>
                )}
                {hasCategory && !editingCat && (
                  <button type="button" onClick={() => setEditingCat(true)} className="text-xs text-brand-600 underline">ubah</button>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {item.hasTodayUpdate && !saved && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-600">✓ Updated</span>
            )}
            {saved && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-green-700 text-white">Tersimpan</span>
            )}
            {dateInfo && (
              <span className={`text-xs font-semibold ${dateInfo.urgent ? 'text-red-500' : 'text-gray-400'}`}>
                {dateInfo.urgent ? '⚠ ' : ''}{dateInfo.label}
              </span>
            )}
            {onDelete && !confirmDel && (
              <button aria-label="Hapus" onClick={() => setConfirmDel(true)} className="text-xs text-gray-300 hover:text-red-400 mt-1">✕</button>
            )}
            {confirmDel && (
              <div className="flex gap-1 mt-1">
                <button onClick={() => onDelete(item.id)} className="text-xs px-1.5 py-0.5 bg-red-600 text-white rounded">Hapus</button>
                <button onClick={() => setConfirmDel(false)} className="text-xs text-gray-400">Batal</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="px-4 pb-2">
        <div className="flex gap-1.5 flex-wrap">
          {STATUS_OPTIONS.map(opt => (
            <button key={opt.value} type="button" onClick={() => setStatusVal(opt.value)}
              className={`text-xs px-3 py-1.5 rounded-xl font-semibold border-2 transition-all duration-150 active:scale-95 ${
                statusVal === opt.value
                  ? `${opt.bg} ${opt.text} ${opt.border} shadow-sm scale-105`
                  : 'bg-gray-50 text-gray-500 border-transparent hover:bg-gray-100'
              }`}>
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {showPicker && (
        <div className="px-4 pb-2 space-y-2">
          <CategoryPicker taxonomyKey={categoryKey} recent={recent} value={cat} onChange={setCat}
            title={editingCat ? 'Ubah kategori tugas ini' : 'Sekali saja: pilih kategori tugas ini'} />
          {editingCat && !statusVal && (
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setEditingCat(false); setError('') }} className="btn-secondary text-xs py-1.5">Batal</button>
              <button type="button" onClick={saveCategoryOnly} disabled={saving} className="btn-primary text-xs py-1.5">Simpan kategori</button>
            </div>
          )}
        </div>
      )}

      {showReason && (
        <div className="px-4 pb-2">
          <label className="block text-xs font-semibold text-gray-700">Alasan tertunda
            <select className="select w-full mt-1" value={reason} onChange={e => setReason(e.target.value)}>
              <option value="">Pilih alasan…</option>
              {INVOICE_DELAY_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        </div>
      )}

      {/* Note field — shown for NOTE_REQUIRED statuses or if manually toggled */}
      {(showNote || needNote) && (
        <div className="px-4 pb-2">
          <textarea
            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none placeholder-gray-300"
            rows={needNote ? 3 : 2}
            placeholder={needNote ? '⚠ Wajib, jelaskan kendalanya (apa yang ditunggu, dari siapa, kapan dijanjikan)...' : 'Catatan tambahan (opsional)...'}
            value={note}
            onChange={e => setNote(e.target.value)}
          />
        </div>
      )}

      {/* Footer: prev update + action */}
      <div className="px-4 pb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!showNote && !needNote && (
            <button onClick={() => setShowNote(v => !v)}
              className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1">
              Catatan
            </button>
          )}
          <button type="button" onClick={cm.toggleComments}
            className={`text-xs ${cm.count ? 'font-semibold text-brand-600' : 'text-gray-400 hover:text-gray-600'}`}>
            {cm.showComments ? 'Tutup komentar' : `Komentar${cm.count ? ` (${cm.count})` : ''}`}
          </button>
          {item.latestUpdate?.savedAt && (
            <span className="text-xs text-gray-400">
              {new Date(item.latestUpdate.savedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB
            </span>
          )}
          {lastStatus && (
            <span className="text-xs text-gray-400 hidden sm:block">
              · <span className={`font-semibold ${lastStatus.text}`}>{lastStatus.label}</span>
            </span>
          )}
        </div>
        {error && <p className="text-xs text-red-500">{error}</p>}
        <button onClick={save} disabled={saving || !statusVal}
          className={`px-5 py-2 rounded-xl text-sm font-bold transition-all duration-150 active:scale-95 ${
            !statusVal ? 'bg-gray-100 text-gray-400 cursor-not-allowed' :
            saving ? 'bg-brand-600 text-white' :
            'bg-brand-600 text-white hover:bg-brand-700 shadow-sm'
          }`}>
          {saving ? 'Menyimpan...' : 'Simpan'}
        </button>
      </div>
      {cm.showComments && <CommentsPanel cm={cm} className="px-4" />}
    </div>
  )
}

// CheckInCard (Morning Briefing terintegrasi)


function hourWIBNow() {
  const wib = new Date(Date.now() + 7 * 3600 * 1000)
  return wib.getUTCHours() + wib.getUTCMinutes() / 60
}

// Keterangan batas laporan untuk yang berstatus Event/Shooting di Rekap Briefing (batas 21:00 tidak berlaku)
function eventDayNote(checkIn) {
  const kind = checkIn.eventDay === 'SHOOTING' ? 'syuting' : 'event'
  return `Kamu tercatat sedang ${kind}, batas ${EVENING_DEADLINE_HOUR_WIB}:00 tidak berlaku. Paling lambat ${checkIn.afterMidnight ? 'pagi ini' : 'besok'} pukul 0${EVENT_GRACE_HOUR_WIB}:00 WIB.`
}

// Status hadir briefing untuk ditampilkan di ubin Morning Briefing.
// Mengembalikan { kind: 'ok' | 'late' | 'izin', time: '07.54' | null }, atau null bila belum ada.
function briefingStatusOf(checkIn, briefingLog) {
  if (!checkIn?.morningAckAt || checkIn.afterMidnight) return null
  if (checkIn.isWorkDay === false || [0, 6].includes(new Date().getDay())) return null
  const time = new Date(checkIn.morningAckAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  if (briefingLog?.status === 'HADIR') {
    return { kind: hourWIBOf(checkIn.morningAckAt) <= MORNING_DEADLINE_HOUR_WIB ? 'ok' : 'late', time }
  }
  if (briefingLog?.status === 'IZIN_PROJECT') return { kind: 'izin', time: null }
  return { kind: checkIn.morningLate ? 'late' : 'ok', time }
}

function CheckInCard({ checkIn, briefingLog, onEveningSubmit, onEveningUndo, session, allTasksDone }) {
  const [eveningNote, setEveningNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(!!checkIn?.eveningAt)
  const [absensiDismissed, setAbsensiDismissed] = useState(false)
  const [morningExcuse, setMorningExcuse] = useState('')
  const [eveningExcuse, setEveningExcuse] = useState('')
  const [showMorningExcuse, setShowMorningExcuse] = useState(false)
  const [showEveningExcuse, setShowEveningExcuse] = useState(false)
  const [excuseSubmitting, setExcuseSubmitting] = useState(false)
  const [excuseStatus, setExcuseStatus] = useState({ morning: checkIn?.morningReasonStatus, evening: checkIn?.eveningReasonStatus })
  const [excuseReason, setExcuseReason] = useState({ morning: checkIn?.morningReason, evening: checkIn?.eveningReason })

  const hasMorning = !!checkIn?.morningAckAt
  const hasEvening = !!checkIn?.eveningAt || submitted
  // Hari libur (Sabtu/Minggu, libur nasional, cuti bersama — dari API) tidak ada check-in pagi maupun sore
  // Lewat tengah malam setelah event/syuting, kartu masih milik hari event walau sekarang sudah Sabtu
  // Cuti/ganti hari dari aplikasi HRD diperlakukan sama: tidak ada check-in
  const isHoliday = checkIn?.isWorkDay === false || !!checkIn?.onLeave || (!checkIn?.afterMidnight && [0, 6].includes(new Date().getDay()))
  // Kartu sore tampil di hari kerja: form bila belum konfirmasi, status + jam bila sudah (juga setelah halaman dimuat ulang).
  // Di hari libur hanya tampil bila ternyata sudah konfirmasi.
  const showEvening = !!checkIn && (!isHoliday || hasEvening)
  const impersonating = !!session?.user?.impersonating
  const [undoing, setUndoing] = useState(false)
  const eveningTime = checkIn?.eveningAt
    ? new Date(checkIn.eveningAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
    : null
  // Dikonfirmasi lewat pukul 21:00, tanpa status event/syuting dan tanpa alasan yang diterima
  const eveningLate = !!checkIn?.eveningAt && !checkIn.eventDay && checkIn.eveningReasonStatus !== 'APPROVED' && hourWIBOf(checkIn.eveningAt) > EVENING_DEADLINE_HOUR_WIB
  const isOverdue   = checkIn?.eveningOverdue
  const morningLate = checkIn?.morningLate

  // Re-render tiap menit supaya tombol sore otomatis aktif pukul 17:00 tanpa reload
  const [, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 60000); return () => clearInterval(t) }, [])
  const eveningOnce = useRef(false)  // cegah konfirmasi sore terkirim 2x

  const now = hourWIBNow()
  const eveningOpen = !!checkIn?.afterMidnight || now >= EVENING_START_HOUR_WIB // konfirmasi selesai kerja dibuka 17:00 WIB (sebelumnya dinilai 0)
  const isAfterCutoff = now > MORNING_DEADLINE_HOUR_WIB              // lewat jam 08:10, dianggap terlambat

  async function submitExcuse(type) {
    const reason = type === 'morning' ? morningExcuse : eveningExcuse
    if (!reason.trim()) return
    setExcuseSubmitting(true)
    try {
      const res = await fetch('/api/daily-checkin/excuse', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, reason, date: checkIn?.date }),
      })
      if (res.ok) {
        setExcuseStatus(prev => ({ ...prev, [type]: 'PENDING' }))
        setExcuseReason(prev => ({ ...prev, [type]: reason }))
        if (type === 'morning') setShowMorningExcuse(false)
        else setShowEveningExcuse(false)
      }
    } finally {
      setExcuseSubmitting(false)
    }
  }

  // Status dari log briefing (HADIR / IZIN_PROJECT) tampil di ubin Morning Briefing.
  // Tanpa log briefing (check-in lama), keterlambatan masih bisa diberi alasan di sini.
  const hasBriefingLog = briefingLog?.status === 'HADIR' || briefingLog?.status === 'IZIN_PROJECT'

  async function submitEvening(e) {
    e?.preventDefault()
    if (impersonating || !eveningOpen || eveningOnce.current) return
    if (!window.confirm('Konfirmasi selesai kerja hari ini? Jam konfirmasi akan tercatat sekarang.')) return
    eveningOnce.current = true
    setSubmitting(true)
    const ok = await onEveningSubmit('')
    setSubmitting(false)
    if (ok !== false) setSubmitted(true)
    else eveningOnce.current = false
  }

  async function undoEvening() {
    if (impersonating) return
    if (!window.confirm('Batalkan konfirmasi selesai kerja hari ini? Kamu perlu konfirmasi lagi nanti' + (checkIn?.eventDay ? '.' : ' sebelum 21:00.'))) return
    setUndoing(true)
    const ok = await onEveningUndo()
    setUndoing(false)
    if (ok) { setSubmitted(false); eveningOnce.current = false }
  }

  if (!checkIn) return null

  return (
    <div className="space-y-2 py-2.5 empty:hidden">
      {checkIn.onLeave && (
        <div>
          <p className="text-sm leading-6 text-gray-700">Kamu tercatat cuti atau ganti hari di aplikasi HRD hari ini, jadi tidak perlu check-in atau laporan sore.</p>
        </div>
      )}
      {!isHoliday && (
        !hasMorning ? (
          // Check-in pagi tercatat otomatis saat masuk ruang Morning Briefing (ubin di bawah).
          // Lewat 08:10 tanpa check-in: beri jalan kirim alasan (mis. sedang event/shooting).
          isAfterCutoff ? (
            <div className="space-y-2">
              <div className="rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2 bg-amber-50 border border-amber-200">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-2 h-2 rounded-full shrink-0 bg-amber-500" />
                  <p className="text-sm font-semibold text-amber-700">Belum check-in pagi, tidak masuk Morning Briefing</p>
                </div>
                {!excuseStatus.morning && !impersonating && (
                  <button onClick={() => setShowMorningExcuse(v => !v)}
                    className="shrink-0 text-xs px-2 py-1 rounded-lg bg-amber-100 text-amber-700 hover:bg-amber-200 font-semibold">
                    + Alasan
                  </button>
                )}
                {excuseStatus.morning && (
                  <span className={`shrink-0 text-xs px-2 py-1 rounded-lg font-semibold ${
                    excuseStatus.morning === 'APPROVED' ? 'bg-green-100 text-green-700'
                    : excuseStatus.morning === 'REJECTED' ? 'bg-red-100 text-red-700'
                    : 'bg-yellow-100 text-yellow-700'
                  }`}>
                    {excuseStatus.morning === 'APPROVED' ? '✓ Alasan diterima' : excuseStatus.morning === 'REJECTED' ? '✗ Alasan ditolak' : 'Alasan pending review'}
                  </span>
                )}
              </div>
              {showMorningExcuse && !excuseStatus.morning && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                  <p className="text-sm font-semibold text-amber-800">Alasan tidak ikut Morning Briefing</p>
                  <p className="text-xs text-amber-600">Alasan akan dikirim ke Director divisi dan Direktur HR untuk ditinjau.</p>
                  <textarea value={morningExcuse} onChange={e => setMorningExcuse(e.target.value)} rows={3}
                    placeholder="Misal: sedang loading event di venue sejak pagi"
                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none" />
                  <div className="flex gap-2">
                    <button onClick={() => submitExcuse('morning')} disabled={excuseSubmitting || !morningExcuse.trim()}
                      className="px-4 py-1.5 rounded-lg bg-amber-700 text-white text-sm font-bold hover:bg-amber-800 disabled:opacity-50">
                      {excuseSubmitting ? 'Mengirim...' : 'Kirim Alasan'}
                    </button>
                    <button onClick={() => setShowMorningExcuse(false)}
                      className="px-4 py-1.5 rounded-lg bg-gray-100 text-gray-600 text-sm font-semibold hover:bg-gray-200">
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null
        ) : (
          <>
            {!hasBriefingLog && (morningLate || excuseStatus.morning) && (
              <div className="rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2 bg-amber-50 border border-amber-200">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full shrink-0 bg-amber-500" />
                  <p className="text-sm font-semibold text-amber-700">Check-in pagi terlambat</p>
                </div>
                {morningLate && !excuseStatus.morning && (
                  <button onClick={() => setShowMorningExcuse(v => !v)}
                    className="shrink-0 text-xs px-2 py-1 rounded-lg bg-amber-100 text-amber-700 hover:bg-amber-200 font-semibold">
                    + Alasan
                  </button>
                )}
                {excuseStatus.morning && (
                  <span className={`text-xs px-2 py-1 rounded-lg font-semibold ${
                    excuseStatus.morning === 'APPROVED' ? 'bg-green-100 text-green-700'
                    : excuseStatus.morning === 'REJECTED' ? 'bg-red-100 text-red-700'
                    : 'bg-yellow-100 text-yellow-700'
                  }`}>
                    {excuseStatus.morning === 'APPROVED' ? '✓ Alasan diterima' : excuseStatus.morning === 'REJECTED' ? '✗ Alasan ditolak' : 'Alasan pending review'}
                  </span>
                )}
              </div>
            )}
            {showMorningExcuse && !excuseStatus.morning && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                <p className="text-sm font-semibold text-amber-800">Alasan terlambat check-in pagi</p>
                <p className="text-xs text-amber-600">Alasan akan dikirim ke Director divisi dan Direktur HR untuk ditinjau.</p>
                <textarea value={morningExcuse} onChange={e => setMorningExcuse(e.target.value)} rows={3}
                  placeholder="Ceritakan alasan keterlambatan check-in pagi ini..."
                  className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none" />
                <div className="flex gap-2">
                  <button onClick={() => submitExcuse('morning')} disabled={excuseSubmitting || !morningExcuse.trim()}
                    className="px-4 py-1.5 rounded-lg bg-amber-700 text-white text-sm font-bold hover:bg-amber-800 disabled:opacity-50">
                    {excuseSubmitting ? 'Mengirim...' : 'Kirim Alasan'}
                  </button>
                  <button onClick={() => setShowMorningExcuse(false)}
                    className="px-4 py-1.5 rounded-lg bg-gray-100 text-gray-600 text-sm font-semibold hover:bg-gray-200">
                    Batal
                  </button>
                </div>
              </div>
            )}
          </>
        )
      )}

      {/* Reminder absensi aplikasi setelah check-in pagi */}
      {!absensiDismissed && hasMorning && !isHoliday && now < 10 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-800">Jangan lupa melakukan absensi pada pukul 10.00 WIB di aplikasi Absensi Watermark Indonesia</p>
          </div>
          <button aria-label="Tutup" onClick={() => setAbsensiDismissed(true)} className="text-amber-500 hover:text-amber-700 shrink-0 text-lg leading-none">✕</button>
        </div>
      )}

      {showEvening && (
        hasEvening ? (
          <div className="space-y-2">
            <div className="flex min-h-[44px] items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-snug text-ink">Selesai kerja</p>
                <p className={`text-[13px] leading-5 ${eveningLate ? 'font-semibold text-amber-800' : 'text-gray-500'}`}>
                  Dikonfirmasi{eveningTime ? ` ${eveningTime}` : ''}{eveningLate ? `, lewat batas ${EVENING_DEADLINE_HOUR_WIB}.00` : ''}
                </p>
              </div>
              {!impersonating && !excuseStatus.evening && (checkIn?.eventDay || hourWIBNow() < EVENING_DEADLINE_HOUR_WIB) && (
                <button type="button" onClick={undoEvening} disabled={undoing}
                  className="-mr-2 min-h-[44px] shrink-0 rounded-lg px-2 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50">
                  {undoing ? 'Membatalkan...' : 'Batalkan'}
                </button>
              )}
              {excuseStatus.evening && (
                <span className={`text-xs px-2 py-1 rounded-lg font-semibold ${
                  excuseStatus.evening === 'APPROVED' ? 'bg-green-100 text-green-700'
                  : excuseStatus.evening === 'REJECTED' ? 'bg-red-100 text-red-700'
                  : 'bg-yellow-100 text-yellow-700'
                }`}>
                  {excuseStatus.evening === 'APPROVED' ? '✓ Alasan diterima' : excuseStatus.evening === 'REJECTED' ? '✗ Alasan ditolak' : 'Alasan pending review'}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className={`text-[15px] font-semibold leading-snug ${isOverdue ? 'text-amber-800' : 'text-ink'}`}>
                  {isOverdue ? 'Terlambat, konfirmasi selesai kerja harus dikirim sebelum 21.00'
                  : !eveningOpen ? `Konfirmasi selesai kerja dibuka pukul ${EVENING_START_HOUR_WIB}.00 WIB`
                  : allTasksDone ? 'Semua tugas sudah di-update, konfirmasi selesai kerja'
                  : 'Sudah selesai kerja hari ini?'}
                </p>
                <p className="mt-1 text-[13px] leading-5 text-gray-500">
                  {checkIn.eventDay && allTasksDone
                    ? eventDayNote(checkIn)
                    : !eveningOpen
                    ? `Konfirmasi bisa dikirim pukul ${EVENING_START_HOUR_WIB}.00–${EVENING_DEADLINE_HOUR_WIB}.00 WIB. Sambil menunggu, update dulu semua tugas harianmu.`
                    : allTasksDone
                    ? `Konfirmasi sebelum ${EVENING_DEADLINE_HOUR_WIB}.00 WIB agar tercatat tepat waktu`
                    : 'Tombol aktif setelah semua tugas project dan tugas harian di-update. Tugas mingguan dan bulanan tidak wajib hari ini.'}
                </p>
              </div>
              {isOverdue && !excuseStatus.evening && (
                <button type="button" onClick={() => setShowEveningExcuse(v => !v)}
                  className="shrink-0 text-xs px-2 py-1 rounded-lg bg-orange-100 text-orange-700 hover:bg-orange-200 font-semibold">
                  + Alasan
                </button>
              )}
            </div>
            {impersonating && <p className="text-xs text-amber-700">Mode pengawasan: tombol ini nonaktif agar tidak tercatat atas nama user yang sedang dilihat.</p>}
            <button onClick={submitEvening} disabled={submitting || !allTasksDone || impersonating || !eveningOpen}
              title={impersonating ? 'Nonaktif di mode pengawasan' : !eveningOpen ? `Dibuka pukul ${EVENING_START_HOUR_WIB}.00 WIB` : !allTasksDone ? 'Update semua to-do list harian dulu sebelum konfirmasi selesai kerja' : ''}
              className="min-h-[44px] w-full rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-600">
              {submitting ? 'Mengirim...' : !eveningOpen ? `Dibuka pukul ${EVENING_START_HOUR_WIB}.00 WIB` : !allTasksDone ? 'Update semua tugas dulu' : 'Konfirmasi selesai kerja'}
            </button>
          </div>
          {showEveningExcuse && !excuseStatus.evening && (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 space-y-2">
              <p className="text-sm font-semibold text-orange-800">Alasan terlambat laporan sore</p>
              <p className="text-xs text-orange-600">Alasan akan dikirim ke Director divisi dan Direktur HR untuk ditinjau.</p>
              <textarea value={eveningExcuse} onChange={e => setEveningExcuse(e.target.value)} rows={3}
                placeholder="Ceritakan alasan kenapa laporan sore terlambat atau belum terkirim..."
                className="w-full rounded-lg border border-orange-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 resize-none" />
              <div className="flex gap-2">
                <button onClick={() => submitExcuse('evening')} disabled={excuseSubmitting || !eveningExcuse.trim()}
                  className="px-4 py-1.5 rounded-lg bg-orange-700 text-white text-sm font-bold hover:bg-orange-800 disabled:opacity-50">
                  {excuseSubmitting ? 'Mengirim...' : 'Kirim Alasan'}
                </button>
                <button onClick={() => setShowEveningExcuse(false)}
                  className="px-4 py-1.5 rounded-lg bg-gray-100 text-gray-600 text-sm font-semibold hover:bg-gray-200">
                  Batal
                </button>
              </div>
            </div>
          )}
          {excuseStatus.evening && (
            <div className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
              excuseStatus.evening === 'APPROVED' ? 'bg-green-50 border border-green-200 text-green-700'
              : excuseStatus.evening === 'REJECTED' ? 'bg-red-50 border border-red-200 text-red-700'
              : 'bg-yellow-50 border border-yellow-200 text-yellow-700'
            }`}>
              {excuseStatus.evening === 'APPROVED' ? '✓ Alasan laporan sore diterima Director'
              : excuseStatus.evening === 'REJECTED' ? '✗ Alasan laporan sore ditolak Director'
              : 'Alasan laporan sore menunggu review Director'}
            </div>
          )}
          </div>
        )
      )}
    </div>
  )
}



// Finance Meeting Card

const MEETING_LABEL = {
  FINANCE_EVENT: { title: 'Finance × Event', color: 'border-emerald-200 bg-emerald-50', header: 'text-emerald-800', sub: 'text-emerald-600', btn: 'bg-emerald-600 hover:bg-emerald-700' },
  FINANCE_PH:    { title: 'Finance × PH',    color: 'border-amber-200 bg-amber-50',     header: 'text-amber-800',   sub: 'text-amber-600',   btn: 'bg-amber-600 hover:bg-amber-700' },
}

const DIV_LABEL = { FINANCE_HRGA: 'Finance', EVENT: 'Event', PH: 'PH' }

function AttendeePicker({ potentialAttendees, selected, onChange }) {
  // Group by divisi
  const groups = {}
  potentialAttendees.forEach(u => {
    if (!groups[u.divisi]) groups[u.divisi] = []
    groups[u.divisi].push(u)
  })

  return (
    <div className="space-y-2">
      {Object.entries(groups).map(([divisi, users]) => (
        <div key={divisi}>
          <p className="text-xs font-semibold text-gray-500 mb-1">{DIV_LABEL[divisi] || divisi}</p>
          <div className="flex flex-wrap gap-2">
            {users.map(u => {
              const checked = selected.includes(u.id)
              return (
                <button key={u.id} type="button"
                  onClick={() => onChange(checked ? selected.filter(id => id !== u.id) : [...selected, u.id])}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border-2 transition-all ${
                    checked ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'
                  }`}>
                  {checked ? '✓ ' : ''}{u.name}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function FinanceMeetingCard({ meetingType, weekDate, log: initialLog, potentialAttendees = [], canWrite, onSaved }) {
  const cfg = MEETING_LABEL[meetingType]
  const [log, setLog] = useState(initialLog || null)
  const [editing, setEditing] = useState(!initialLog && canWrite)
  const [form, setForm] = useState({
    arSummary:   initialLog?.arSummary || '',
    apPlan:      initialLog?.apPlan    || '',
    notes:       initialLog?.notes     || '',
    attendeeIds: initialLog?.attendeeRecords?.map(a => a.userId) || [],
  })
  const [saving, setSaving] = useState(false)

  const fridayStr = weekDate
    ? new Date(weekDate + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    : (() => { const n = new Date(); const f = new Date(n); f.setDate(n.getDate() + (5 - n.getDay())); return f.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) })()

  async function save() {
    if (!form.arSummary.trim() && !form.notes.trim()) return
    setSaving(true)
    const fri = weekDate || (() => { const n = new Date(); const f = new Date(n); f.setDate(n.getDate() + (5 - n.getDay())); return f.toISOString().slice(0, 10) })()
    const res = await fetch('/api/programs/finance-meeting', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weekDate: fri, meetingType, ...form }),
    })
    if (res.ok) {
      const saved = await res.json()
      setLog(saved); setEditing(false)
      onSaved?.()
    }
    setSaving(false)
  }

  const attendees = log?.attendeeRecords?.map(a => a.user) || []
  const attendeesByDiv = {}
  attendees.forEach(u => {
    if (!attendeesByDiv[u.divisi]) attendeesByDiv[u.divisi] = []
    attendeesByDiv[u.divisi].push(u.name)
  })

  return (
    <div className={`rounded-2xl border-2 p-4 space-y-3 ${cfg.color}`}>
      <div className="flex items-center justify-between">
        <div>
          <p className={`text-sm font-bold ${cfg.header}`}>Meeting {cfg.title} · Jumat, {fridayStr}</p>
          <p className={`text-xs mt-0.5 ${cfg.sub}`}>Rekap mingguan A/R · A/P · Catatan</p>
        </div>
        {log && !editing && canWrite && (
          <button onClick={() => { setEditing(true); setForm({ arSummary: log.arSummary || '', apPlan: log.apPlan || '', notes: log.notes || '', attendeeIds: log.attendeeRecords?.map(a => a.userId) || [] }) }}
            className={`text-xs underline ${cfg.sub}`}>Edit</button>
        )}
      </div>

      {log && !editing ? (
        <div className="space-y-2">
          {attendees.length > 0 && (
            <div className="bg-white/70 rounded-xl px-3 py-2">
              <p className={`text-xs font-semibold mb-1.5 ${cfg.sub}`}>Yang Hadir ({attendees.length})</p>
              <div className="space-y-1">
                {Object.entries(attendeesByDiv).map(([div, names]) => (
                  <p key={div} className="text-xs text-gray-700">
                    <span className="font-semibold text-gray-500">{DIV_LABEL[div] || div}:</span> {names.join(', ')}
                  </p>
                ))}
              </div>
            </div>
          )}
          {log.arSummary && (
            <div className="bg-white/70 rounded-xl px-3 py-2">
              <p className={`text-xs font-semibold ${cfg.sub}`}>A/R Minggu Ini</p>
              <p className="text-sm text-gray-700 mt-0.5 whitespace-pre-line">{log.arSummary}</p>
            </div>
          )}
          {log.apPlan && (
            <div className="bg-white/70 rounded-xl px-3 py-2">
              <p className={`text-xs font-semibold ${cfg.sub}`}>A/P Minggu Depan</p>
              <p className="text-sm text-gray-700 mt-0.5 whitespace-pre-line">{log.apPlan}</p>
            </div>
          )}
          {log.notes && (
            <div className="bg-white/70 rounded-xl px-3 py-2">
              <p className={`text-xs font-semibold ${cfg.sub}`}>Catatan & Tindak Lanjut</p>
              <p className="text-sm text-gray-700 mt-0.5 whitespace-pre-line">{log.notes}</p>
            </div>
          )}
          <p className={`text-xs ${cfg.sub}`}>
            Dicatat oleh {log.author?.name} · {new Date(log.submittedAt).toLocaleDateString('id-ID')}
          </p>
        </div>
      ) : canWrite ? (
        <div className="space-y-2.5">
          <div>
            <p className={`text-xs font-semibold mb-1.5 ${cfg.sub}`}>Yang Hadir</p>
            <AttendeePicker
              potentialAttendees={potentialAttendees}
              selected={form.attendeeIds}
              onChange={ids => setForm({...form, attendeeIds: ids})}
            />
          </div>
          <div>
            <p className={`text-xs font-semibold mb-1 ${cfg.sub}`}>A/R Minggu Ini</p>
            <textarea value={form.arSummary} onChange={e => setForm({...form, arSummary: e.target.value})}
              rows={2} placeholder="Ringkasan piutang yang dibahas, tagihan masuk, dll..."
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-none" />
          </div>
          <div>
            <p className={`text-xs font-semibold mb-1 ${cfg.sub}`}>A/P Minggu Depan</p>
            <textarea value={form.apPlan} onChange={e => setForm({...form, apPlan: e.target.value})}
              rows={2} placeholder="Rencana pembayaran minggu depan..."
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-none" />
          </div>
          <div>
            <p className={`text-xs font-semibold mb-1 ${cfg.sub}`}>Catatan & Tindak Lanjut</p>
            <textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})}
              rows={2} placeholder="Keputusan, tindak lanjut, hal yang perlu difollow-up..."
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-none" />
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={save} disabled={saving || (!form.arSummary.trim() && !form.notes.trim())}
              className={`px-4 py-2 text-white text-sm font-bold rounded-xl disabled:opacity-50 transition-colors active:scale-95 ${cfg.btn}`}>
              {saving ? 'Menyimpan...' : 'Simpan Catatan'}
            </button>
            {log && <button onClick={() => setEditing(false)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">Batal</button>}
          </div>
        </div>
      ) : (
        <div className="py-3 text-center">
          <p className={`text-sm ${cfg.sub}`}>Catatan meeting belum diisi oleh tim Finance.</p>
        </div>
      )}
    </div>
  )
}

function getFriday(offset = 0) {
  const n = new Date()
  const fri = new Date(n)
  fri.setDate(n.getDate() + (5 - n.getDay()) + offset * 7)
  return fri.toISOString().slice(0, 10)
}

// Baris Finance Meeting mingguan di bagian "Hari ini". Isinya terbuka di panel samping (HP: dari bawah),
// dan tetap terpasang saat panel ditutup supaya catatan yang belum disimpan tidak hilang.
function FinanceMeetingRow() {
  const thisWeek = getFriday(0)
  const [open, setOpen] = useState(false)
  const [meetingData, setMeetingData] = useState(null)
  const [selectedWeek, setSelectedWeek] = useState(thisWeek)
  const [weekData, setWeekData] = useState(null)
  const [loadingWeek, setLoadingWeek] = useState(false)
  const [exporting, setExporting] = useState(false)

  async function loadWeek(date) {
    setLoadingWeek(true)
    const res = await fetch(`/api/programs/finance-meeting?weekDate=${date}`)
    if (res.ok) {
      const d = await res.json()
      if (!meetingData) setMeetingData(d)
      setWeekData({ logs: d.logs, weekDate: d.weekDate })
    }
    setLoadingWeek(false)
  }

  function handleOpen() {
    setOpen(true)
    if (!meetingData) loadWeek(thisWeek)
  }

  // Halaman di belakang panel tidak ikut ter-scroll selama panel terbuka.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  function navigate(dir) {
    const cur = new Date(selectedWeek + 'T12:00:00')
    cur.setDate(cur.getDate() + dir * 7)
    const next = cur.toISOString().slice(0, 10)
    setSelectedWeek(next)
    loadWeek(next)
  }

  function goThisWeek() {
    setSelectedWeek(thisWeek)
    loadWeek(thisWeek)
  }

  async function exportExcel() {
    setExporting(true)
    const res = await fetch('/api/programs/finance-meeting/export')
    if (res.ok) {
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Finance_Meeting_${new Date().toISOString().slice(0,10)}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    }
    setExporting(false)
  }

  const isThisWeek = selectedWeek === thisWeek
  const isFuture = selectedWeek > thisWeek
  const displayDate = new Date(selectedWeek + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div>
      <div className="flex min-h-[64px] items-center justify-between gap-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-snug text-ink">Finance Meeting</p>
          <p className="text-[13px] leading-5 text-gray-500">Mingguan</p>
        </div>
        <button type="button" onClick={handleOpen} aria-haspopup="dialog" aria-label="Buka Finance Meeting"
          className="-mr-2 min-h-[44px] shrink-0 rounded-lg px-2 text-sm font-semibold text-brand-600 hover:bg-brand-50">Buka</button>
      </div>

      {(open || meetingData) && (
        <div className="fixed inset-0 z-50" hidden={!open}>
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-labelledby="finance-meeting-title"
            className="absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-2xl bg-white shadow-xl lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[560px] lg:rounded-none"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
            {open && <DialogKeyboard onClose={() => setOpen(false)} />}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-5 py-3">
              <h2 id="finance-meeting-title" className="text-lg font-bold text-ink">Finance Meeting</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Tutup"
                className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100">
                <XMarkIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-5">
          {(!meetingData || loadingWeek) ? (
            <div className="rounded-2xl bg-white border border-gray-100 p-6 text-center text-sm text-gray-400 animate-pulse">Memuat data...</div>
          ) : (
            <>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 bg-gray-50 rounded-2xl px-3 py-2 border border-gray-100 flex-1">
                  <button onClick={() => navigate(-1)}
                    className="w-7 h-7 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors text-sm font-bold shrink-0">‹</button>
                  <div className="flex-1 text-center">
                    <p className="text-xs font-semibold text-gray-700">Jumat, {displayDate}</p>
                    {isThisWeek && <p className="text-xs text-emerald-600 font-medium">Minggu ini</p>}
                    {!isThisWeek && <button onClick={goThisWeek} className="text-xs text-brand-500 hover:underline">↩ Kembali ke minggu ini</button>}
                  </div>
                  <button onClick={() => navigate(1)} disabled={isFuture}
                    className="w-7 h-7 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors text-sm font-bold shrink-0 disabled:opacity-30">›</button>
                </div>
                <button onClick={exportExcel} disabled={exporting}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow transition-colors disabled:opacity-60">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                  </svg>
                  {exporting ? 'Mengunduh...' : 'Export Excel'}
                </button>
              </div>

              {meetingData.types.map(type => (
                <FinanceMeetingCard
                  key={type + selectedWeek}
                  meetingType={type}
                  weekDate={selectedWeek}
                  log={weekData?.logs?.[type] || null}
                  potentialAttendees={meetingData.potentialAttendees?.[type] || []}
                  canWrite={meetingData.canWrite && isThisWeek}
                  onSaved={() => loadWeek(selectedWeek)}
                />
              ))}
            </>
          )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// AddTaskForm

const TIMING_OPTIONS = [
  { value: 'daily',    label: 'Harian',   color: 'bg-orange-100 text-orange-700 border-orange-300' },
  { value: 'weekly',   label: 'Mingguan',  color: 'bg-blue-100 text-blue-700 border-blue-300' },
  { value: 'monthly',  label: 'Bulanan',   color: 'bg-violet-100 text-violet-700 border-violet-300' },
  { value: 'yearly',   label: 'Tahunan',   color: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
  { value: 'periodic', label: 'Berkala',   color: 'bg-teal-100 text-teal-700 border-teal-300' },
  { value: '',         label: 'Sekali jalan', color: 'bg-gray-100 text-gray-600 border-gray-300' },
]

function AddTaskForm({ projectOptions, onAdd, defaultTiming = '' }) {
  const [detail, setDetail] = useState(false) // kolom deadline & project
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [projectId, setProjectId] = useState('')
  const [timing, setTiming] = useState(defaultTiming)
  const [adding, setAdding] = useState(false)
  const { categoryKey, recent } = useContext(CategoryCtx)
  const [cat, setCat] = useState({ categoryGroup: '', categoryDetail: '', categoryOther: '' })
  const needCat = !!categoryKey && timingTakesCategory(timing)

  function reset() {
    setTitle(''); setDue(''); setProjectId(''); setTiming(defaultTiming); setDetail(false)
    setCat({ categoryGroup: '', categoryDetail: '', categoryOther: '' })
  }

  async function submit(e) {
    e.preventDefault()
    if (adding || !title.trim()) return
    if (needCat && !isCategoryComplete(cat)) { alert('Pilih kategori tugas dulu'); return }
    setAdding(true)
    const ok = await onAdd({ title, dueDate: due || null, projectId: projectId || null, timing: timing || null, ...(needCat ? cat : {}) })
    setAdding(false)
    if (ok === false) return
    reset()
  }

  // Kategori wajib langsung tampil begitu nama tugas diisi, supaya tidak baru ketahuan saat menekan Tambah.
  const typing = !!title.trim()
  const showCat = needCat && typing
  const activeTiming = TIMING_OPTIONS.find(o => o.value === timing) || TIMING_OPTIONS[TIMING_OPTIONS.length - 1]

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-[1_1_100%] sm:flex-[1_1_240px]">
          <input aria-label="Nama tugas personal" className="input add-task-blink min-h-[44px] placeholder:text-gray-500" placeholder="Tambah tugas personal" value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="min-w-0 flex-1 sm:w-40 sm:flex-none">
          <select aria-label="Frekuensi tugas" className="select min-h-[44px]" value={timing} onChange={e => setTiming(e.target.value)}>
            {TIMING_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select>
        </div>
        <button type="submit" disabled={adding || !typing || (needCat && !isCategoryComplete(cat))} className="btn-primary min-h-[44px] shrink-0">
          {adding ? 'Menyimpan...' : 'Tambah'}
        </button>
      </div>

      {showCat && <CategoryPicker taxonomyKey={categoryKey} recent={recent} value={cat} onChange={setCat} title="Kategori tugas · wajib" />}
      {categoryKey && typing && !timingTakesCategory(timing) && (
        <p className="text-[13px] leading-5 text-gray-500">
          Tugas rutin ({activeTiming.label}) tidak perlu kategori. Pilih Harian atau Sekali jalan untuk pekerjaan yang ingin dicatat kategorinya.
        </p>
      )}

      {detail && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[13px] font-semibold text-gray-600">Deadline (opsional)</span>
            <input type="date" className="input min-h-[44px]" value={due} onChange={e => setDue(e.target.value)} />
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[13px] font-semibold text-gray-600">Project (opsional)</span>
            <select className="select min-h-[44px]" value={projectId} onChange={e => setProjectId(e.target.value)}>
              <option value="">Tanpa project</option>
              {(projectOptions || []).map(p => (
                <option key={p.id} value={p.id}>{p.label || projectLabel(p)}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {(typing || detail) && (
        <div className="flex gap-1">
          {!detail && (
            <button type="button" onClick={() => setDetail(true)} className="-ml-2 min-h-[44px] rounded-lg px-2 text-sm font-semibold text-brand-600 hover:bg-brand-50">Tambah deadline atau project</button>
          )}
          <button type="button" onClick={reset} className={`min-h-[44px] rounded-lg px-2 text-sm font-semibold text-gray-500 hover:bg-gray-100 ${detail ? '-ml-2' : ''}`}>Batal</button>
        </div>
      )}
    </form>
  )
}

// SectionHeader

function SectionHeader({ label, count, accent = 'bg-gray-400', color = 'text-gray-700' }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <div className={`w-1 h-4 rounded-full shrink-0 ${accent}`} />
      <span className={`text-sm font-bold ${color}`}>{label}</span>
      {count > 0 && (
        <span className="text-xs bg-gray-100 text-gray-500 rounded-full px-2 py-0.5 font-semibold">{count}</span>
      )}
    </div>
  )
}

// FilterSort

function FilterSort({ items, children }) {
  const [search, setSearch] = useState('')
  const [projectFilter, setProjectFilter] = useState('')
  const [sort, setSort] = useState('default')

  // Kumpulkan daftar project unik dari items
  const projectOptions = [...new Map(
    items.flatMap(i => i.project ? [{ id: i.project.id, label: projectLabel(i.project, i.clientName) }] : [])
  .map(p => [p.id, p])).values()]

  const filtered = items
    .filter(i => {
      const q = search.toLowerCase()
      const matchName = !q || i.title.toLowerCase().includes(q)
      const matchProject = !projectFilter || i.project?.id === projectFilter
      return matchName && matchProject
    })
    .sort((a, b) => {
      if (sort === 'name_asc') return a.title.localeCompare(b.title, 'id')
      if (sort === 'name_desc') return b.title.localeCompare(a.title, 'id')
      if (sort === 'project') return (a.project?.name || '').localeCompare(b.project?.name || '', 'id')
      if (sort === 'deadline') return (a.dueDate || '9') < (b.dueDate || '9') ? -1 : 1
      return 0
    })

  const isFiltered = search || projectFilter || sort !== 'default'

  return (
    <div className="space-y-2">
      <div className="flex gap-2 flex-wrap">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Cari nama tugas..."
          className="flex-[1_1_100%] sm:flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 placeholder-gray-300"
        />
        {projectOptions.length > 1 && (
          <select value={projectFilter} onChange={e => setProjectFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-500">
            <option value="">Semua project</option>
            {projectOptions.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        )}
        <select value={sort} onChange={e => setSort(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-500">
          <option value="default">Urutan default</option>
          <option value="name_asc">Nama A–Z</option>
          <option value="name_desc">Nama Z–A</option>
          <option value="project">Project</option>
          <option value="deadline">Deadline</option>
        </select>
        {isFiltered && (
          <button onClick={() => { setSearch(''); setProjectFilter(''); setSort('default') }}
            className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-500 text-xs font-semibold transition-colors">
            Reset
          </button>
        )}
      </div>
      {children(filtered)}
      {isFiltered && filtered.length === 0 && (
        <p className="text-sm text-gray-400 text-center py-4">Tidak ada tugas yang cocok.</p>
      )}
    </div>
  )
}

// DivisionGroup (director view) — grouped by project

function ProjectSubGroup({ projectKey, items, onSave }) {
  const [open, setOpen] = useState(false)
  useRevealTarget(items, () => setOpen(true))
  const doneCount = items.filter(i => i.hasTodayUpdate).length
  // projectKey: "Midea - Strategic Town Hall" (klien - project) atau "(Tanpa Project)"
  return (
    <div className="rounded-xl border border-gray-100 overflow-hidden">
      <button onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 hover:bg-gray-100 transition-colors text-left">
        <span className="text-xs font-bold text-gray-700 truncate">{projectKey}</span>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          <span className="text-xs text-gray-400">{doneCount}/{items.length}</span>
          <span className={`text-gray-400 text-xs transition-transform duration-150 ${open ? 'rotate-180' : ''}`}>⌄</span>
        </div>
      </button>
      {open && (
        <div className="space-y-1 py-1.5 pr-1.5 pl-6">
          {sortByHierarchy(items, i => i.assignee || {}).map(item => (
            <ReadOnlyTaskCard key={`${item.kind}-${item.id}`} item={item} hideProject />
          ))}
        </div>
      )}
    </div>
  )
}

// Read-only tab view for one member's personal tasks (used in monitoring)
// Tab "Project" untuk tugas yang terhubung ke project, di depan tab rutin
const PROJECT_TAB_DEF = { key: 'project', label: 'Project',
  active: 'border-brand-500 text-brand-700 bg-brand-50',
  badge:  'bg-brand-100 text-brand-700' }

// Kelompokkan tugas per project, urut sesuai kemunculan pertama
function groupByProject(items) {
  const out = []
  const byKey = {}
  for (const item of items) {
    const key = item.project?.id || 'none'
    if (!byKey[key]) { byKey[key] = { key, project: item.project || { id: '', name: 'Tanpa project' }, items: [] }; out.push(byKey[key]) }
    byKey[key].items.push(item)
  }
  return out
}

function MemberPersonalTaskTabs({ name, tasks }) {
  const role = roleStyle(tasks[0]?.assignee?.role)
  const isProjectItem = i => i.kind === 'task' || !!i.project
  const routine = tasks.filter(i => !isProjectItem(i))
  const groups = {
    project:  tasks.filter(isProjectItem),
    daily:    routine.filter(i => i.timing === 'daily'),
    weekly:   routine.filter(i => i.timing === 'weekly'),
    monthly:  routine.filter(i => i.timing === 'monthly'),
    yearly:   routine.filter(i => i.timing === 'yearly'),
    periodic: routine.filter(i => i.timing === 'periodic'),
    other:    routine.filter(i => !i.timing),
  }
  const tabDefs = [PROJECT_TAB_DEF, ...TIMING_TAB_DEFS].filter(t => groups[t.key].length > 0)
  const [activeTab, setActiveTab] = useState(tabDefs[0]?.key || 'other')
  useRevealTarget(tasks, it => setActiveTab(isProjectItem(it) ? 'project' : (it.timing || 'other')))
  const resolvedTab = tabDefs.find(t => t.key === activeTab) ? activeTab : tabDefs[0]?.key
  const items = groups[resolvedTab] || []
  const allDoneAll = tasks.length > 0 && tasks.every(i => i.hasTodayUpdate)

  return (
    <div className={`rounded-xl border overflow-hidden ${role?.card || 'bg-white border-gray-100'}`}>
      <div className={`flex items-center justify-between px-3 py-2 border-b border-black/5 ${role?.head || 'bg-gray-50'}`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-xs font-bold ${role?.text || 'text-gray-700'}`}>{name}</span>
          {role && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${role.chip}`}>{role.label}</span>}
        </div>
        {allDoneAll && <span className="text-xs font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-full">✓ Semua selesai</span>}
      </div>
      {tabDefs.length > 0 && (
        <div className="flex overflow-x-auto border-b border-black/5 bg-white/60">
          {tabDefs.map(tab => {
            const isActive = tab.key === resolvedTab
            const count = groups[tab.key].length
            const allDone = count > 0 && groups[tab.key].every(i => i.hasTodayUpdate)
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`flex-shrink-0 flex items-center gap-1 px-3 py-2 text-xs font-medium transition-all border-b-2 ${
                  isActive ? tab.active : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}>
                <span>{tab.label}</span>
                <span className={`text-xs rounded-full px-1 py-0.5 font-semibold ${
                  allDone ? 'bg-green-100 text-green-700' : isActive ? tab.badge : 'bg-gray-100 text-gray-400'
                }`}>{allDone ? '✓' : count}</span>
              </button>
            )
          })}
        </div>
      )}
      <div className="divide-y divide-black/5">
        {items.length === 0
          ? <p className="text-xs text-gray-400 text-center py-4">Belum ada tugas di kategori ini</p>
          : resolvedTab === 'project'
            ? groupByProject(items).map(({ key, project, items: pItems }) => (
                <div key={key}>
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white/50">
                    <Link href={`/projects/${project.id}`} className="text-xs font-bold text-gray-700 hover:underline truncate">
                      {project.id ? projectLabel(project) : project.name}
                    </Link>
                    <span className="text-xs text-gray-400 shrink-0">{pItems.filter(i => i.hasTodayUpdate).length}/{pItems.length}</span>
                  </div>
                  <div className="divide-y divide-black/5 pl-6">
                    {pItems.map(item => <ReadOnlyTaskCard key={`${item.kind}-${item.id}`} item={item} hideAssignee hideProject tint="bg-transparent border-transparent" />)}
                  </div>
                </div>
              ))
            : items.map(item => <ReadOnlyTaskCard key={`${item.kind}-${item.id}`} item={item} hideAssignee tint="bg-transparent border-transparent" />)
        }
      </div>
    </div>
  )
}

// Anggota yang masih punya tugas belum di-update hari ini. Yang wajib update di atas,
// yang sedang event/syuting atau cuti di bawah karena tidak ditagih.
function pendingMembers(items) {
  const byId = {}
  for (const i of items) {
    if (i.hasTodayUpdate) continue
    const key = i.assignee?.id || 'none'
    if (!byId[key]) byId[key] = { key, name: i.assignee?.name || 'Tanpa penanggung jawab', count: 0, excuse: i.onLeave ? 'Cuti' : i.onEventDay ? 'Sedang event atau syuting' : null }
    byId[key].count++
  }
  return Object.values(byId).sort((a, b) => !!a.excuse - !!b.excuse || b.count - a.count || a.name.localeCompare(b.name, 'id'))
}

// Daftar divisi: divisi pertama yang masih punya tugas belum di-update langsung terbuka.
function TeamUpdates({ groups, onSave }) {
  const firstPending = groups.find(g => g.items.some(i => !i.hasTodayUpdate))?.divisi
  return (
    <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white">
      {groups.map(g => <DivisionGroup key={g.divisi} group={g} onSave={onSave} defaultOpen={g.divisi === firstPending} />)}
    </div>
  )
}

function TeamCount({ items }) {
  if (!items.length) return null
  return (
    <p className="text-sm text-gray-500">
      {items.filter(i => i.hasTodayUpdate).length} dari {items.length} tugas sudah di-update, batas {EVENING_DEADLINE_HOUR_WIB}.00
    </p>
  )
}

const PENDING_SHOWN = 6

function DivisionGroup({ group, onSave, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const [showAll, setShowAll] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // all | updated | pending
  useRevealTarget(group.items, () => { setOpen(true); setShowAll(true); setSearch(''); setStatusFilter('all') })
  const doneCount  = group.items.filter(i => i.hasTodayUpdate).length
  const totalCount = group.items.length
  const pendingCount = totalCount - doneCount
  const pending = pendingMembers(group.items)

  // Task Project: task biasa + personal task dengan project, dikelompokkan per project
  const projectItems      = group.items.filter(i => i.kind === 'task' || (i.kind === 'personal' && i.project))

  const filtered = projectItems.filter(i => {
    const q = search.toLowerCase()
    const matchName = !q || i.title.toLowerCase().includes(q) || (i.assignee?.name || '').toLowerCase().includes(q)
      || (i.project?.name || '').toLowerCase().includes(q)
      || (i.project?.client?.name || '').toLowerCase().includes(q)
    const matchStatus = statusFilter === 'all' || (statusFilter === 'updated' ? i.hasTodayUpdate : !i.hasTodayUpdate)
    return matchName && matchStatus
  })

  // Kelompokkan per project
  const projectGroups = []
  const seen = {}
  for (const item of filtered) {
    const key = item.project ? projectLabel(item.project, item.clientName) : '(Tanpa Project)'
    if (!seen[key]) { seen[key] = []; projectGroups.push(key) }
    seen[key].push(item)
  }

  // Kelompokkan personal tasks per anggota
  // Urut sesuai struktur: PM, Project Officer, Producer, Production, ..., Internship
  const memberMap = {}
  const memberUser = {}
  // Semua tugas per orang (rutin + project), supaya tugas satu orang terlihat di satu tempat
  for (const item of group.items) {
    const name = item.assignee?.name || 'Anggota'
    if (!memberMap[name]) { memberMap[name] = []; memberUser[name] = item.assignee || {} }
    memberMap[name].push(item)
  }
  const memberNames = sortByHierarchy(Object.keys(memberMap).sort(), name => memberUser[name])

  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        className="flex min-h-[76px] w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-brand-50 sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold leading-snug text-ink">{group.label}</span>
          <span className="block text-[13px] leading-5 text-gray-500">{totalCount} tugas aktif</span>
        </span>
        <span className={`text-right text-sm font-bold ${pendingCount > 0 ? 'text-amber-800' : 'text-brand-600'}`}>
          {pendingCount > 0 ? `${pendingCount} belum update` : totalCount > 0 ? 'Semua sudah update' : 'Tidak ada tugas'}
        </span>
        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-gray-500 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-4 sm:px-6">
          {pending.length > 0 && (
            <ul>
              {pending.slice(0, PENDING_SHOWN).map(m => (
                <li key={m.key} className="flex items-baseline justify-between gap-3 border-t border-gray-200 py-2.5 text-sm">
                  <span className="min-w-0 font-semibold text-ink">{m.name}</span>
                  <span className="text-right text-gray-500">{m.excuse ? `${m.excuse}, tidak ditagih` : `${m.count} tugas belum update`}</span>
                </li>
              ))}
              {pending.length > PENDING_SHOWN && (
                <li className="border-t border-gray-200 py-2.5 text-sm text-gray-500">{pending.length - PENDING_SHOWN} orang lagi</li>
              )}
            </ul>
          )}
          {totalCount > 0 && (
            <button type="button" aria-expanded={showAll} onClick={() => setShowAll(v => !v)}
              className="-ml-2 min-h-[44px] rounded-lg px-2 text-sm font-semibold text-brand-600 hover:bg-brand-50">
              {showAll ? 'Sembunyikan daftar tugas' : `Lihat semua ${totalCount} tugas`}
            </button>
          )}
          {(showAll || totalCount === 0) && (<>

          {/* Search bar — selalu tampil di atas */}
          <div className="flex gap-2 flex-wrap">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama anggota / tugas / project..."
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500 placeholder-gray-300" />
            <div className="flex gap-1">
              {[['all','Semua'],['updated','Sudah update'],['pending','Belum update']].map(([val, label]) => (
                <button key={val} onClick={() => setStatusFilter(val)}
                  className={`text-xs px-2.5 py-1.5 rounded-xl font-semibold border transition-colors ${
                    statusFilter === val ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'
                  }`}>{label}</button>
              ))}
            </div>
          </div>

          {projectItems.length > 0 && (
            <div>
              <p className="text-xs font-bold text-gray-400 mb-2">Task Project</p>
              <div className="space-y-2">
                {projectGroups.length === 0
                  ? <p className="text-sm text-gray-400 text-center py-4">{search || statusFilter !== 'all' ? 'Tidak ada yang cocok.' : ''}</p>
                  : projectGroups.map(key => (
                      <ProjectSubGroup key={key} projectKey={key} items={seen[key]} onSave={onSave} />
                    ))
                }
              </div>
            </div>
          )}

          {/* Semua tugas per anggota: tab Project + tab rutin */}
          {memberNames.length > 0 && (
            <div>
              <p className="text-xs font-bold text-gray-400 mb-2 mt-1">Tugas Individu Anggota</p>
              <div className="space-y-2">
                {memberNames
                  .filter(name => !search || name.toLowerCase().includes(search.toLowerCase()))
                  .map(name => (
                    <MemberPersonalTaskTabs key={name} name={name} tasks={memberMap[name]} />
                  ))}
              </div>
            </div>
          )}

          {memberNames.length === 0 && projectGroups.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-4">Tidak ada tugas aktif.</p>
          )}
          </>)}
        </div>
      )}
    </div>
  )
}

function CollapsibleSection({ title, count, defaultOpen = false, accent, children, revealItems }) {
  const [open, setOpen] = useState(defaultOpen)
  useRevealTarget(revealItems || [], () => setOpen(true))
  const headerCls = accent
    ? `w-full flex items-center justify-between px-4 py-3 text-left transition-colors ${accent}`
    : 'w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50/60 transition-colors'
  const titleCls = accent ? 'text-sm font-semibold text-white' : 'text-sm font-semibold text-gray-800'
  const countCls = accent ? 'text-xs bg-white/20 text-white rounded-full px-2 py-0.5 font-semibold' : 'text-xs bg-gray-100 text-gray-500 rounded-full px-2 py-0.5'
  const chevronCls = accent ? 'text-white/70 text-xs' : 'text-gray-400 text-xs'
  return (
    <div className="rounded-2xl overflow-hidden border border-gray-100 bg-white shadow-sm">
      <button onClick={() => setOpen(o => !o)} className={headerCls}>
        <div className="flex items-center gap-2">
          <span className={titleCls}>{title}</span>
          {count != null && <span className={countCls}>{count}</span>}
        </div>
        <span className={chevronCls}>{open ? '▲' : '▼'}</span>
      </button>
      {open && <div className="px-4 pb-4 space-y-2">{children}</div>}
    </div>
  )
}

// Personal task tab panel (shared across all render modes)
/**
 * Task project milik user (task project + tugas personal yang terhubung project) — selalu terbuka,
 * dikelompokkan: Terlambat · Deadline Hari Ini · Task Berjalan · Sudah Di-update Hari Ini.
 * Dipakai di semua mode (staf, pimpinan tim/Finance, Owner) agar task tidak tersembunyi.
 */
function MyProjectTaskList({ items, onSave, title }) {
  if (!items.length) return null
  return (
    <div>
      {title && <SectionHeader label={title} count={items.length} accent="bg-brand-500" />}
      <FilterSort items={items}>
          {(filtered) => {
            const todayFs = new Date(); todayFs.setHours(0,0,0,0)
            const fOverdue  = filtered.filter(t => !t.hasTodayUpdate && t.dueDate && new Date(t.dueDate) < todayFs)
            const fDueToday = filtered.filter(t => !t.hasTodayUpdate && t.dueDate && new Date(t.dueDate).setHours(0,0,0,0) === todayFs.getTime())
            const fOngoing  = filtered.filter(t => !t.hasTodayUpdate && (!t.dueDate || new Date(t.dueDate) >= todayFs) && !fDueToday.includes(t))
            const fUpdated  = filtered.filter(t => t.hasTodayUpdate)
            return (
              <div className="space-y-4 mt-2">
                {fOverdue.length > 0 && (
                  <div>
                    <SectionHeader label="Terlambat" count={fOverdue.length} accent="bg-red-500" color="text-red-600" />
                    <div className="space-y-3">{fOverdue.map(item => <TaskCard key={item.id} item={item} onSave={onSave} />)}</div>
                  </div>
                )}
                {fDueToday.length > 0 && (
                  <div>
                    <SectionHeader label="Deadline Hari Ini" count={fDueToday.length} accent="bg-amber-500" color="text-amber-700" />
                    <div className="space-y-3">{fDueToday.map(item => <TaskCard key={item.id} item={item} onSave={onSave} />)}</div>
                  </div>
                )}
                {fOngoing.length > 0 && (
                  <div>
                    <SectionHeader label="Task Berjalan" count={fOngoing.length} accent="bg-brand-400" />
                    <div className="space-y-3">{fOngoing.map(item => <TaskCard key={item.id} item={item} onSave={onSave} />)}</div>
                  </div>
                )}
                {fUpdated.length > 0 && (
                  <CollapsibleSection title="Sudah Di-update Hari Ini" count={fUpdated.length} defaultOpen={false} revealItems={fUpdated}>
                    <div className="space-y-2">{fUpdated.map(item => <TaskCard key={item.id} item={item} onSave={onSave} />)}</div>
                  </CollapsibleSection>
                )}
              </div>
            )
          }}
        </FilterSort>
    </div>
  )
}

const TIMING_TAB_DEFS = [
  { key: 'daily',    label: 'Harian',
    active: 'border-orange-400 text-orange-700 bg-orange-50',
    badge:  'bg-orange-100 text-orange-700' },
  { key: 'weekly',   label: 'Mingguan',
    active: 'border-blue-500 text-blue-700 bg-blue-50',
    badge:  'bg-blue-100 text-blue-700' },
  { key: 'monthly',  label: 'Bulanan',
    active: 'border-violet-500 text-violet-700 bg-violet-50',
    badge:  'bg-violet-100 text-violet-700' },
  { key: 'yearly',   label: 'Tahunan',
    active: 'border-emerald-500 text-emerald-700 bg-emerald-50',
    badge:  'bg-emerald-100 text-emerald-700' },
  { key: 'periodic', label: 'Berkala',
    active: 'border-teal-500 text-teal-700 bg-teal-50',
    badge:  'bg-teal-100 text-teal-700' },
  { key: 'other',    label: 'Sekali jalan',
    active: 'border-gray-500 text-gray-700 bg-gray-50',
    badge:  'bg-gray-200 text-gray-600' },
]

function PersonalTaskTabs({ tasks, onSave, onDelete, jump }) {
  const groups = {
    daily:    tasks.filter(i => i.timing === 'daily'),
    weekly:   tasks.filter(i => i.timing === 'weekly'),
    monthly:  tasks.filter(i => i.timing === 'monthly'),
    yearly:   tasks.filter(i => i.timing === 'yearly'),
    periodic: tasks.filter(i => i.timing === 'periodic'),
    other:    tasks.filter(i => !i.timing),
  }
  const tabDefs = TIMING_TAB_DEFS.filter(t => groups[t.key].length > 0)
  const [activeTab, setActiveTab] = useState(tabDefs[0]?.key || 'other')
  useRevealTarget(tasks, it => setActiveTab(it.timing || 'other'))

  // Form "Tambah tugas personal" ada di atas halaman; setelah tugas ditambah, buka tab frekuensinya
  useEffect(() => {
    if (jump?.timing) setActiveTab(jump.timing)
  }, [jump])

  // If the active tab becomes empty (e.g. task deleted), fall back
  const resolvedTab = tabDefs.find(t => t.key === activeTab) ? activeTab : tabDefs[0]?.key
  const items = groups[resolvedTab] || []

  if (tabDefs.length === 0) return null

  return (
    <div className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-hidden">
      <div className="flex overflow-x-auto border-b border-gray-100 bg-gray-50/50">
        {tabDefs.map(tab => {
          const isActive = tab.key === resolvedTab
          const count = groups[tab.key].length
          const allDone = count > 0 && groups[tab.key].every(i => i.hasTodayUpdate)
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-shrink-0 flex items-center gap-1.5 px-4 py-3 text-sm font-medium transition-all border-b-2 ${
                isActive ? tab.active : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100/60'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-xs rounded-full px-1.5 py-0.5 font-semibold ${
                allDone ? 'bg-green-100 text-green-700' : isActive ? tab.badge : 'bg-gray-200 text-gray-500'
              }`}>
                {allDone ? '✓' : count}
              </span>
            </button>
          )
        })}
      </div>

      <div className="px-4 pb-4 pt-4">
        {items.length > 0 ? (
          <div className="space-y-2">
            {items.map(item => (
              <TaskCard key={item.id} item={item} onSave={onSave} onDelete={onDelete} />
            ))}
          </div>
        ) : (
          <p className="text-center py-6 text-gray-400 text-sm">Belum ada tugas di kategori ini</p>
        )}
      </div>
    </div>
  )
}

// Tandai satu tugas sudah diupdate hari ini di data lokal (di semua daftar tempat ia muncul)
function markItemUpdated(data, target, latestUpdate, extra = {}) {
  if (!data) return data
  const patch = it => (it && it.id === target.id && it.kind === target.kind)
    ? {
        ...it,
        hasTodayUpdate: true,
        latestUpdate,
        ...(latestUpdate.status === 'DONE' ? { status: 'DONE' } : {}),
        ...(extra.categoryGroup ? { categoryGroup: extra.categoryGroup, categoryDetail: extra.categoryDetail || null, categoryOther: extra.categoryOther || null } : {}),
      }
    : it
  const walk = v => {
    if (Array.isArray(v)) return v.map(x => walk(x))
    if (v && typeof v === 'object') {
      if ('id' in v && 'kind' in v) return patch(v)
      const out = {}
      for (const k of Object.keys(v)) out[k] = walk(v[k])
      return out
    }
    return v
  }
  return walk(data)
}

// Kalimat di bawah judul: tanggal, lalu hal yang masih perlu diurus hari ini.
function todaySummary({ events = 0, myItems = [], teamItems = [] }) {
  const date = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })
  const myPending = myItems.filter(i => !i.hasTodayUpdate).length
  const teamPending = teamItems.filter(i => !i.hasTodayUpdate).length
  const parts = [
    events > 0 && `${events} event berjalan`,
    myPending > 0 && `${myPending} dari ${myItems.length} tugasmu belum di-update`,
    myItems.length > 0 && myPending === 0 && 'semua tugasmu sudah di-update',
    teamPending > 0 && `${teamPending} tugas tim belum di-update`,
  ].filter(Boolean).join(', ')
  return parts ? `${date}. ${parts[0].toUpperCase()}${parts.slice(1)}.` : `${date}.`
}

// Main page

export default function MyTasksPage() {
  return (
    <CategoryProvider>
      <MyTasksPageBody />
    </CategoryProvider>
  )
}

function MyTasksPageBody() {
  const catCtx = useContext(CategoryCtx)
  const { data: session, status } = useSession()
  const router = useRouter()
  const [data, setData]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [checkIn, setCheckIn] = useState(null)
  const [briefingLog, setBriefingLog] = useState(null)
  const [hasFinanceMeeting, setHasFinanceMeeting] = useState(false)
  const [sharingSessions, setSharingSessions] = useState([])
  const [todayEvents, setTodayEvents] = useState([])
  const [tabJump, setTabJump] = useState(null)
  // Dicatat sekali saat halaman dibuka, supaya di HP bagian "Hari ini" tidak berpindah tempat setelah menekan konfirmasi
  const [dayDone, setDayDone] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  // Muat ulang data tanpa cache browser (data berubah tiap kali tugas diupdate) dan tanpa
  // mengganti halaman dengan skeleton: skeleton hanya saat pertama dibuka, sehingga posisi
  // gulir & isian kartu lain tidak hilang setiap kali satu tugas disimpan.
  const load = useCallback(() => {
    fetch('/api/my-tasks', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
      if (d) setData(d)
    }).catch(() => {}).finally(() => setLoading(false))
  }, [])

  // Kategori: muat ulang setelah ubah kategori, dan hitung "sering dipakai" dari tugas sendiri
  useEffect(() => { catCtx.reloadRef.current = load }, [catCtx, load])
  useEffect(() => {
    if (data) catCtx.setItems([...(data.items || []), ...(data.myItems || [])])
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/my-tasks/init', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null).then(d => {
      if (!d) {
        // Init gagal (mis. koneksi putus): tetap ambil status check-in agar kartu
        // check-in pagi & "Sudah selesai kerja hari ini?" tetap muncul
        fetch('/api/daily-checkin', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(ci => { if (ci) setCheckIn(ci) }).catch(() => {})
        return
      }
      setCheckIn(d.checkIn)
      setDayDone(!!d.checkIn?.eveningAt)
      if (d.briefingLog !== undefined) setBriefingLog(d.briefingLog)
      if (d.hasFinanceMeeting) setHasFinanceMeeting(true)
      if (Array.isArray(d.sharingSessions)) setSharingSessions(d.sharingSessions)
      if (Array.isArray(d.todayEvents)) setTodayEvents(d.todayEvents)
    })
    load()
  }, [status, load])

  async function handleEveningSubmit() {
    const res = await fetch('/api/daily-checkin', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    if (res.ok) { const d = await res.json(); setCheckIn(prev => ({ ...prev, eveningAt: d.eveningAt, showEveningForm: false })); return true }
    const j = await res.json().catch(() => ({}))
    alert(j.error || 'Gagal mengirim konfirmasi selesai kerja')
    return false
  }

  async function handleEveningUndo() {
    const res = await fetch('/api/daily-checkin', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ undo: true }),
    })
    if (res.ok) { setCheckIn(prev => ({ ...prev, eveningAt: null, showEveningForm: true })); return true }
    const j = await res.json().catch(() => ({}))
    alert(j.error || 'Gagal membatalkan')
    return false
  }

  async function saveProgress(item, statusVal, note, extra = {}) {
    const payload = { status: statusVal, note, ...extra }
    if (item.kind === 'task') payload.taskId = item.id
    else payload.personalTaskId = item.id
    const res = await fetch('/api/my-tasks/progress', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) {
      // Tampilkan hasil langsung (tanpa menunggu muat ulang), lalu sinkronkan dengan server
      const saved = await res.json().catch(() => null)
      setData(prev => markItemUpdated(prev, item, { status: statusVal, note: note || null, reason: saved?.reason ?? extra.reason ?? null, date: saved?.date, savedAt: saved?.updatedAt || new Date().toISOString() }, extra))
      load()
      return true
    }
    const err = await res.json().catch(() => ({})); alert(err.error || 'Gagal menyimpan')
    return false
  }

  async function addPersonalTask({ title, dueDate, projectId, timing, ...category }) {
    const res = await fetch('/api/my-tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, dueDate, projectId, timing: timing || null, ...category }),
    })
    if (res.ok) { load(); return true }
    const err = await res.json().catch(() => ({})); alert(err.error || 'Gagal menambah tugas')
    return false
  }

  async function removePersonalTask(id) {
    await fetch(`/api/my-tasks/personal/${id}`, { method: 'DELETE' })
    load()
  }

  if (status !== 'authenticated' || loading || !data) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-4">
          {[1,2,3].map(i => (
            <div key={i} className="rounded-2xl bg-white border border-gray-100 p-5 animate-pulse">
              <div className="h-4 bg-gray-100 rounded w-2/3 mb-3" />
              <div className="h-3 bg-gray-100 rounded w-1/3" />
            </div>
          ))}
        </main>
      </div>
    )
  }

  const addTaskForm = (
    <AddTaskForm
      projectOptions={data.projectOptions}
      defaultTiming="daily"
      onAdd={async (item) => {
        const ok = await addPersonalTask(item)
        if (ok !== false) setTabJump({ timing: item.timing || 'other', n: Date.now() })
        return ok
      }}
    />
  )

  const todaySection = tasksDone => (
    <Section title="Hari ini">
      <div className="divide-y divide-gray-200">
        <BriefingInAppCard status={briefingStatusOf(checkIn, briefingLog)} />
        <CheckInCard checkIn={checkIn} briefingLog={briefingLog} onEveningSubmit={handleEveningSubmit} onEveningUndo={handleEveningUndo} session={session} allTasksDone={tasksDone} />
        {hasFinanceMeeting && <FinanceMeetingRow />}
      </div>
    </Section>
  )

  const monthSection = (
    <Section title="Bulan ini">
      <div className="divide-y divide-gray-200">
        <PersonalStatsWidget />
        <DisciplinePanel currentUserId={session?.user?.id} />
      </div>
    </Section>
  )

  const noTasks = <p className="-mt-2 mb-3 text-[15px] leading-6 text-gray-500">Belum ada tugas untukmu. Tugas dari PM akan muncul di sini.</p>

  const exportButton = (
    <button type="button" onClick={() => window.open('/api/my-tasks/export', '_blank')} className="btn-secondary min-h-[44px] shrink-0">Export Excel</button>
  )

  // OWNER VIEW: task sendiri (editable) + monitoring tim (read-only)
  if (data.mode === 'owner') {
    const myItems        = data.myItems || []
    const myProjectTasks = myItems.filter(i => i.kind === 'task' || (i.kind === 'personal' && i.project))
    const myPersonalTasks = myItems.filter(i => i.kind === 'personal' && !i.project)
    const myPending      = myItems.filter(i => !i.hasTodayUpdate)
    const teamItems      = data.groups.flatMap(g => g.items)
    const teamLate       = teamItems.filter(i => !i.hasTodayUpdate && !i.onEventDay && !i.onLeave).length // tanpa yang sedang event/syuting atau cuti
    const mySharing      = sharingSessions.filter(s => s.userId === session?.user?.id)
    const dailyItems = myItems.filter(i => i.kind === 'task' || !i.timing || i.timing === 'daily')
    const ownerAllTasksDone = dailyItems.length === 0 || dailyItems.every(i => i.hasTodayUpdate)

    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <MyTasksLayout
          dayDone={dayDone}
          heading={<PageHeading title="Tugas Saya">{todaySummary({ myItems, teamItems })}</PageHeading>}
          today={todaySection(ownerAllTasksDone)}
          month={monthSection}
          tasks={<Section title="Tugasku">
          {myItems.length === 0 && noTasks}
          {addTaskForm}
          <div className="mt-6 space-y-4 empty:hidden">
          {mySharing.length > 0 && (
            <MySharingSessionCard sessions={mySharing}
              onUpdate={() => fetch('/api/sharing-sessions').then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) && setSharingSessions(d))} />
          )}

          {data.deadlinePassed && myPending.length > 0 && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3">
              <p className="text-sm font-bold text-red-700">Sudah lewat 21.00, {myPending.length} tugasmu belum di-update</p>
            </div>
          )}

          {/* Overdue task alert (owner) */}
          {(() => {
            const today2 = new Date(); today2.setHours(0,0,0,0)
            const od = myItems.filter(t => !t.hasTodayUpdate && t.dueDate && new Date(t.dueDate) < today2)
            if (!od.length) return null
            return (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 space-y-1.5">
                <p className="text-sm font-bold text-amber-800">{od.length} tugasmu sudah melewati tenggat waktu</p>
                <div className="space-y-1">
                  {od.slice(0, 3).map(t => {
                    const days = Math.floor((Date.now() - new Date(t.dueDate)) / 86400000)
                    return (
                      <div key={t.id} className="flex items-center justify-between text-xs">
                        <span className="text-amber-700 truncate flex-1 mr-2">{t.title}</span>
                        <span className="text-red-500 font-semibold shrink-0">{days} hari lalu</span>
                      </div>
                    )
                  })}
                  {od.length > 3 && <p className="text-xs text-amber-500">+{od.length - 3} tugas lainnya</p>}
                </div>
              </div>
            )
          })()}

          {/* Task project yang di-assign ke OWNER */}
          <MyProjectTaskList items={myProjectTasks} onSave={saveProgress} title="Task Project Saya" />

          <PersonalTaskTabs tasks={myPersonalTasks} onSave={saveProgress} onDelete={removePersonalTask} jump={tabJump} />

          </div>
          </Section>}
          team={<>
            {data.groups.length > 0 && (
            <Section title="Update tim" aside={<div className="flex flex-wrap items-center gap-x-4 gap-y-2"><TeamCount items={teamItems} />{exportButton}</div>}>
              {data.deadlinePassed && teamLate > 0 && (
                <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3">
                  <p className="text-sm font-bold text-red-700">Sudah lewat 21.00, {teamLate} tugas tim belum di-update (di luar yang event, syuting, atau cuti)</p>
                </div>
              )}
              <TeamUpdates groups={data.groups} onSave={saveProgress} />
            </Section>
            )}
          {sharingSessions.filter(s => s.status === 'UPCOMING').length > 0 && (
            <CollapsibleSection title="Jadwal Sharing Session" count={sharingSessions.filter(s => s.status === 'UPCOMING').length}>
              <AllSharingSessionsTable sessions={sharingSessions} />
            </CollapsibleSection>
          )}
          </>}
        />
      </div>
    )
  }

  // DIRECTOR VIEW
  if (data.mode === 'director') {
    const allItems   = data.groups.flatMap(g => g.items)
    const totalDone  = allItems.filter(i => i.hasTodayUpdate).length
    const totalItems = allItems.length

    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <MyTasksLayout
          dayDone
          heading={
            <div className="flex flex-wrap items-start justify-between gap-4">
              <PageHeading title="Monitoring Tim">{todaySummary({ teamItems: allItems })}</PageHeading>
              {exportButton}
            </div>
          }
          month={monthSection}
          tasks={<>
            <Section title="Update tim" aside={<TeamCount items={allItems} />}>
              {data.deadlinePassed && totalDone < totalItems && (
                <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3">
                  <p className="text-sm font-bold text-red-700">Sudah lewat 21.00, {totalItems - totalDone} tugas belum di-update</p>
                </div>
              )}
              <TeamUpdates groups={data.groups} onSave={saveProgress} />
            </Section>
          {sharingSessions.filter(s => s.status === 'UPCOMING').length > 0 && (
            <CollapsibleSection title="Jadwal Sharing Session" count={sharingSessions.filter(s => s.status === 'UPCOMING').length}>
              <AllSharingSessionsTable sessions={sharingSessions} />
            </CollapsibleSection>
          )}
          </>}
        />
      </div>
    )
  }

  // TEAM LEAD VIEW
  if (data.mode === 'team_lead') {
    const myItems      = data.myItems || []
    const teamItems    = data.groups.flatMap(g => g.items)
    const myPending    = myItems.filter(i => !i.hasTodayUpdate)
    const myProjectTasks  = myItems.filter(i => i.kind === 'task' || (i.kind === 'personal' && i.project))
    const myPersonalTasks = myItems.filter(i => i.kind === 'personal' && !i.project)
    const mySharing = sharingSessions.filter(s => s.userId === session?.user?.id)
    const dailyItems = myItems.filter(i => i.kind === 'task' || !i.timing || i.timing === 'daily')
    const teamLeadAllTasksDone = dailyItems.length === 0 || dailyItems.every(i => i.hasTodayUpdate)

    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <MyTasksLayout
          dayDone={dayDone}
          heading={<PageHeading title="Tugas Saya">{todaySummary({ events: todayEvents.length, myItems, teamItems })}</PageHeading>}
          event={todayEvents.length > 0 && <EventDayBanner events={todayEvents} canManageRundown={true} />}
          today={todaySection(teamLeadAllTasksDone)}
          month={monthSection}
          tasks={<Section title="Tugasku">
          {myItems.length === 0 && noTasks}
          {addTaskForm}
          <div className="mt-6 space-y-4 empty:hidden">
          {mySharing.length > 0 && (
            <MySharingSessionCard sessions={mySharing}
              onUpdate={() => fetch('/api/sharing-sessions').then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) && setSharingSessions(d))} />
          )}

          {data.deadlinePassed && myPending.length > 0 && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3">
              <p className="text-sm font-bold text-red-700">Sudah lewat 21.00, {myPending.length} tugasmu belum di-update</p>
            </div>
          )}

          {/* Overdue task alert (team_lead) */}
          {(() => {
            const today2 = new Date(); today2.setHours(0,0,0,0)
            const od = myItems.filter(t => !t.hasTodayUpdate && t.dueDate && new Date(t.dueDate) < today2)
            if (!od.length) return null
            return (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 space-y-1.5">
                <p className="text-sm font-bold text-amber-800">{od.length} tugasmu sudah melewati tenggat waktu</p>
                <div className="space-y-1">
                  {od.slice(0, 3).map(t => {
                    const days = Math.floor((Date.now() - new Date(t.dueDate)) / 86400000)
                    return (
                      <div key={t.id} className="flex items-center justify-between text-xs">
                        <span className="text-amber-700 truncate flex-1 mr-2">{t.title}</span>
                        <span className="text-red-500 font-semibold shrink-0">{days} hari lalu</span>
                      </div>
                    )
                  })}
                  {od.length > 3 && <p className="text-xs text-amber-500">+{od.length - 3} tugas lainnya</p>}
                </div>
                <p className="text-xs text-amber-600">Segera update status atau hubungi PM jika ada kendala.</p>
              </div>
            )
          })()}

          <MyProjectTaskList items={myProjectTasks} onSave={saveProgress} title="Task Project Saya" />

          {/* Personal tasks — team_lead */}
          <PersonalTaskTabs tasks={myPersonalTasks} onSave={saveProgress} onDelete={removePersonalTask} jump={tabJump} />

          </div>
          </Section>}
          team={<>
            {data.groups.length > 0 && (
            <Section title="Update tim" aside={<TeamCount items={teamItems} />}>
              <TeamUpdates groups={data.groups} onSave={saveProgress} />
            </Section>
            )}
          {sharingSessions.filter(s => s.status === 'UPCOMING').length > 0 && (
            <CollapsibleSection title="Jadwal Sharing Session" count={sharingSessions.filter(s => s.status === 'UPCOMING').length}>
              <AllSharingSessionsTable sessions={sharingSessions} />
            </CollapsibleSection>
          )}
          </>}
        />
      </div>
    )
  }

  // PERSONAL VIEW (operational staff)
  const allItems    = data.items || []
  // Personal task yg ada project-nya → ikut grup project tasks
  // Personal task tanpa project → tetap di "Catatan & To-Do"
  const projectTasks  = allItems.filter(i => i.kind === 'task' || (i.kind === 'personal' && i.project))
  const personalTasks = allItems.filter(i => i.kind === 'personal' && !i.project)

  const pendingCount = allItems.filter(i => !i.hasTodayUpdate).length
  const dailyItems = allItems.filter(i => i.kind === 'task' || !i.timing || i.timing === 'daily')
  const personalAllTasksDone = dailyItems.length === 0 || dailyItems.every(i => i.hasTodayUpdate)
  const mySharing = sharingSessions.filter(s => s.userId === session?.user?.id)

  const today = new Date(); today.setHours(0,0,0,0)
  const overdueTasks  = projectTasks.filter(t => !t.hasTodayUpdate && t.dueDate && new Date(t.dueDate) < today)


  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <MyTasksLayout
        dayDone={dayDone}
        heading={
          <PageHeading title="Tugas Saya">
            {todaySummary({ events: todayEvents.length, myItems: allItems })}
            {pendingCount > 0 && ` ${checkIn?.onLeave ? 'Kamu sedang cuti atau ganti hari, tidak wajib update hari ini.' : checkIn?.eventDay ? eventDayNote(checkIn) : `Batas update pukul ${EVENING_DEADLINE_HOUR_WIB}.00 WIB.`}`}
          </PageHeading>
        }
        event={todayEvents.length > 0 && <EventDayBanner events={todayEvents} canManageRundown={false} />}
        today={todaySection(personalAllTasksDone)}
        month={monthSection}
        tasks={<Section title="Tugasku">
        {allItems.length === 0 && noTasks}
        {addTaskForm}
        <div className="mt-6 space-y-4 empty:hidden">
        {data.deadlinePassed && pendingCount > 0 && (
          <div className="rounded-2xl bg-red-50 border-2 border-red-200 px-4 py-3">
            <p className="text-sm font-bold text-red-700">Sudah lewat jam 21:00</p>
            <p className="text-xs text-red-500 mt-0.5">{pendingCount} tugas belum di-update, segera isi sebelum dicatat sebagai tidak hadir</p>
          </div>
        )}

        {/* Overdue task alert */}
        {overdueTasks.length > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 space-y-1.5">
            <p className="text-sm font-bold text-amber-800">{overdueTasks.length} tugas sudah melewati tenggat waktu</p>
            <div className="space-y-1">
              {overdueTasks.slice(0, 3).map(t => {
                const days = Math.floor((Date.now() - new Date(t.dueDate)) / 86400000)
                return (
                  <div key={t.id} className="flex items-center justify-between text-xs">
                    <span className="text-amber-700 truncate flex-1 mr-2">{t.title}</span>
                    <span className="text-red-500 font-semibold shrink-0">{days} hari lalu</span>
                  </div>
                )
              })}
              {overdueTasks.length > 3 && <p className="text-xs text-amber-500">+{overdueTasks.length - 3} tugas lainnya</p>}
            </div>
            <p className="text-xs text-amber-600 mt-1">Segera update status atau hubungi PM jika ada kendala.</p>
          </div>
        )}

        {mySharing.length > 0 && (
          <MySharingSessionCard sessions={mySharing}
            onUpdate={() => fetch('/api/sharing-sessions').then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) && setSharingSessions(d))} />
        )}

        {/* Task Project (terbuka, dikelompokkan per urgensi) */}
        <MyProjectTaskList items={projectTasks} onSave={saveProgress} />

        {/* Personal tasks — personal mode */}
        <PersonalTaskTabs tasks={personalTasks} onSave={saveProgress} onDelete={removePersonalTask} jump={tabJump} />

        </div>
        </Section>}
        team={
          sharingSessions.some(s => s.status === 'UPCOMING') && (
            <CollapsibleSection title="Jadwal Sharing Session" count={sharingSessions.filter(s => s.status === 'UPCOMING').length}>
              <AllSharingSessionsTable sessions={sharingSessions} />
            </CollapsibleSection>
          )
        }
      />
    </div>
  )
}
