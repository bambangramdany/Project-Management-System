'use client'
import { useState } from 'react'
import { ChevronDownIcon, XMarkIcon } from '@heroicons/react/24/outline'
import DialogKeyboard from '@/components/DialogKeyboard'
import { projectLabel } from '@/lib/projectLabel'

const URGENCY = {
  LOW:      { label: 'Rendah',  color: 'bg-green-100 text-green-700 border-green-200' },
  MEDIUM:   { label: 'Sedang',  color: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  HIGH:     { label: 'Tinggi',  color: 'bg-orange-100 text-orange-700 border-orange-200' },
  CRITICAL: { label: 'Kritis', color: 'bg-red-100 text-red-700 border-red-200' },
}

// Menit berjalan sesi: dari jamnya sampai jam sesi berikutnya (sesi terakhir dianggap 90 menit).
function sessionState(rundown, i) {
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const start = toMin(rundown[i].time)
  const end = rundown[i + 1] ? toMin(rundown[i + 1].time) : start + 90
  return nowMin >= end ? 'past' : nowMin >= start ? 'now' : 'next'
}

function rundownSummary(rundown) {
  if (!rundown.length) return 'Belum ada sesi'
  const now = rundown.find((_, i) => sessionState(rundown, i) === 'now')
  if (now) return `Sekarang: ${now.title}`
  const next = rundown.find((_, i) => sessionState(rundown, i) === 'next')
  if (next) return `Berikutnya ${next.time}: ${next.title}`
  return `${rundown.length} sesi, semua sudah lewat`
}

// Satu kotak per crew; di atas 24 orang kotaknya terlalu sempit, jadi pakai satu bar.
function CrewMeter({ done, total }) {
  if (total > 24) {
    return (
      <div className="h-2.5 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
        <div className="h-full rounded-full bg-white" style={{ width: `${(done / total) * 100}%` }} />
      </div>
    )
  }
  return (
    <div className="flex gap-1" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-2.5 flex-1 rounded-[3px] border ${i < done ? 'border-white bg-white' : 'border-brand-300'}`} />
      ))}
    </div>
  )
}

const OUTLINE_BTN = 'min-h-[44px] shrink-0 rounded-lg border border-brand-400 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

function ReportIssueModal({ project, onClose, onSubmit }) {
  const [title, setTitle] = useState('')
  const [urgency, setUrgency] = useState('MEDIUM')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!title.trim()) return
    setLoading(true)
    await onSubmit({ projectId: project.id, title, urgency, note })
    setDone(true); setLoading(false)
    setTimeout(onClose, 1500)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="bg-white rounded-2xl w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
        <DialogKeyboard onClose={onClose} />
        <div className="bg-orange-700 rounded-t-2xl px-5 py-4">
          <p className="font-bold text-white">Laporan Masalah</p>
          <p className="text-xs text-red-100">{projectLabel(project, project.clientName)}</p>
        </div>
        {done ? (
          <div className="p-8 text-center">
            <p className="font-bold text-green-700">Laporan terkirim ke PIC & Direktur</p>
          </div>
        ) : (
          <form onSubmit={submit} className="p-5 space-y-4">
            <div>
              <label className="label">Deskripsi masalah</label>
              <input aria-label="Deskripsi masalah" className="input w-full mt-1" placeholder="Contoh: Sound system tidak menyala di hall utama" value={title} onChange={e => setTitle(e.target.value)} autoFocus />
            </div>
            <div>
              <label className="label">Tingkat urgensi</label>
              <div className="flex gap-2 mt-1 flex-wrap">
                {Object.entries(URGENCY).map(([k, v]) => (
                  <button key={k} type="button" onClick={() => setUrgency(k)}
                    className={`text-xs px-3 py-1.5 rounded-xl font-semibold border transition-all ${
                      urgency === k ? v.color + ' border-2' : 'bg-gray-50 text-gray-500 border-gray-200'
                    }`}>
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Catatan tambahan (opsional)</label>
              <textarea aria-label="Catatan tambahan (opsional)" className="input w-full mt-1 resize-none" rows={2} placeholder="Detail lokasi, barang, atau orang yang terlibat..." value={note} onChange={e => setNote(e.target.value)} />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2.5">Batal</button>
              <button type="submit" disabled={loading || !title.trim()} className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 disabled:opacity-50 transition-colors">
                {loading ? 'Mengirim...' : 'Laporkan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default function EventDayBanner({ events, onIssueSubmit, canManageRundown }) {
  const [openPanel, setOpenPanel] = useState(null) // `${eventId}:crew` | `${eventId}:rundown`
  const [reportModal, setReportModal] = useState(null) // project object
  const [addRundownFor, setAddRundownFor] = useState(null)
  const [newItem, setNewItem] = useState({ time: '', title: '', note: '' })
  const [rundownList, setRundownList] = useState(() =>
    Object.fromEntries(events.map(e => [e.id, e.rundown]))
  )
  const [issueList, setIssueList] = useState(() =>
    Object.fromEntries(events.map(e => [e.id, e.issues]))
  )

  async function submitIssue(payload) {
    const res = await fetch('/api/event-issues', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) {
      const issue = await res.json()
      setIssueList(prev => ({ ...prev, [payload.projectId]: [issue, ...(prev[payload.projectId] || [])] }))
      if (onIssueSubmit) onIssueSubmit(issue)
    }
  }

  async function addRundownItem(projectId) {
    if (!newItem.time || !newItem.title) return
    const res = await fetch(`/api/projects/${projectId}/rundown`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newItem),
    })
    if (res.ok) {
      const item = await res.json()
      setRundownList(prev => ({ ...prev, [projectId]: [...(prev[projectId] || []), item].sort((a, b) => a.time.localeCompare(b.time)) }))
      setNewItem({ time: '', title: '', note: '' })
      setAddRundownFor(null)
      setOpenPanel(`${projectId}:rundown`)
    }
  }

  async function deleteRundownItem(projectId, rid) {
    await fetch(`/api/projects/${projectId}/rundown?rid=${rid}`, { method: 'DELETE' })
    setRundownList(prev => ({ ...prev, [projectId]: prev[projectId].filter(i => i.id !== rid) }))
  }

  async function resolveIssue(issue) {
    await fetch('/api/event-issues', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: issue.id, resolved: true }),
    })
    setIssueList(prev => ({
      ...prev, [issue.projectId]: prev[issue.projectId].filter(i => i.id !== issue.id)
    }))
  }

  if (!events || events.length === 0) return null

  return (
    <>
      {events.map(event => {
        const rundown = rundownList[event.id] || []
        const issues  = issueList[event.id]  || []
        const crew    = event.crew || []
        const checkedInCount = crew.filter(c => c.checkedIn).length

        const crewOpen = openPanel === `${event.id}:crew`
        const rundownOpen = openPanel === `${event.id}:rundown`
        const toggle = name => setOpenPanel(p => p === `${event.id}:${name}` ? null : `${event.id}:${name}`)
        const missing = crew.length - checkedInCount

        return (
          <section key={event.id} aria-label={`Hari event: ${projectLabel(event, event.clientName)}`}
            className="rounded-2xl bg-ink p-5 text-white sm:p-7">
            <span className="inline-block rounded-md bg-red-700 px-2.5 py-0.5 text-[13px] font-bold leading-5">Hari event</span>
            <h2 className="mt-2.5 text-2xl font-bold leading-tight tracking-tight sm:text-[28px]">{projectLabel(event, event.clientName)}</h2>

            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between gap-3 text-[15px]">
                <p>{crew.length === 0 ? 'Belum ada crew di project ini' : <><strong>{checkedInCount} dari {crew.length}</strong> crew sudah check-in</>}</p>
                {crew.length > 0 && (
                  <button type="button" aria-expanded={crewOpen} onClick={() => toggle('crew')}
                    className="-mr-2 flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand-200 hover:text-white">
                    {missing > 0 ? `${missing} belum` : 'Lihat crew'}
                    <ChevronDownIcon className={`h-4 w-4 transition-transform duration-150 ${crewOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                )}
              </div>
              {crew.length > 0 && <CrewMeter done={checkedInCount} total={crew.length} />}
              {crewOpen && (
                <ul className="grid gap-x-8 pt-2 sm:grid-cols-2">
                  {[...crew].sort((a, b) => a.checkedIn - b.checkedIn).map(c => (
                    <li key={c.id} className="flex items-baseline justify-between gap-3 border-b border-brand-700 py-2 text-sm">
                      <span className="min-w-0 truncate font-semibold">
                        {c.name}{(c.isMe || c.isPic) && <span className="font-normal text-brand-200"> ({[c.isPic && 'PIC', c.isMe && 'kamu'].filter(Boolean).join(', ')})</span>}
                      </span>
                      <span className={`shrink-0 text-[13px] ${c.checkedIn ? 'text-brand-200' : 'font-semibold text-amber-200'}`}>
                        {c.checkedIn
                          ? c.checkedInAt ? new Date(c.checkedInAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB' : 'Hadir'
                          : 'Belum check-in'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-6 grid gap-5 border-t border-brand-600 pt-5 sm:grid-cols-2 sm:gap-9">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold">Rundown</h3>
                    <p className="text-[13px] leading-5 text-brand-200">{rundownSummary(rundown)}</p>
                  </div>
                  {rundown.length > 0 ? (
                    <button type="button" aria-expanded={rundownOpen} onClick={() => toggle('rundown')} className={OUTLINE_BTN}>
                      {rundownOpen ? 'Tutup' : `Lihat ${rundown.length} sesi`}
                    </button>
                  ) : canManageRundown && addRundownFor !== event.id && (
                    <button type="button" onClick={() => setAddRundownFor(event.id)} className={OUTLINE_BTN}>Tambah sesi</button>
                  )}
                </div>
                {rundownOpen && rundown.length > 0 && (
                  <ol className="mt-3">
                    {rundown.map((item, i) => {
                      const state = sessionState(rundown, i)
                      return (
                        <li key={item.id} aria-current={state === 'now' ? 'time' : undefined}
                          className={`flex items-start gap-3 rounded-lg px-2 py-2 text-sm ${state === 'now' ? 'bg-white/15' : ''} ${state === 'past' ? 'text-brand-300' : ''}`}>
                          <span className="w-11 shrink-0 font-bold tabular-nums">{item.time}</span>
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold">{item.title}</span>
                            {state === 'now' && <span className="text-brand-200"> (sekarang)</span>}
                            {item.note && <span className="block text-[13px] text-brand-200">{item.note}</span>}
                          </span>
                          {canManageRundown && (
                            <button type="button" aria-label={`Hapus sesi ${item.title}`} onClick={() => deleteRundownItem(event.id, item.id)}
                              className="-my-1.5 -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-brand-200 hover:bg-white/10 hover:text-white">
                              <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}
                {rundownOpen && rundown.length > 0 && canManageRundown && addRundownFor !== event.id && (
                  <button type="button" onClick={() => setAddRundownFor(event.id)} className={`${OUTLINE_BTN} mt-2`}>Tambah sesi</button>
                )}
                {canManageRundown && addRundownFor === event.id && (
                  <form className="mt-3 space-y-2 text-ink" onSubmit={e => { e.preventDefault(); addRundownItem(event.id) }}>
                    <div className="flex gap-2">
                      <div className="w-28 shrink-0"><input type="time" required autoFocus aria-label="Jam sesi" className="input min-h-[44px]" value={newItem.time} onChange={e => setNewItem(p => ({ ...p, time: e.target.value }))} /></div>
                      <input required aria-label="Nama sesi" className="input min-h-[44px] min-w-0" placeholder="Nama sesi" value={newItem.title} onChange={e => setNewItem(p => ({ ...p, title: e.target.value }))} />
                    </div>
                    <input aria-label="Catatan sesi (opsional)" className="input min-h-[44px]" placeholder="Catatan (opsional)" value={newItem.note} onChange={e => setNewItem(p => ({ ...p, note: e.target.value }))} />
                    <div className="flex gap-2">
                      <button type="submit" className="min-h-[44px] rounded-lg bg-white px-4 text-sm font-semibold text-ink hover:bg-brand-100">Simpan</button>
                      <button type="button" onClick={() => setAddRundownFor(null)} className="min-h-[44px] rounded-lg px-4 text-sm font-semibold text-brand-200 hover:text-white">Batal</button>
                    </div>
                  </form>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold">Masalah</h3>
                    <p className={`text-[13px] leading-5 ${issues.length ? 'font-semibold text-amber-200' : 'text-brand-200'}`}>
                      {issues.length ? `${issues.length} laporan aktif` : 'Tidak ada laporan aktif'}
                    </p>
                  </div>
                  <button type="button" onClick={() => setReportModal(event)} aria-label="Laporkan masalah" className={OUTLINE_BTN}>Laporkan</button>
                </div>
                {issues.length > 0 && (
                  <ul className="mt-3">
                    {issues.map(issue => (
                      <li key={issue.id} className="flex items-start justify-between gap-3 border-t border-brand-700 py-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="font-semibold leading-snug">{issue.title}</p>
                          {issue.note && <p className="mt-0.5 text-[13px] text-brand-200">{issue.note}</p>}
                          <p className="mt-0.5 text-[13px] text-brand-200">
                            Urgensi {(URGENCY[issue.urgency] || URGENCY.MEDIUM).label.toLowerCase()}, dilaporkan {issue.reportedBy?.name}
                          </p>
                        </div>
                        <button type="button" onClick={() => resolveIssue({ ...issue, projectId: event.id })} className={OUTLINE_BTN}>Selesai</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        )
      })}

      {reportModal && (
        <ReportIssueModal
          project={reportModal}
          onClose={() => setReportModal(null)}
          onSubmit={submitIssue}
        />
      )}
    </>
  )
}
