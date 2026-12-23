'use client'
import { useEffect, useRef, useState } from 'react'
import { PROJECT_SCORE_CRITERIA, PROJECT_SCORE_EXTRA_BY_ROLE, KPI_SCORE_LABEL } from '@/lib/constants'
import { canScoreProjectMember, canScoreCriterion } from '@/lib/rbac'
import ScoreCriteriaEditor from '@/components/ScoreCriteriaEditor'
import { sortProjectTeam } from '@/lib/teamGroups'
import { projectLabel } from '@/lib/projectLabel'

// tabbed: satu anggota per tab (halaman Penilaian). ratedIds: anggota yang sudah dinilai user ini.
export default function ProjectBonusTab({ project, session, onSaved, tabbed = false, ratedIds }) {
  const [scores, setScores] = useState([])
  const [loading, setLoading] = useState(true)
  const [drafts, setDrafts] = useState({})
  const [saving, setSaving] = useState(null)
  const [criteria, setCriteria] = useState(PROJECT_SCORE_CRITERIA)
  const [editing, setEditing] = useState({})
  const [confirming, setConfirming] = useState(null)
  const [saved, setSaved] = useState({})
  const [noteOpen, setNoteOpen] = useState({})
  const [activeId, setActiveId] = useState(null)
  const [unsaved, setUnsaved] = useState({})
  const [justSaved, setJustSaved] = useState(null)
  const tabsRef = useRef(null)

  const members = [
    ...(project.pic ? [project.pic] : []),
    ...sortProjectTeam((project.members || []).map(m => m.user).filter(u => u && u.id !== project.pic?.id)),
  ].filter(u => canScoreProjectMember(session?.user, u, project))

  // 3 kriteria universal + indikator tambahan khusus role anggota tersebut
  const criteriaFor = (member) => [...criteria, ...(PROJECT_SCORE_EXTRA_BY_ROLE[member?.role] || [])]
    .filter(c => canScoreCriterion(session?.user, c.key))

  useEffect(() => {
    fetch(`/api/projects/${project.id}/scores`)
      .then(res => res.json())
      .then(data => {
        setScores(Array.isArray(data) ? data : [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  useEffect(() => {
    const d = {}
    const sv = {}
    members.forEach(m => {
      d[m.id] = {}
      let hasExisting = false
      criteriaFor(m).forEach(c => {
        const existing = scores.find(s => s.userId === m.id && s.criteria === c.key && s.evaluatorId === session?.user?.id)
        if (existing) hasExisting = true
        d[m.id][c.key] = { score: existing?.score || 0, comment: existing?.comment || '' }
      })
      sv[m.id] = hasExisting
    })
    setDrafts(d)
    setSaved(sv)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores, criteria])

  const notice = tabbed ? 'px-5 py-6 sm:px-7 text-sm text-gray-500' : 'text-sm text-gray-500'
  if (loading) return <p className={notice}>Memuat...</p>
  if (members.length === 0) return <p className={notice}>Tidak ada anggota tim yang bisa Anda nilai pada project ini.</p>

  const setDraft = (userId, key, patch) => {
    setDrafts(d => ({ ...d, [userId]: { ...d[userId], [key]: { ...d[userId]?.[key], ...patch } } }))
    setUnsaved(u => ({ ...u, [userId]: true }))
    setJustSaved(null)
  }

  // Minimal satu nilai terisi, dan setiap catatan harus punya nilai (catatan tanpa nilai tidak tersimpan)
  const canSave = (member) => {
    const items = criteriaFor(member).map(c => drafts[member.id]?.[c.key] || {})
    return items.some(i => i.score > 0) && items.every(i => i.score > 0 || !i.comment?.trim())
  }

  const handleSave = async (userId) => {
    setSaving(userId)
    const member = members.find(m => m.id === userId)
    const items = criteriaFor(member).map(c => ({
      criteria: c.key,
      score: drafts[userId]?.[c.key]?.score || 0,
      comment: drafts[userId]?.[c.key]?.comment || '',
    })).filter(i => i.score > 0)
    const res = await fetch(`/api/projects/${project.id}/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, items }),
    })
    setSaving(null)
    if (!res.ok) { window.alert('Penilaian gagal disimpan. Coba lagi.'); return false }
    if (items.some(i => i.score > 0 && i.criteria !== 'vendor_rating_project')) onSaved?.(userId)
    setEditing(e => ({ ...e, [userId]: false }))
    setConfirming(null)
    setSaved(s => ({ ...s, [userId]: true }))
    setUnsaved(u => ({ ...u, [userId]: false }))
    return true
  }

  const isLocked = (userId) => saved[userId] && !editing[userId]

  const renderCriteria = (m, locked) => criteriaFor(m).map(c => {
      const val = drafts[m.id]?.[c.key]?.score || 0
      const note = drafts[m.id]?.[c.key]?.comment || ''
      const noteKey = `${m.id}:${c.key}`
      const open = !!noteOpen[noteKey]
      return (
        <div key={c.key} className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-[200px] flex-1 flex-col gap-1">
              <p className="text-sm font-semibold text-ink-800">{c.label}</p>
              {(!locked || note) && (
                <button type="button" aria-expanded={open}
                  onClick={() => setNoteOpen(n => ({ ...n, [noteKey]: !open }))}
                  className="min-h-[24px] self-start text-[13px] font-semibold text-brand-500 underline underline-offset-4 hover:text-ink-800">
                  {open ? 'Tutup catatan' : note ? 'Lihat catatan' : 'Tambah catatan'}
                </button>
              )}
            </div>
            <div role="group" aria-label={`Nilai untuk ${c.label}`} className="grid min-w-0 max-w-full flex-[1_1_288px] sm:flex-[0_1_430px] grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map(n => {
                const on = val === n
                return (
                  <button key={n} type="button" disabled={locked} aria-pressed={on}
                    aria-label={`Nilai ${n}, ${KPI_SCORE_LABEL[n]}`}
                    onClick={() => setDraft(m.id, c.key, { score: n })}
                    className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] border px-0.5 py-2 transition-colors disabled:cursor-not-allowed ${on ? 'border-brand bg-brand text-white' : 'border-brand-200 bg-white text-ink-700 enabled:hover:bg-brand-100 disabled:opacity-50'}`}>
                    <span className="text-base font-extrabold leading-none">{n}</span>
                    <span className="text-xs font-medium leading-tight">{KPI_SCORE_LABEL[n]}</span>
                  </button>
                )
              })}
            </div>
          </div>
          {open && (
            <textarea className="input mt-2 w-full text-sm" rows={2} aria-label={`Catatan untuk ${c.label}`}
              placeholder="Tulis catatan..." readOnly={locked} value={note}
              onChange={e => setDraft(m.id, c.key, { comment: e.target.value })} />
          )}
          {!locked && note.trim() && val === 0 && (
            <p className="mt-1 text-xs text-amber-700">Pilih nilai 1–5 supaya catatan ini tersimpan.</p>
          )}
        </div>
      )
  })

  if (tabbed) {
    const m = members.find(x => x.id === activeId) || members.find(x => !ratedIds?.has(x.id)) || members[0]
    const locked = isLocked(m.id)
    const at = members.indexOf(m)
    const next = [...members.slice(at + 1), ...members.slice(0, at)].find(x => !ratedIds?.has(x.id))
    const filled = criteriaFor(m).filter(c => drafts[m.id]?.[c.key]?.score > 0).length
    const pick = id => { setActiveId(id); setConfirming(null); setJustSaved(null) }
    const saveAndNext = async () => {
      if (!await handleSave(m.id)) return
      setJustSaved(m.name)
      setActiveId(next ? next.id : m.id)
      if (next && tabsRef.current?.getBoundingClientRect().top < 0) tabsRef.current.scrollIntoView({ block: 'start' })
    }
    const primary = 'min-h-[44px] rounded-[10px] bg-brand px-6 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50'
    const secondary = 'min-h-[44px] rounded-[10px] border border-brand-200 bg-white px-5 text-sm font-semibold text-ink-700 hover:bg-brand-100'
    return (
      <>
        <div ref={tabsRef} role="group" aria-label="Anggota yang dinilai" className="mx-5 mt-5 flex scroll-mt-20 flex-wrap gap-x-7 gap-y-1 border-b border-brand-100 sm:mx-7">
          {members.map(x => {
            const active = x.id === m.id
            return (
              <button key={x.id} type="button" aria-pressed={active} onClick={() => pick(x.id)}
                className={`-mb-px flex min-h-[52px] flex-col items-start border-b-[3px] pb-2 pt-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${active ? 'border-brand text-ink-800' : 'border-transparent text-gray-500 hover:text-ink-800'}`}>
                <span className="flex items-center gap-1.5 text-[15px] font-bold">
                  {x.name}
                  {ratedIds?.has(x.id) && !unsaved[x.id] && (
                    <svg width="16" height="16" viewBox="0 0 16 16" role="img" aria-label="sudah dinilai" className="text-brand"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                </span>
                {unsaved[x.id]
                  ? <span className="text-xs font-semibold text-amber-700">Belum disimpan</span>
                  : <span className="text-xs text-gray-500">{x.jobTitle || x.role}</span>}
              </button>
            )
          })}
        </div>
        <div className="px-5 sm:px-7">
          <ScoreCriteriaEditor division={project.division} session={session} onChange={setCriteria} />
          <div className="divide-y divide-gray-100">{renderCriteria(m, locked)}</div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 bg-brand-50 px-5 py-4 sm:px-7">
          <p role="status" className="text-[13px] text-gray-500">
            {justSaved && <span className="mr-1 font-semibold text-emerald-700">Penilaian {justSaved} tersimpan.</span>}
            {locked
              ? `Penilaian ${m.name} terkunci. Klik "Edit" untuk mengubah.`
              : <><b className="text-ink-800">{filled} dari {criteriaFor(m).length}</b> kriteria terisi untuk {m.name}.</>}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {locked ? (
              <>
                <button type="button" onClick={() => { setEditing(e => ({ ...e, [m.id]: true })); setJustSaved(null) }} className={secondary}>Edit</button>
                {next && <button type="button" onClick={() => pick(next.id)} className={primary}>Lanjut ke {next.name}</button>}
              </>
            ) : !editing[m.id] ? (
              <button type="button" onClick={saveAndNext} disabled={saving === m.id || !canSave(m)} className={primary}>
                {saving === m.id ? 'Menyimpan...' : next ? `Simpan & lanjut ke ${next.name}` : 'Simpan penilaian'}
              </button>
            ) : confirming === m.id ? (
              <>
                <span className="text-xs text-gray-500">Simpan perubahan penilaian?</span>
                <button type="button" onClick={() => setConfirming(null)} className={secondary}>Batal</button>
                <button type="button" onClick={() => handleSave(m.id)} disabled={saving === m.id || !canSave(m)} className={primary}>
                  {saving === m.id ? 'Menyimpan...' : 'Ya, Simpan'}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(m.id)} className={primary}>Konfirmasi & Simpan</button>
            )}
          </div>
        </div>
      </>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">Berikan penilaian per anggota tim untuk project ini sebagai evaluasi tim.</p>
      <ScoreCriteriaEditor division={project.division} session={session} onChange={setCriteria} />
      {members.map(m => {
        const locked = isLocked(m.id)
        return (
          <div key={m.id} className="card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-ink-800">{m.name}</p>
                <p className="text-xs text-gray-400">{m.jobTitle || m.role}</p>
              </div>
              {locked ? (
                <button
                  onClick={() => setEditing(e => ({ ...e, [m.id]: true }))}
                  className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                >
                  Edit
                </button>
              ) : !editing[m.id] ? (
                <button
                  onClick={() => handleSave(m.id)}
                  disabled={saving === m.id || !canSave(m)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {saving === m.id ? 'Menyimpan...' : 'Simpan'}
                </button>
              ) : null}
            </div>
            <div className="divide-y divide-gray-100 border-t border-gray-100">
              {renderCriteria(m, locked)}
            </div>
            {locked && (
              <p className="text-xs text-green-600 flex items-center gap-1">✓ Penilaian untuk project {projectLabel(project)} tersimpan dan terkunci. Klik "Edit" untuk mengubah.</p>
            )}
            {editing[m.id] && !locked && (
              <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                {confirming === m.id ? (
                  <>
                    <span className="text-xs text-gray-500">Simpan perubahan penilaian?</span>
                    <button
                      onClick={() => handleSave(m.id)}
                      disabled={saving === m.id || !canSave(m)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      {saving === m.id ? 'Menyimpan...' : 'Ya, Simpan'}
                    </button>
                    <button
                      onClick={() => setConfirming(null)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                    >
                      Batal
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setConfirming(m.id)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    Konfirmasi & Simpan
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
