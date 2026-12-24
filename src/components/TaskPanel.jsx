'use client'
import { useId } from 'react'
import { XMarkIcon } from '@heroicons/react/20/solid'
import DialogKeyboard from '@/components/DialogKeyboard'
import TaskStatusButton, { TASK_STATUS_NAME } from '@/components/TaskStatusButton'
import { todayKey } from '@/lib/eventDates'
import { categoryLabel } from '@/lib/taskCategories'
import { dueKey, createdKey, lateDays, doneLateDays } from '@/lib/taskList'
import { shortDay } from '@/components/ProjectTaskList'

const PRIORITY = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent' }

/** Panel detail satu task: info, diskusi (children), tombol hapus (footer). */
export default function TaskPanel({ task, canToggle, onToggle, onClose, panelRef, footer, composer, children }) {
  const titleId = useId()
  const late = lateDays(task)
  const doneLate = doneLateDays(task)
  const due = task.openEnded ? 'Open-ended' : dueKey(task) ? shortDay(dueKey(task)) : 'Belum diisi'
  const rows = [
    ['Status', TASK_STATUS_NAME[task.status] || task.status],
    ['PIC', task.assignee?.name || 'Belum ada'],
    ['Kategori', categoryLabel(task) || 'Belum diisi'],
    createdKey(task) && ['Dibuat', shortDay(createdKey(task))],
    ['Deadline', late ? `${due}, telat ${late} hari` : due, late > 0],
    task.status === 'DONE' && task.completedAt && [
      'Selesai', `${shortDay(todayKey(new Date(task.completedAt)))}${doneLate ? `, telat ${doneLate} hari` : ''}`, doneLate > 0,
    ],
    ['Prioritas', PRIORITY[task.priority] || task.priority],
    task.status === 'BLOCKED' && ['Menunggu', task.dependencies?.map(d => d.requiredTask.title).join(', ')],
  ].filter(Boolean)
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-ink/30" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-md h-full flex flex-col bg-white shadow-xl"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <DialogKeyboard onClose={onClose} />
        <div className="flex items-start gap-1 pl-2 pr-3 pt-3">
          <TaskStatusButton task={task} disabled={!canToggle} onToggle={onToggle} />
          <h2 id={titleId} className="flex-1 min-w-0 py-2 text-lg font-bold text-gray-900 break-words">{task.title}</h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100">
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        <div ref={panelRef} className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          <dl className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            {rows.map(([label, value, alert]) => (
              <div key={label} className="contents">
                <dt className="text-gray-500">{label}</dt>
                <dd className={alert ? 'font-semibold text-red-700' : 'font-semibold text-gray-900'}>{value}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-5 mb-2 text-sm font-bold text-gray-900">Diskusi</h3>
          <div className="space-y-2">{children}</div>
          {footer && <div className="mt-6">{footer}</div>}
        </div>
        <div className="border-t border-gray-100 px-4 pt-3" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
          {composer}
        </div>
      </div>
    </div>
  )
}
