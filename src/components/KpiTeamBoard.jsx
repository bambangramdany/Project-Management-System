'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KPI_SCORE_LABEL, KPI_GROUPS, MASUKAN_PREFIX, getKpiByRole } from '@/lib/constants'
import { canScoreKpi } from '@/lib/rbac'
import KpiCriteriaEditor from '@/components/KpiCriteriaEditor'
import { projectLabel } from '@/lib/projectLabel'

const GROUP_ORDER = ['individu', 'tim', 'leadership', 'role', 'auto']
const SCORES = [1, 2, 3, 4, 5]

const criteriaKey = (u) => `${u.role}|${u.divisi || ''}`
const roleLabelOf = (u) => u.jobTitle || u.role
const initialOf = (u) => (u.name || '?').trim().charAt(0).toUpperCase()

function periodLabel(period) {
  const [y, m] = period.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
}

// Batas = hari terakhir bulan periode, pukul 23.59 WIB (16.59 UTC).
function deadlineOf(period) {
  const [y, m] = period.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0, 16, 59, 59))
}

function deadlineLabel(period) {
  const [y, m] = period.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return `${last} ${new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short' })}, 23.59`
}

function groupItems(items) {
  const grouped = {}
  items.forEach(it => {
    const g = it.auto ? 'auto' : (it.group || 'role')
    if (!grouped[g]) grouped[g] = []
    grouped[g].push(it)
  })
  return grouped
}

export default function KpiTeamBoard({ team, session, period, onPeriodChange, projects }) {
  const myId = session?.user?.id
  const [existing, setExisting] = useState([])
  const [loadState, setLoadState] = useState('loading') // loading | ready | error
  const [criteriaMap, setCriteriaMap] = useState({})
  const [selectedId, setSelectedId] = useState(null)
  const [activeGroup, setActiveGroup] = useState('individu')
  const [scores, setScores] = useState({})     // userId -> { kpiKey: score }
  const [comments, setComments] = useState({}) // userId -> { kpiKey: text }
  const [masukan, setMasukan] = useState({})   // userId -> { group: text }
  const [noteOpen, setNoteOpen] = useState({}) // `${userId}|${kpiKey}` -> bool
  const [dirty, setDirty] = useState({})       // userId -> true
  const [saving, setSaving] = useState(false)
  const [savedId, setSavedId] = useState(null)
  const [saveError, setSaveError] = useState(false)
  const [checkIns, setCheckIns] = useState({}) // `${userId}|${period}` -> data
  const detailRef = useRef(null)

  const itemsFor = useCallback(
    (u) => criteriaMap[criteriaKey(u)] || getKpiByRole(u.role),
    [criteriaMap]
  )

  // Semua nilai periode ini sekaligus. Nilai milik penilai ini disalin jadi draf lokal.
  const loadAssessments = useCallback((reseed) => {
    if (reseed) setLoadState('loading')
    return fetch(`/api/kpi?period=${period}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => {
        const list = Array.isArray(data) ? data : []
        setExisting(list)
        if (reseed) {
          const sc = {}, cm = {}, mk = {}
          list.filter(a => a.evaluatorId === myId).forEach(a => {
            if (a.kpiKey.startsWith(MASUKAN_PREFIX)) {
              ;(mk[a.userId] ||= {})[a.kpiKey.slice(MASUKAN_PREFIX.length)] = a.comment || ''
            } else {
              ;(sc[a.userId] ||= {})[a.kpiKey] = a.score
              ;(cm[a.userId] ||= {})[a.kpiKey] = a.comment || ''
            }
          })
          setScores(sc); setComments(cm); setMasukan(mk); setDirty({}); setSavedId(null)
          setLoadState('ready')
        }
      })
      .catch(() => { if (reseed) setLoadState('error') })
  }, [period, myId])

  useEffect(() => { if (myId) loadAssessments(true) }, [loadAssessments, myId])

  // Kriteria per (role, divisi): satu permintaan untuk setiap pasangan unik.
  useEffect(() => {
    const seen = new Set()
    team.forEach(u => {
      const key = criteriaKey(u)
      if (seen.has(key)) return
      seen.add(key)
      fetch(`/api/kpi/criteria?role=${u.role}&division=${u.divisi || ''}`)
        .then(r => (r.ok ? r.json() : null))
        .then(list => { if (Array.isArray(list)) setCriteriaMap(m => ({ ...m, [key]: list })) })
        .catch(() => {})
    })
  }, [team])

  useEffect(() => {
    if (!team.length) return
    if (!team.some(u => u.id === selectedId)) {
      const first = team.find(u => canScoreKpi(session?.user, u)) || team[0]
      setSelectedId(first.id)
    }
  }, [team, selectedId, session])

  const selected = team.find(u => u.id === selectedId) || null

  // Disiplin harian (otomatis) hanya dimuat untuk orang yang sedang dibuka.
  useEffect(() => {
    if (!selected) return
    const key = `${selected.id}|${period}`
    if (checkIns[key] !== undefined) return
    fetch(`/api/daily-checkin/scores?userId=${selected.id}&period=${period}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => setCheckIns(c => ({ ...c, [key]: d })))
      .catch(() => setCheckIns(c => ({ ...c, [key]: null })))
  }, [selected, period, checkIns])

  // ---- Turunan per anggota ----
  const stats = useMemo(() => {
    const out = {}
    team.forEach(u => {
      const scored = itemsFor(u).filter(it => !it.auto)
      const mine = existing.filter(a => a.userId === u.id && a.evaluatorId === myId && !a.kpiKey.startsWith(MASUKAN_PREFIX) && scored.some(it => it.key === a.kpiKey))
      const savedAvg = mine.length ? mine.reduce((s, a) => s + a.score, 0) / mine.length : null
      const local = scores[u.id] || {}
      const localVals = scored.map(it => local[it.key]).filter(Boolean)
      out[u.id] = {
        canScore: canScoreKpi(session?.user, u),
        total: scored.length,
        savedCount: mine.length,
        savedAvg,
        localCount: localVals.length,
        localAvg: localVals.length ? localVals.reduce((s, n) => s + n, 0) / localVals.length : null,
      }
    })
    return out
  }, [team, itemsFor, existing, scores, myId, session])

  const scorable = team.filter(u => stats[u.id]?.canScore)
  const doneCount = scorable.filter(u => !dirty[u.id] && stats[u.id].total > 0 && stats[u.id].savedCount >= stats[u.id].total).length
  const draftCount = scorable.filter(u => dirty[u.id] || (stats[u.id].savedCount > 0 && stats[u.id].savedCount < stats[u.id].total)).length
  const emptyCount = scorable.length - doneCount - draftCount

  const barSegments = scorable
    .map(u => {
      const s = stats[u.id]
      if (!dirty[u.id] && s.total > 0 && s.savedCount >= s.total) return 0
      if (dirty[u.id] || s.savedCount > 0) return 1
      return 2
    })
    .sort((a, b) => a - b)

  const now = new Date()
  const deadline = deadlineOf(period)
  const isPastDeadline = now > deadline
  const daysLeft = Math.max(0, Math.ceil((deadline - now) / 86400000))

  const groups = useMemo(() => {
    const order = []
    const map = {}
    team.forEach(u => {
      const label = roleLabelOf(u)
      if (!map[label]) { map[label] = []; order.push(label) }
      map[label].push(u)
    })
    return order.map(label => ({ label, people: map[label] }))
  }, [team])

  // ---- Aksi ----
  function pick(id) {
    setSelectedId(id)
    setSavedId(null)
    setSaveError(false)
    setActiveGroup('individu')
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }))
    }
  }

  function touch(userId) {
    setDirty(d => ({ ...d, [userId]: true }))
    setSavedId(null)
  }

  function setScore(userId, key, n) {
    setScores(s => ({ ...s, [userId]: { ...(s[userId] || {}), [key]: n } }))
    touch(userId)
  }

  function setComment(userId, key, text) {
    setComments(c => ({ ...c, [userId]: { ...(c[userId] || {}), [key]: text } }))
    touch(userId)
  }

  function setMasukanText(userId, group, text) {
    setMasukan(m => ({ ...m, [userId]: { ...(m[userId] || {}), [group]: text } }))
    touch(userId)
  }

  async function save(u) {
    setSaving(true); setSaveError(false); setSavedId(null)
    const sc = scores[u.id] || {}
    const cm = comments[u.id] || {}
    const scoreItems = itemsFor(u)
      .filter(it => !it.auto && sc[it.key])
      .map(it => ({ kpiKey: it.key, score: sc[it.key], comment: cm[it.key] || '' }))
    const masukanItems = Object.entries(masukan[u.id] || {})
      .filter(([, text]) => text.trim())
      .map(([group, text]) => ({ kpiKey: `${MASUKAN_PREFIX}${group}`, score: 3, comment: text }))
    try {
      const res = await fetch('/api/kpi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: u.id, period, items: [...scoreItems, ...masukanItems] }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setDirty(d => { const n = { ...d }; delete n[u.id]; return n })
      setSavedId(u.id)
      await loadAssessments(false)
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }

  // ---- Render ----
  const projectsOf = (u) => {
    const [y, m] = period.split('-').map(Number)
    const start = new Date(y, m - 1, 1)
    const end = new Date(y, m, 0, 23, 59, 59)
    return (projects || []).filter(p => {
      const involved = p.picId === u.id || p.members?.some(mm => mm.user?.id === u.id || mm.userId === u.id)
      if (!involved || !p.startDate) return false
      const s = new Date(p.startDate)
      const e = p.endDate ? new Date(p.endDate) : s
      return s <= end && e >= start
    })
  }

  return (
    <div className="space-y-6">
      {/* Ringkasan periode: titik fokus halaman */}
      <section className="rounded-2xl bg-ink-800 text-white px-6 py-6 sm:px-8 flex flex-wrap items-center gap-x-14 gap-y-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="kpi-periode" className="text-[13px] font-medium text-brand-200">Periode penilaian</label>
          <input
            id="kpi-periode"
            type="month"
            value={period}
            onChange={e => e.target.value && onPeriodChange(e.target.value)}
            className="min-h-[44px] rounded-[10px] border border-white/25 bg-white/10 px-3.5 text-base font-semibold text-white [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          />
        </div>

        <div className="flex-1 basis-80 min-w-0 flex flex-col gap-3">
          {loadState === 'loading' && <p className="text-sm text-brand-200">Memuat penilaian periode ini...</p>}
          {loadState === 'error' && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-amber-300">Penilaian periode ini belum bisa dimuat.</p>
              <button onClick={() => loadAssessments(true)} className="min-h-[44px] rounded-[10px] border border-white/30 px-4 text-sm font-semibold hover:bg-white/10 active:scale-[0.97] transition-transform duration-150 motion-reduce:transition-none">
                Coba lagi
              </button>
            </div>
          )}
          {loadState === 'ready' && (
            <>
              <div className="flex items-baseline gap-2.5">
                <span className="text-5xl leading-none font-extrabold tracking-tight">
                  {doneCount}<span className="text-2xl font-semibold text-brand-300">/{scorable.length}</span>
                </span>
                <span className="text-[15px] text-brand-200">anggota sudah dinilai</span>
              </div>
              <div className="flex gap-1.5" aria-hidden="true">
                {barSegments.map((s, i) => (
                  <div key={i} className={`h-2 flex-1 rounded ${s === 0 ? 'bg-brand-300' : s === 1 ? 'bg-amber-400' : 'bg-white/15'}`} />
                ))}
              </div>
              <p className="text-[13px] text-brand-200">{draftCount} masih draft · {emptyCount} belum dimulai</p>
            </>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-brand-200">Batas pengisian</span>
          <span className="text-xl font-bold">{deadlineLabel(period)}</span>
          {isPastDeadline
            ? <span className="text-[13px] font-semibold text-amber-300">Sudah lewat batas</span>
            : <span className="text-[13px] font-semibold text-amber-300">{daysLeft} hari lagi</span>}
        </div>
      </section>

      <div className="flex flex-wrap items-start gap-6">
        {/* Daftar anggota */}
        <nav aria-label="Anggota tim" className="flex-1 basis-[340px] lg:max-w-[420px] flex flex-col gap-5">
          {groups.map(g => (
            <div key={g.label} className="flex flex-col gap-1">
              <h2 className="ml-3 mb-0.5 text-[13px] font-semibold text-gray-500">{g.label}</h2>
              {g.people.map(u => {
                const s = stats[u.id] || {}
                const sel = u.id === selectedId
                const done = !dirty[u.id] && s.total > 0 && s.savedCount >= s.total
                const draft = !dirty[u.id] && s.savedCount > 0 && s.savedCount < s.total
                return (
                  <button
                    key={u.id}
                    onClick={() => pick(u.id)}
                    aria-current={sel ? 'true' : undefined}
                    className={`flex w-full min-h-[64px] items-center gap-3 rounded-xl px-3 py-2.5 text-left text-ink-800 transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${sel ? 'bg-white ring-[1.5px] ring-brand shadow-sm' : 'hover:bg-brand-50'}`}
                  >
                    <span aria-hidden="true" className={`flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-brand text-white' : 'bg-brand-100 text-brand'}`}>
                      {initialOf(u)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold">{u.name}</span>
                      <span className="block truncate text-xs text-gray-500">{roleLabelOf(u)}</span>
                    </span>
                    {!s.canScore ? (
                      <span className="rounded-md border border-brand-200 px-2 py-0.5 text-xs font-semibold text-gray-500">Hanya lihat</span>
                    ) : dirty[u.id] ? (
                      <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">Belum disimpan</span>
                    ) : done ? (
                      <span className="flex items-center gap-1.5 text-base font-extrabold text-brand">
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        {s.savedAvg.toFixed(1)}
                      </span>
                    ) : draft ? (
                      <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">Draft {s.savedCount}/{s.total}</span>
                    ) : (
                      <span className="rounded-md border border-brand-200 px-2 py-0.5 text-xs font-semibold text-gray-500">Belum dinilai</span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        {/* Form penilaian */}
        {selected && (
          <Detail
            key={selected.id}
            detailRef={detailRef}
            user={selected}
            session={session}
            period={period}
            items={itemsFor(selected)}
            stat={stats[selected.id]}
            scores={scores[selected.id] || {}}
            comments={comments[selected.id] || {}}
            masukan={masukan[selected.id] || {}}
            existing={existing}
            checkIn={checkIns[`${selected.id}|${period}`]}
            projects={projectsOf(selected)}
            isPastDeadline={isPastDeadline}
            activeGroup={activeGroup}
            setActiveGroup={setActiveGroup}
            noteOpen={noteOpen}
            setNoteOpen={setNoteOpen}
            onScore={(k, n) => setScore(selected.id, k, n)}
            onComment={(k, t) => setComment(selected.id, k, t)}
            onMasukan={(g, t) => setMasukanText(selected.id, g, t)}
            onCriteria={list => setCriteriaMap(m => ({ ...m, [criteriaKey(selected)]: list }))}
            onSave={() => save(selected)}
            saving={saving}
            saved={savedId === selected.id}
            saveError={saveError}
            isDirty={!!dirty[selected.id]}
          />
        )}
      </div>
    </div>
  )
}

function Detail({
  detailRef, user, session, period, items, stat, scores, comments, masukan, existing, checkIn, projects,
  isPastDeadline, activeGroup, setActiveGroup, noteOpen, setNoteOpen,
  onScore, onComment, onMasukan, onCriteria, onSave, saving, saved, saveError, isDirty,
}) {
  const canScore = stat?.canScore
  const grouped = groupItems(items)
  const tabs = GROUP_ORDER.filter(g => grouped[g])
  const group = tabs.includes(activeGroup) ? activeGroup : tabs[0]
  const meta = KPI_GROUPS[group]
  const shown = grouped[group] || []

  const avgByKey = (key) => {
    const vals = existing.filter(a => a.userId === user.id && a.kpiKey === key)
    return vals.length ? vals.reduce((s, a) => s + a.score, 0) / vals.length : null
  }
  const tabCount = (g) => {
    const scored = (grouped[g] || []).filter(it => !it.auto)
    if (!scored.length) return null
    return `${scored.filter(it => scores[it.key]).length}/${scored.length}`
  }

  const masukanFromOthers = existing.filter(
    a => a.userId === user.id && a.kpiKey === `${MASUKAN_PREFIX}${group}` && a.evaluatorId !== user.id && a.comment
  )

  return (
    <section ref={detailRef} aria-label={`Penilaian ${user.name}`} className="flex-[999_1_520px] min-w-0 scroll-mt-4 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200">
      <div className="flex flex-wrap items-center gap-4 px-5 pt-6 sm:px-7">
        <span aria-hidden="true" className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-full bg-brand text-lg font-bold text-white">{initialOf(user)}</span>
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-[22px] font-extrabold tracking-tight text-ink-800">{user.name}</h2>
          <p className="text-[13px] text-gray-500">{roleLabelOf(user)} · {period}</p>
        </div>
        {canScore && (
          <div className="flex flex-col items-end">
            <span className="text-4xl leading-none font-extrabold tracking-tight text-brand">{stat.localAvg == null ? 'n/a' : stat.localAvg.toFixed(1)}</span>
            <span className="text-xs text-gray-500">rata-rata sementara</span>
          </div>
        )}
      </div>

      {canScore && isPastDeadline && (
        <p className="mx-5 mt-4 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700 sm:mx-7">
          Sudah lewat batas akhir bulan ini pukul 23.59. Penilaian ini tercatat terlambat.
        </p>
      )}

      <div role="group" aria-label="Dimensi penilaian" className="mx-5 mt-5 flex flex-wrap gap-x-6 gap-y-1 border-b border-brand-100 sm:mx-7">
        {tabs.map(g => {
          const active = g === group
          const count = tabCount(g)
          return (
            <button
              key={g}
              onClick={() => setActiveGroup(g)}
              aria-pressed={active}
              className={`-mb-px min-h-[44px] border-b-[3px] py-3 text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${active ? 'border-brand text-ink-800' : 'border-transparent text-gray-500 hover:text-ink-800'}`}
            >
              {KPI_GROUPS[g]?.label || g}
              {count && <span className="ml-1.5 text-xs font-semibold text-brand">{count}</span>}
            </button>
          )
        })}
      </div>

      <div className="px-5 sm:px-7">
        <KpiCriteriaEditor role={user.role} division={user.divisi} session={session} onChange={onCriteria} />

        <div className="flex flex-col">
          {shown.map(it => {
            if (it.auto) return <AutoRow key={it.key} item={it} checkIn={checkIn} />
            const val = scores[it.key]
            const nk = `${user.id}|${it.key}`
            const open = !!noteOpen[nk]
            const hasNote = !!(comments[it.key] || '').trim()
            const avg = avgByKey(it.key)
            return (
              <div key={it.key} className="flex flex-col gap-3 border-b border-brand-50 py-[18px] last:border-b-0">
                <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
                  <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5">
                    <span className="text-[15px] font-semibold leading-snug text-ink-800">{it.label}</span>
                    {canScore && (
                      <button
                        onClick={() => setNoteOpen(o => ({ ...o, [nk]: !open }))}
                        aria-expanded={open}
                        className="min-h-[24px] self-start text-[13px] font-semibold text-brand-500 underline underline-offset-4 hover:text-ink-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        {open ? 'Tutup catatan' : hasNote ? 'Lihat catatan' : 'Tambah catatan'}
                      </button>
                    )}
                    {!canScore && avg != null && (
                      <span className="text-xs font-semibold text-brand">Rata-rata {avg.toFixed(1)}</span>
                    )}
                  </div>

                  {canScore ? (
                    <div role="group" aria-label={`Nilai untuk ${it.label}`} className="grid min-w-[288px] max-w-full flex-[0_1_430px] grid-cols-5 gap-1.5">
                      {SCORES.map(n => {
                        const on = val === n
                        return (
                          <button
                            key={n}
                            onClick={() => onScore(it.key, n)}
                            aria-pressed={on}
                            aria-label={`Nilai ${n}, ${KPI_SCORE_LABEL[n]}`}
                            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] border px-0.5 py-2 transition-[background-color,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${on ? 'border-brand bg-brand text-white' : 'border-brand-200 bg-white text-ink-700 hover:bg-brand-100'}`}
                          >
                            <span className="text-base font-extrabold leading-none">{n}</span>
                            <span className="text-xs font-medium leading-tight">{KPI_SCORE_LABEL[n]}</span>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    avg != null && (
                      <div className="mt-1 h-1.5 min-w-[288px] max-w-full flex-[0_1_430px] overflow-hidden rounded-full bg-brand-100" role="img" aria-label={`Rata-rata ${avg.toFixed(1)} dari 5`}>
                        <div className="h-full rounded-full bg-brand-400" style={{ width: `${(avg / 5) * 100}%` }} />
                      </div>
                    )
                  )}
                </div>
                {canScore && open && (
                  <input
                    className="input min-h-[44px]"
                    aria-label={`Catatan untuk ${it.label}`}
                    placeholder="Catatan singkat untuk kriteria ini"
                    value={comments[it.key] || ''}
                    onChange={e => onComment(it.key, e.target.value)}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {meta?.masukanKey && group !== 'auto' && canScore && (
        <div className="flex flex-col gap-2 px-5 pb-6 pt-2 sm:px-7">
          <label htmlFor={`masukan-${user.id}-${group}`} className="text-sm font-semibold text-ink-800">
            Masukan untuk {meta.label.toLowerCase()} <span className="font-medium text-gray-500">(opsional)</span>
          </label>
          <textarea
            id={`masukan-${user.id}-${group}`}
            rows={3}
            className="input resize-y leading-relaxed"
            placeholder="Apa yang sudah baik, dan apa yang perlu ditingkatkan bulan depan?"
            value={masukan[group] || ''}
            onChange={e => onMasukan(group, e.target.value)}
          />
        </div>
      )}

      {meta?.masukanKey && group !== 'auto' && !canScore && masukanFromOthers.length > 0 && (
        <div className="space-y-2 px-5 pb-6 pt-2 sm:px-7">
          {masukanFromOthers.map(a => (
            <p key={a.id} className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-ink-800">
              <span className="font-semibold">{a.evaluator?.name}: </span>{a.comment}
            </p>
          ))}
        </div>
      )}

      {projects.length > 0 && (
        <details className="mx-5 mb-6 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm sm:mx-7">
          <summary className="cursor-pointer font-semibold text-ink-800">Project terlibat di periode {period} ({projects.length})</summary>
          <ul className="mt-2 list-inside list-disc space-y-0.5 text-gray-500">
            {projects.map(p => (
              <li key={p.id}>{projectLabel(p)}{p.picId === user.id ? ' (PIC)' : ''}</li>
            ))}
          </ul>
        </details>
      )}

      {canScore && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 bg-brand-50 px-5 py-4 sm:px-7">
          <span className="text-[13px] text-gray-500">
            <strong className="text-ink-800">{stat.localCount} dari {stat.total}</strong> kriteria terisi. Kriteria kosong tidak disimpan.
          </span>
          <div className="flex items-center gap-3.5">
            {saveError && <span role="alert" className="text-[13px] font-semibold text-red-700">Gagal menyimpan. Coba lagi.</span>}
            {saved && !isDirty && <span role="status" className="text-[13px] font-semibold text-brand">Tersimpan</span>}
            <button
              onClick={onSave}
              disabled={saving || !isDirty}
              className="min-h-[44px] rounded-[10px] bg-brand px-6 text-sm font-bold text-white transition-[background-color,transform] duration-150 hover:bg-brand-700 active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {saving ? 'Menyimpan...' : 'Simpan penilaian'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function AutoRow({ item, checkIn }) {
  const isCheckin = item.key === 'daily_checkin'
  const data = isCheckin ? checkIn?.morning : checkIn?.evening
  const totalDays = checkIn?.workDays ?? 0
  return (
    <div className="flex flex-col gap-1 border-b border-brand-50 py-[18px] last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[15px] font-semibold text-ink-800">{item.label}</span>
        {data?.pct != null ? (
          <span className="text-base font-extrabold text-brand">
            {data.kpiScore}/5 <span className="text-xs font-medium text-gray-500">({data.pct}%)</span>
          </span>
        ) : (
          <span className="text-xs text-gray-500">{checkIn === undefined ? 'Memuat...' : 'Belum ada data'}</span>
        )}
      </div>
      {totalDays > 0 && data && (
        <p className="text-xs text-gray-500">
          {data.onTime ?? 0} tepat · {data.late ?? 0} terlambat · {data.missed ?? 0} tidak hadir dari {totalDays} hari kerja. Dihitung otomatis dari check-in.
        </p>
      )}
    </div>
  )
}
