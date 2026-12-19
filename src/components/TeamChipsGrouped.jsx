'use client'
import { useMemo } from 'react'
import { groupTeam } from '@/lib/teamGroups'

/**
 * Chip Anggota Tim dikelompokkan per jabatan (Kreatif, Manager, ... Internship).
 * props: users, selectedIds, onToggle(id)
 */
export default function TeamChipsGrouped({ users = [], selectedIds = [], onToggle }) {
  const groups = useMemo(() => groupTeam(users), [users])
  const sel = new Set(selectedIds)

  return (
    <div className="max-h-[60vh] overflow-y-auto px-2.5 py-2 border border-gray-200 rounded-lg bg-white divide-y divide-gray-100">
      {groups.map(g => {
        const on = g.users.filter(u => sel.has(u.id)).length
        return (
          <div key={g.key} role="group" aria-label={g.label} className="py-2 first:pt-0.5 last:pb-0.5">
            <p className="flex items-baseline justify-between text-xs font-semibold text-brand mb-1.5">
              {g.label}
              <span className="font-normal text-gray-500">{on ? `${on}/${g.users.length} dipilih` : `${g.users.length} orang`}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {g.users.map(u => {
                const isOn = sel.has(u.id)
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onToggle(u.id)}
                    aria-pressed={isOn}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${isOn ? 'bg-brand text-white border-brand' : 'bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-300'}`}
                  >
                    {isOn && '✓ '}{u.name}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
