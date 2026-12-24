'use client'
import { useState } from 'react'
import clsx from 'clsx'
import { ChevronDownIcon, ChevronRightIcon, ChatBubbleLeftIcon } from '@heroicons/react/20/solid'
import TaskStatusButton from '@/components/TaskStatusButton'
import { categoryLabel } from '@/lib/taskCategories'
import { dueKey, createdKey, lateDays, doneLateDays, groupTasks, taskSummary } from '@/lib/taskList'
import { formatDayRange } from '@/lib/eventDates'

// Kolom tabel baru muat mulai xl; di bawahnya baris jadi dua tingkat.
const COLS = 'xl:grid xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_5.5rem_4.5rem_8.5rem_2.5rem] xl:gap-3 xl:items-center'

export const shortDay = key => formatDayRange(key, '', { month: 'short' })

const PRIORITY = { HIGH: 'High', URGENT: 'Urgent' }

function Due({ task }) {
  if (task.openEnded) return <span className="text-gray-500">Open-ended</span>
  const due = dueKey(task)
  if (!due) return null
  const open = lateDays(task)
  const late = open || doneLateDays(task)
  return (
    <span className={open ? 'text-red-700 font-semibold' : 'text-gray-500'}>
      {shortDay(due)}
      {late > 0 && (
        <span className="block xl:inline text-red-700">
          <span className="hidden xl:inline"> · </span>telat {late} hr
        </span>
      )}
    </span>
  )
}

function Row({ task, canToggle, onToggle, onOpen, selected }) {
  const category = categoryLabel(task)
  const waiting = task.status === 'BLOCKED' && task.dependencies?.map(d => d.requiredTask.title).join(', ')
  const priority = task.status !== 'DONE' && PRIORITY[task.priority]
  const comments = task._count?.comments || 0
  const created = createdKey(task) && shortDay(createdKey(task))
  return (
    <li className={clsx('flex items-center pl-1 pr-3 border-t border-gray-100', selected ? 'bg-amber-50' : 'hover:bg-brand-50/60')}>
      <TaskStatusButton task={task} disabled={!canToggle} onToggle={onToggle} />
      <button
        type="button"
        onClick={onOpen}
        disabled={String(task.id).startsWith('temp_')}
        className={clsx('flex-1 min-w-0 min-h-[44px] py-1.5 pl-1 text-left flex items-center gap-3', COLS)}
      >
        <span className="flex-1 min-w-0 block">
          <span className="block xl:flex xl:items-center xl:gap-2 min-w-0">
            <span className={clsx('text-sm break-words xl:truncate', task.status === 'DONE' ? 'text-gray-700' : 'font-semibold text-gray-900')}>{task.title}</span>
            {priority && <span className="inline-block ml-2 xl:ml-0 shrink-0 align-text-bottom text-[11px] font-bold text-red-700 bg-red-50 rounded px-1.5 py-px">{priority}</span>}
          </span>
          <span className="block xl:hidden text-xs text-gray-500 truncate">
            {[task.assignee?.name, waiting ? `Menunggu: ${waiting}` : category].filter(Boolean).join(' · ')}
          </span>
          {created && <span className="block xl:hidden text-xs text-gray-500">Dibuat {created}</span>}
        </span>
        <span className="hidden xl:block text-[13px] text-gray-500 truncate" title={waiting || category || undefined}>
          {waiting ? `Menunggu: ${waiting}` : category}
        </span>
        <span className="hidden xl:block text-[13px] text-gray-800 truncate">{task.assignee?.name}</span>
        <span className="hidden xl:block text-xs text-gray-500 tabular-nums whitespace-nowrap">{created}</span>
        <span className="shrink-0 text-right xl:text-left text-xs tabular-nums whitespace-nowrap"><Due task={task} /></span>
        <span className={clsx('shrink-0 w-8 xl:w-auto flex items-center justify-end gap-0.5 text-xs font-semibold text-gray-500', !comments && 'invisible')}>
          <ChatBubbleLeftIcon className="w-3.5 h-3.5" aria-hidden="true" />
          {comments}
          <span className="sr-only"> komentar</span>
        </span>
      </button>
    </li>
  )
}

export default function ProjectTaskList({ tasks, canToggle, onToggle, onOpen, selectedId, onAdd }) {
  const [filter, setFilter] = useState('all')
  // Ditentukan sekali saat dibuka, supaya daftar tidak pindah susunan ketika task terakhir dicentang.
  const [mode, setMode] = useState(() => (tasks.length && tasks.every(t => t.status === 'DONE') ? 'area' : 'deadline'))
  const [pic, setPic] = useState('')
  const [toggled, setToggled] = useState({})

  const people = [...new Map(tasks.filter(t => t.assignee).map(t => [t.assignee.id, t.assignee.name]))]
    .sort((a, b) => a[1].localeCompare(b[1]))
  const activePic = people.some(([id]) => id === pic) ? pic : ''
  const mine = activePic ? tasks.filter(t => t.assignee?.id === activePic) : tasks
  const counts = taskSummary(mine)
  const shown = mine.filter(t => filter === 'all' || (filter === 'done') === (t.status === 'DONE'))
  const groups = groupTasks(shown, mode)

  const isOpen = key => {
    const id = `${mode}:${key}`
    if (id in toggled) return toggled[id]
    return !(mode === 'deadline' && key === 'done' && filter !== 'done' && groups.length > 1)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter status" className="flex bg-gray-200/70 rounded-xl p-1">
          {[['all', 'Semua', counts.total], ['open', 'Belum', counts.open], ['done', 'Selesai', counts.done]].map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={clsx('min-h-[36px] px-3 rounded-lg text-[13px] font-semibold', filter === key ? 'bg-white text-brand-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}
            >
              {label} {n}
            </button>
          ))}
        </div>
        <select aria-label="Kelompokkan menurut" value={mode} onChange={e => setMode(e.target.value)} className="select !w-auto !py-2 font-semibold">
          <option value="deadline">Menurut deadline</option>
          <option value="area">Menurut area</option>
          <option value="pic">Menurut PIC</option>
        </select>
        <select aria-label="Filter PIC" value={activePic} onChange={e => setPic(e.target.value)} className="select !w-auto !py-2 font-semibold">
          <option value="">Semua PIC</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        {onAdd && <button type="button" onClick={onAdd} className="btn-primary ml-auto">+ Task</button>}
      </div>

      <div className="card overflow-hidden">
        {groups.length > 0 && (
          <div aria-hidden="true" className="hidden xl:flex pl-1 pr-3 py-2 text-xs font-semibold text-gray-500">
            <span className="w-11 shrink-0" />
            <span className={clsx('flex-1 min-w-0 pl-1', COLS)}>
              <span>Task</span><span>Kategori</span><span>PIC</span><span>Dibuat</span><span>Deadline</span><span />
            </span>
          </div>
        )}
        {groups.map(group => {
          const open = isOpen(group.key)
          const Chevron = open ? ChevronDownIcon : ChevronRightIcon
          return (
            <section key={group.key}>
              <h3 className="border-t border-gray-200 bg-brand-50">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setToggled(t => ({ ...t, [`${mode}:${group.key}`]: !open }))}
                  className="w-full min-h-[40px] px-3 flex items-center gap-2 text-left text-[13px] font-bold text-brand-900"
                >
                  <Chevron className="w-4 h-4 text-gray-500 shrink-0" aria-hidden="true" />
                  <span className="flex-1 min-w-0 truncate">{group.label}</span>
                  <span className="text-xs font-semibold text-gray-500 tabular-nums">
                    {mode === 'deadline' ? `${group.tasks.length} task` : `${group.done} dari ${group.tasks.length}`}
                  </span>
                  {mode !== 'deadline' && (
                    <span className="w-16 h-1 rounded-full bg-brand-100 overflow-hidden" aria-hidden="true">
                      <span className="block h-full bg-brand-600" style={{ width: `${(group.done / group.tasks.length) * 100}%` }} />
                    </span>
                  )}
                </button>
              </h3>
              {open && (
                <ul>
                  {group.tasks.map(task => (
                    <Row
                      key={task.id}
                      task={task}
                      canToggle={canToggle(task)}
                      onToggle={() => onToggle(task.id, task.status)}
                      onOpen={() => onOpen(task.id)}
                      selected={selectedId === task.id}
                    />
                  ))}
                </ul>
              )}
            </section>
          )
        })}
        {!groups.length && (
          <p className="px-4 py-8 text-center text-sm text-gray-500">
            {tasks.length ? 'Tidak ada task yang cocok dengan filter ini.' : 'Belum ada task di project ini.'}
          </p>
        )}
      </div>
    </div>
  )
}

/** Ringkasan progres di samping daftar (layar lebar). */
export function TaskSummaryCard({ tasks }) {
  const s = taskSummary(tasks)
  if (!s.total) return null
  const rows = s.open
    ? [['Terlambat', s.overdue, s.overdue > 0], ['Jatuh tempo hari ini', s.dueToday]]
    : [['Tepat waktu', s.onTime], ['Selesai telat', s.doneLate, s.doneLate > 0], s.unknown > 0 && ['Tanpa data waktu', s.unknown]]
  return (
    <section aria-label="Ringkasan task" className="card p-4">
      <p className="text-3xl font-extrabold tracking-tight text-gray-900 tabular-nums">{s.done}/{s.total}</p>
      <p className="text-[13px] text-gray-500">{s.open ? `${s.open} task belum selesai` : 'Semua task selesai'}</p>
      <div className="mt-2 h-1.5 rounded-full bg-brand-100 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-brand-600" style={{ width: `${(s.done / s.total) * 100}%` }} />
      </div>
      <dl className="mt-3 space-y-1.5 text-[13px]">
        {[...rows, ['Komentar', s.comments]].filter(Boolean).map(([label, value, alert]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-gray-500">{label}</dt>
            <dd className={clsx('font-bold tabular-nums', alert ? 'text-red-700' : 'text-gray-900')}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
