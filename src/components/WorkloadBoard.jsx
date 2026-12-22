'use client'
import { useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { ACTIVE_STATUSES, DIVISION_LABEL, STATUS_LABEL } from '@/lib/constants'
import { dayKey, formatDayRange, todayKey } from '@/lib/eventDates'
import { projectLabel } from '@/lib/projectLabel'
import { canScoreKpi } from '@/lib/rbac'

const OVERLOAD = 6 // skor di atas ini = overload

const LEVELS = [
  { key: 'overload', label: 'Overload', range: `skor di atas ${OVERLOAD}`, test: s => s > OVERLOAD, tone: 'text-red-700' },
  { key: 'padat', label: 'Padat', range: 'skor di atas 4 sampai 6', test: s => s > 4 && s <= OVERLOAD, tone: 'text-amber-800' },
  { key: 'normal', label: 'Normal', range: 'skor di atas 2 sampai 4', test: s => s > 2 && s <= 4, tone: 'text-gray-900' },
  { key: 'ringan', label: 'Ringan', range: 'skor sampai 2', test: s => s > 0 && s <= 2, tone: 'text-gray-900' },
  { key: 'kosong', label: 'Kosong', range: 'tanpa beban project', test: s => s <= 0, tone: 'text-gray-900' },
]
export const isOverload = score => score > OVERLOAD

const TASK_PREVIEW = 5

const formatScore = n => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const stageName = s => (STATUS_LABEL[s] || s).split('/')[0]
const divisionName = d => DIVISION_LABEL[d] || (d === 'MARKETING' ? 'Marketing' : 'Tanpa divisi')
const involvedOf = w => (w.projects || []).filter(p => p.involved)

// Skala bar sama untuk semua orang, supaya panjangnya bisa dibandingkan langsung.
const scaleFor = list => Math.max(8, ...list.map(w => Math.ceil(w.loadScore)))

/** Daftar beban kerja tim, dikelompokkan per tingkat beban. Ketuk nama untuk membuka detail di bawahnya. */
export default function WorkloadBoard({ members, showDivision, session, teamList, onChanged }) {
  const [openId, setOpenId] = useState(null)
  const max = scaleFor(members)

  if (members.length === 0) {
    return <p className="card px-5 py-8 text-sm text-gray-600">Belum ada anggota aktif di divisi ini. Pilih divisi lain untuk melihat bebannya.</p>
  }

  return (
    <section aria-labelledby="judul-beban" className="card overflow-hidden">
      <div className="px-4 sm:px-5 pt-4 pb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 id="judul-beban" className="text-base font-bold text-gray-900">Beban per orang</h2>
        <Legend />
      </div>
      {LEVELS.map(level => {
        const people = members.filter(w => level.test(w.loadScore))
        if (people.length === 0) return null
        return (
          <section key={level.key} aria-labelledby={`beban-${level.key}`} className="border-t border-gray-200">
            <h3 id={`beban-${level.key}`} className="px-4 sm:px-5 pt-3.5 pb-1.5 text-sm">
              <span className={clsx('font-bold', level.tone)}>{level.label}</span>
              <span className="text-gray-500"> {people.length} orang, {level.range}</span>
            </h3>
            <ul className="pb-1.5">
              {people.map(w => (
                <PersonRow
                  key={w.user.id}
                  data={w}
                  max={max}
                  showDivision={showDivision}
                  open={openId === w.user.id}
                  onToggle={() => setOpenId(id => (id === w.user.id ? null : w.user.id))}
                >
                  <PersonDetail data={w} session={session} teamList={teamList} canReassign onChanged={onChanged} />
                </PersonRow>
              ))}
            </ul>
          </section>
        )
      })}
    </section>
  )
}

/** Tampilan untuk anggota biasa: hanya bebannya sendiri, detail langsung terbuka. */
export function MyWorkload({ data, session }) {
  const level = LEVELS.find(l => l.test(data.loadScore))
  return (
    <section aria-labelledby="judul-beban-saya" className="card overflow-hidden">
      <div className="px-4 sm:px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="judul-beban-saya" className="text-base font-bold text-gray-900">
            Skor {formatScore(data.loadScore)}, <span className={level.tone}>{level.label.toLowerCase()}</span>
          </h2>
          <p className="text-sm text-gray-500">{projectCount(data)}</p>
        </div>
        <LoadBar data={data} max={scaleFor([data])} />
        <Legend />
      </div>
      <PersonDetail data={data} session={session} />
    </section>
  )
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      <li>Satu blok, satu project</li>
      <li className="flex items-center gap-1.5"><span className="w-3.5 h-3 rounded-[3px] bg-brand-600" aria-hidden="true" />sebagai PIC</li>
      <li className="flex items-center gap-1.5"><span className="w-3.5 h-3 rounded-[3px] bg-brand-300" aria-hidden="true" />sebagai anggota</li>
      <li className="flex items-center gap-1.5"><span className="h-3.5 border-l-2 border-dashed border-red-600" aria-hidden="true" />batas overload</li>
    </ul>
  )
}

function projectCount(w) {
  const active = involvedOf(w)
  if (active.length === 0) return 'tanpa project aktif'
  const pic = active.filter(p => p.isPic).length
  const role = pic === 0 ? '' : pic === active.length ? ', semua PIC' : `, ${pic} PIC`
  return `${active.length} project${role}`
}

// Panjang blok = bobot project itu, jadi panjang seluruh bar = skor.
function LoadBar({ data, max }) {
  const blocks = involvedOf(data)
    .filter(p => p.weight > 0)
    .sort((a, b) => b.isPic - a.isPic || ACTIVE_STATUSES.indexOf(a.status) - ACTIVE_STATUSES.indexOf(b.status))
  return (
    <div aria-hidden="true" className="relative">
      <div className="flex h-5 rounded-[5px] bg-gray-100 overflow-hidden">
        {blocks.map(p => (
          <span key={p.id} className="h-full pr-[2px]" style={{ width: `${(p.weight / max) * 100}%` }}
            title={`${projectLabel(p)}: ${stageName(p.status)}, skor ${formatScore(p.weight)}`}>
            <span className={clsx('block h-full rounded-[3px]', p.isPic ? 'bg-brand-600' : 'bg-brand-300')} />
          </span>
        ))}
      </div>
      {/* Alas putih supaya garis tetap terlihat di atas blok gelap. */}
      <span className="absolute -inset-y-1 w-1.5 flex justify-center bg-white" style={{ left: `calc(${(OVERLOAD / max) * 100}% - 4px)` }}>
        <span className="border-l-2 border-dashed border-red-600" />
      </span>
    </div>
  )
}

function PersonRow({ data, max, showDivision, open, onToggle, children }) {
  const { user, loadScore } = data
  const detailId = `detail-${user.id}`
  const subtitle = [user.jobTitle || user.role, showDivision && divisionName(user.divisi)].filter(Boolean).join(', ')
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        className={clsx(
          'w-full text-left px-4 sm:px-5 py-2.5 grid items-center gap-x-4 gap-y-2 transition-colors',
          'grid-cols-[minmax(0,1fr)_auto_1rem] md:grid-cols-[12rem_minmax(0,1fr)_8.5rem_3rem_1rem] lg:gap-x-6',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
          open ? 'bg-brand-50' : 'hover:bg-gray-50 active:bg-gray-100'
        )}
      >
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug text-gray-900 truncate">{user.name}</span>
          <span className="block text-[13px] leading-snug text-gray-500 truncate">
            {subtitle}<span className="md:hidden">, {projectCount(data)}</span>
          </span>
        </span>
        <span className="order-last md:order-none col-span-full md:col-span-1"><LoadBar data={data} max={max} /></span>
        <span className="hidden md:block text-[13px] text-gray-600 tabular-nums">{projectCount(data)}</span>
        <span className={clsx('text-right text-xl font-extrabold tracking-tight tabular-nums', isOverload(loadScore) ? 'text-red-700' : 'text-gray-900')}>
          <span className="sr-only">Skor </span>{formatScore(loadScore)}
        </span>
        <ChevronDownIcon className={clsx('w-4 h-4 text-gray-500 transition-transform duration-200 ease-out motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && <div id={detailId} className="border-b border-gray-200">{children}</div>}
    </li>
  )
}

function PersonDetail({ data, session, teamList = [], canReassign = false, onChanged }) {
  // Aturan penilai butuh email, yang hanya ada di teamList.
  const canRate = canScoreKpi(session?.user, teamList.find(u => u.id === data.user.id) || data.user)
  return (
    <div className="px-4 sm:px-5 py-5 border-t border-gray-200 space-y-6">
      <div className="grid lg:grid-cols-2 gap-x-10 gap-y-7">
        <ProjectList data={data} />
        <TaskList data={data} teamList={teamList} canReassign={canReassign} onChanged={onChanged} />
      </div>
      {canRate && (
        <Link href={`/scores?tab=kpi&userId=${data.user.id}`} className={clsx(linkButton, 'inline-flex items-center')}>
          {data.user.id === session.user.id ? 'Isi Penilaian Diri' : `Nilai KPI ${data.user.name}`}
        </Link>
      )}
    </div>
  )
}

const linkButton = 'min-h-[44px] sm:min-h-0 sm:py-1 text-sm font-semibold text-brand-600 hover:underline'

function ProjectList({ data }) {
  const [showAll, setShowAll] = useState(false)
  const all = data.projects || []
  const active = involvedOf(data)
  const shown = showAll ? all : active
  return (
    <section className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 sm:min-h-[1.75rem]">
        <h4 className="text-sm font-bold text-gray-900">{showAll ? `Semua project (${all.length})` : `Project aktif (${active.length})`}</h4>
        {all.length > active.length && (
          <button type="button" onClick={() => setShowAll(v => !v)} className={linkButton}>
            {showAll ? 'Aktif saja' : `Lihat semua (${all.length})`}
          </button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Tidak ada project yang sedang dikerjakan.</p>
      ) : (
        <ul className="mt-2 border-t border-gray-200 divide-y divide-gray-100">
          {shown.map(p => {
            const start = dayKey(p.startDate)
            return (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="flex items-center gap-4 py-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded">
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-gray-900 break-words group-hover:text-brand-700 group-hover:underline">{projectLabel(p)}</span>
                    <span className="block text-[13px] text-gray-500">
                      {p.isPic && <span className="font-semibold text-brand-700">PIC, </span>}
                      {stageName(p.status)}
                      {start && `, ${formatDayRange(start, dayKey(p.endDate), { month: 'short', year: true })}`}
                    </span>
                  </span>
                  {p.involved && <span className="shrink-0 text-[13px] text-gray-600 tabular-nums">skor {formatScore(p.weight)}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function TaskList({ data, teamList, canReassign, onChanged }) {
  const [showAll, setShowAll] = useState(false)
  const [movedIds, setMovedIds] = useState([])
  const [savingId, setSavingId] = useState(null)
  const [error, setError] = useState('')
  const today = todayKey()

  // Tenggat paling dekat di atas, tanpa tenggat paling bawah.
  const tasks = (data.tasks || [])
    .filter(t => !movedIds.includes(t.id))
    .sort((a, b) => (dayKey(a.dueDate) || '9999').localeCompare(dayKey(b.dueDate) || '9999'))
  const shown = showAll ? tasks : tasks.slice(0, TASK_PREVIEW)

  const reassign = async (task, assigneeId) => {
    setSavingId(task.id)
    setError('')
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assigneeId }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'coba lagi sebentar')
      }
      setMovedIds(ids => [...ids, task.id])
      onChanged?.()
    } catch (e) {
      setError(`"${task.title}" belum dipindahkan: ${e instanceof TypeError ? 'cek koneksi internet lalu coba lagi' : e.message}.`)
    } finally {
      setSavingId(null)
    }
  }

  return (
    <section className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 sm:min-h-[1.75rem]">
        <h4 className="text-sm font-bold text-gray-900">Tugas berjalan ({tasks.length})</h4>
        {tasks.length > TASK_PREVIEW && (
          <button type="button" onClick={() => setShowAll(v => !v)} className={linkButton}>
            {showAll ? 'Ringkas' : `Lihat semua (${tasks.length})`}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      {tasks.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Tidak ada tugas yang belum selesai.</p>
      ) : (
        <ul className="mt-2 border-t border-gray-200 divide-y divide-gray-100">
          {shown.map(t => {
            const due = dayKey(t.dueDate)
            const late = due && due < today
            const flag = [
              t.priority === 'URGENT' ? 'Mendesak' : t.priority === 'HIGH' ? 'Prioritas tinggi' : '',
              t.status === 'BLOCKED' ? 'Terhambat' : '',
            ].filter(Boolean).join(', ')
            return (
              <li key={t.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 py-2.5">
                <div className="basis-full sm:basis-0 sm:flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 break-words">{t.title}</p>
                  {t.project && <p className="text-[13px] text-gray-500 truncate">{projectLabel(t.project)}</p>}
                  <p className="text-[13px] text-gray-500">
                    {flag && <span className="font-semibold text-amber-800">{flag}, </span>}
                    {due
                      ? <span className={clsx(late && 'font-semibold text-red-700')}>{late ? 'lewat tenggat' : 'tenggat'} {formatDayRange(due, due, { month: 'short', year: due.slice(0, 4) !== today.slice(0, 4) })}</span>
                      : 'tanpa tenggat'}
                  </p>
                </div>
                {canReassign && (
                  <select
                    aria-label={`Delegasikan tugas ${t.title}`}
                    className="select w-full sm:w-36 shrink-0 min-h-[44px] sm:min-h-0 text-[13px] disabled:opacity-60"
                    value=""
                    disabled={savingId === t.id}
                    onChange={e => e.target.value && reassign(t, e.target.value)}
                  >
                    <option value="">{savingId === t.id ? 'Memindahkan...' : 'Delegasikan'}</option>
                    {teamList.filter(u => u.id !== data.user.id).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
