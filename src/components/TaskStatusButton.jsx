'use client'
import clsx from 'clsx'
import { LockClosedIcon, CheckIcon } from '@heroicons/react/20/solid'

const NAME = { TODO: 'Belum dikerjakan', IN_PROGRESS: 'Dikerjakan', DONE: 'Selesai', BLOCKED: 'Terblokir' }
export const TASK_STATUS_NAME = NAME

/** Lingkaran status. Klik memutar: belum → dikerjakan → selesai → belum. */
export default function TaskStatusButton({ task, disabled, onToggle }) {
  const locked = disabled || task.status === 'BLOCKED'
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={locked}
      aria-label={`${task.title}: ${NAME[task.status] || task.status}${locked ? '' : '. Ubah status'}`}
      title={NAME[task.status]}
      className={clsx('w-11 h-11 shrink-0 flex items-center justify-center rounded-lg group', locked && 'cursor-default')}
    >
      <span className={clsx(
        'w-5 h-5 rounded-full border-2 flex items-center justify-center',
        task.status === 'DONE' && 'bg-green-100 border-green-100 text-green-700',
        task.status === 'IN_PROGRESS' && 'border-brand-600',
        task.status === 'TODO' && 'border-gray-300',
        task.status === 'TODO' && !locked && 'group-hover:border-brand-400',
        task.status === 'BLOCKED' && 'border-dashed border-gray-300 text-gray-500',
      )}>
        {task.status === 'DONE' && <CheckIcon className="w-3.5 h-3.5" />}
        {task.status === 'IN_PROGRESS' && <span className="w-2 h-2 bg-brand-600 rounded-full" />}
        {task.status === 'BLOCKED' && <LockClosedIcon className="w-3 h-3" />}
      </span>
    </button>
  )
}
