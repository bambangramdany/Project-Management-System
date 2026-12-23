'use client'
import { useEffect, useRef } from 'react'
import { STATUS_LABEL } from '@/lib/constants'
import { projectLabel } from '@/lib/projectLabel'

// Papan alur project untuk Mode Presentasi di halaman Briefing.
// Pemimpin (Direksi/PM/Producer) memilih tahap dan project; peserta lain mengikuti dan tidak bisa mengubah.
const STAGES = ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']
const DIVISIONS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'EVENT', label: 'EO' },
  { key: 'PH', label: 'PH' },
]

// Sorotan info tanggal per tahap (dihitung di server, lib/briefing.js → boardInfo)
const INFO_TONE = {
  strong: 'bg-brand-700 text-white',
  warn: 'bg-amber-100 text-amber-900',
  muted: 'bg-gray-100 font-medium text-gray-600',
}

function fmtDate(d) {
  if (!d) return null
  return new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })
}

export default function BriefingBoard({ state, projects, canControl, iAmPresenter, onSelect, stageRowRef, onStageScroll }) {
  const listRef = useRef(null)
  const division = DIVISIONS.some(d => d.key === state?.division) ? state.division : 'ALL'
  // Alur EO tidak memakai Post Production
  const stages = division === 'EVENT' ? STAGES.filter(s => s !== 'POST_PRODUCTION') : STAGES
  const stage = stages.includes(state?.stage) ? state.stage : 'HOLD'
  const selectedId = state?.projectId || null

  const scoped = division === 'ALL' ? projects : projects.filter(p => p.division === division)
  const counts = {}
  for (const p of scoped) counts[p.status] = (counts[p.status] || 0) + 1
  const list = scoped.filter(p => p.status === stage)

  // Peserta: project yang dipilih pemimpin otomatis terlihat
  useEffect(() => {
    const el = listRef.current?.querySelector('[data-selected="true"]')
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId, stage])

  // Tahap yang aktif selalu terlihat di deretan, juga untuk peserta yang baru masuk
  useEffect(() => {
    const row = stageRowRef?.current
    const chip = row?.querySelector('[aria-selected="true"]')
    if (!chip) return
    const box = row.getBoundingClientRect()
    const at = chip.getBoundingClientRect()
    if (at.left < box.left) row.scrollBy({ left: at.left - box.left - 12, behavior: 'smooth' })
    else if (at.right > box.right) row.scrollBy({ left: at.right - box.right + 12, behavior: 'smooth' })
  }, [stage, division, stageRowRef])

  // Peserta tidak bisa mengetuk apa pun di papan (pointer-events-none); gulir dan geser papan dikunci, ikut pemimpin
  const select = (next) => { if (canControl) onSelect({ division, stage, projectId: null, ...next }) }

  return (
    <div className="bg-white text-gray-900">
      <div className="sticky top-0 z-10 bg-white">
        <p className="px-3 pt-2 text-xs text-gray-600">
          {iAmPresenter ? 'Kamu memimpin papan ini. Peserta lain ikut melihat pilihan dan gulir layarmu.' : `Tampilan dan gulir layar mengikuti ${state?.presenterName || 'pemimpin briefing'}`}
        </p>
        <div className="flex gap-1.5 px-3 pt-2" role="tablist" aria-label="Divisi">
          {DIVISIONS.map(d => {
            const active = d.key === division
            return (
              <button
                key={d.key}
                type="button"
                aria-disabled={!canControl}
                role="tab"
                aria-selected={active}
                onClick={() => select({ division: d.key, stage: d.key === 'EVENT' && stage === 'POST_PRODUCTION' ? 'HOLD' : stage })}
                className={`rounded-lg px-3 py-1 text-xs font-bold ${active ? 'bg-ink text-white' : 'border border-gray-300 text-gray-700'} ${canControl ? '' : 'pointer-events-none'}`}>
                {d.label}
              </button>
            )
          })}
        </div>
        <div ref={stageRowRef} onScroll={onStageScroll} className={`flex gap-1.5 border-b px-3 py-2 ${canControl ? 'overflow-x-auto' : 'overflow-x-hidden'}`} role="tablist" aria-label="Tahap project">
          {stages.map(s => {
            const active = s === stage
            return (
              <button
                key={s}
                type="button"
                aria-disabled={!canControl}
                role="tab"
                aria-selected={active}
                onClick={() => select({ stage: s })}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${active ? 'bg-brand-700 text-white' : 'bg-gray-100 text-gray-700'} ${canControl ? '' : 'pointer-events-none'}`}>
                {STATUS_LABEL[s] || s} <span className={active ? 'text-white/80' : 'text-gray-500'}>{counts[s] || 0}</span>
              </button>
            )
          })}
        </div>
      </div>
      <ul ref={listRef} className="divide-y">
        {list.length === 0 && <li className="px-4 py-3 text-sm text-gray-500">Tidak ada project di tahap ini.</li>}
        {list.map(p => {
          const selected = p.id === selectedId
          const dates = [fmtDate(p.startDate), fmtDate(p.endDate)].filter(Boolean)
          return (
            <li key={p.id} data-selected={selected ? 'true' : undefined}>
              <button
                type="button"
                aria-disabled={!canControl}
                onClick={() => select({ projectId: selected ? null : p.id })}
                className={`block w-full px-4 py-2.5 text-left ${selected ? 'bg-brand-50 ring-2 ring-inset ring-brand-600' : ''} ${canControl ? 'hover:bg-gray-50' : 'pointer-events-none'}`}>
                <p className="text-sm font-semibold text-gray-900">{projectLabel(p, p.client)}</p>
                {p.info && (
                  <p className={`mt-1 inline-block rounded-md px-2 py-0.5 text-xs font-bold ${INFO_TONE[p.info.tone] || INFO_TONE.strong}`}>{p.info.text}</p>
                )}
                <p className="mt-0.5 text-xs text-gray-600">
                  {[p.pic ? `PIC ${p.pic}` : null, dates.length ? dates.join(' – ') : null].filter(Boolean).join(' · ')}
                </p>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
