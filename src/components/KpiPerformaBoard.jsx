'use client'
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { getKpiByRole, MASUKAN_PREFIX, isScoredKpi } from '@/lib/constants'
import { seesAllDivisi } from '@/lib/rbac'
import { sortByHierarchy } from '@/lib/teamGroups'
import KpiEvaluationCard from '@/components/KpiEvaluationCard'
import KpiCriteriaEditor from '@/components/KpiCriteriaEditor'
import LoadError from '@/components/LoadError'

const GROUPS = [
  { key: 'talk', label: 'Perlu dibahas', hint: 'ada kriteria yang selisihnya 1 poin atau lebih' },
  { key: 'wait', label: 'Belum lengkap', hint: 'belum bisa dibandingkan' },
  { key: 'ok', label: 'Selaras', hint: 'semua kriteria selisihnya di bawah 1 poin' },
]

const TAGS = {
  big: ['Selisih besar', 'bg-red-100 text-red-800'],
  some: ['Ada selisih', 'bg-amber-100 text-amber-800'],
  ok: ['Selaras', 'bg-green-100 text-green-800'],
  wait: ['Belum lengkap', 'border border-dashed border-gray-400 text-gray-700'],
}

const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_7rem_1.25rem] md:grid-cols-[minmax(0,12rem)_8rem_minmax(0,1fr)_10rem_1.25rem] items-center gap-x-3 md:gap-x-5 gap-y-2'

const average = values => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)
const monthName = period => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const position = score => `${((score - 1) / 4) * 100}%`

function previousPeriod(period, back) {
  const [y, m] = period.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7)
}

// Aturannya sama dengan GET /api/kpi/criteria: khusus divisi, lalu umum, lalu bawaan jabatan
function resolveCriteria(rows, user) {
  const division = user.divisi || null
  const mine = rows.filter(r => r.active && r.role === user.role && (r.division === division || r.division === null))
  if (!mine.length) return getKpiByRole(user.role)
  const specific = mine.filter(r => r.division === division)
  return specific.length ? specific : mine
}

function buildPerson(records, criteria) {
  const user = records[0].user
  const scored = records.filter(isScoredKpi)
  const self = {}, others = {}, byKey = {}
  scored.forEach(a => {
    ;(byKey[a.kpiKey] ||= []).push(a)
    if (a.evaluatorId === a.userId) self[a.kpiKey] = a.score
    else (others[a.kpiKey] ||= []).push(a.score)
  })
  const sup = Object.fromEntries(Object.entries(others).map(([k, v]) => [k, average(v)]))

  // Nilai yang kriterianya sudah dihapus tetap ditampilkan, karena masih ikut di rata-rata
  const listed = criteria.filter(c => !c.auto && !c.key.startsWith(MASUKAN_PREFIX))
  const extra = Object.keys(byKey)
    .filter(k => !listed.some(c => c.key === k))
    .map(k => ({ key: k, label: getKpiByRole(user.role).find(c => c.key === k)?.label || k }))
  const rows = [...listed, ...extra]
    .filter(c => byKey[c.key])
    .map(c => ({
      key: c.key,
      label: c.label,
      self: self[c.key],
      sup: sup[c.key],
      gap: self[c.key] != null && sup[c.key] != null ? self[c.key] - sup[c.key] : null,
      records: byKey[c.key],
    }))

  const selfAvg = average(Object.values(self))
  const supAvg = average(Object.values(sup))
  const gaps = rows.filter(r => r.gap != null).map(r => Math.abs(r.gap))
  const maxGap = gaps.length ? Math.max(...gaps) : null
  const status = maxGap == null ? 'wait' : maxGap >= 2 ? 'big' : maxGap >= 1 ? 'some' : 'ok'

  return {
    user,
    records,
    rows,
    selfAvg,
    supAvg,
    status,
    group: status === 'big' || status === 'some' ? 'talk' : status,
    evaluators: [...new Set(scored.filter(a => a.evaluatorId !== a.userId).map(a => a.evaluator?.name).filter(Boolean))],
    notes: records.filter(a => a.kpiKey.startsWith(MASUKAN_PREFIX) && a.evaluatorId !== a.userId && a.comment),
  }
}

function Score({ label, value }) {
  return (
    <span className="block text-right">
      <span className="block text-[11px] text-gray-500">{label}</span>
      {value != null
        ? <span className="text-base font-bold text-ink-800 tabular-nums">{value.toFixed(1)}</span>
        : <span className="text-xs text-gray-500">belum</span>}
    </span>
  )
}

function Scale({ self, sup }) {
  return (
    <span aria-hidden="true" className="relative block h-5 mx-2">
      <span className="absolute inset-x-0 top-[9.5px] h-px bg-gray-300" />
      {[1, 2, 3, 4, 5].map(v => <span key={v} className="absolute top-[6.5px] w-px h-[7px] bg-gray-300" style={{ left: position(v) }} />)}
      {self != null && sup != null && (
        <span className="absolute top-[8.5px] h-[3px] bg-brand-300" style={{ left: position(Math.min(self, sup)), width: `${(Math.abs(self - sup) / 4) * 100}%` }} />
      )}
      {sup != null && <span className="absolute top-[3px] -ml-[7px] w-3.5 h-3.5 rounded-full bg-ink" style={{ left: position(sup) }} />}
      {self != null && <span className="absolute top-[2px] -ml-2 w-4 h-4 rounded-full border-[3px] border-brand" style={{ left: position(self) }} />}
    </span>
  )
}

function verdict({ selfAvg, supAvg }) {
  if (selfAvg == null && supAvg == null) return 'Belum ada nilai'
  if (supAvg == null) return 'Atasan belum menilai'
  if (selfAvg == null) return 'Belum isi penilaian diri'
  const gap = (selfAvg - supAvg).toFixed(1)
  if (Number(gap) === 0) return 'Rata-rata sama'
  return `Diri ${gap.replace('-', '')} lebih ${Number(gap) > 0 ? 'tinggi' : 'rendah'}`
}

function PersonDetail({ person, period, session, onCriteriaChange }) {
  const { user, rows, evaluators, notes, records } = person
  return (
    <div className="rounded-xl bg-surface p-3 sm:p-4 mb-2 space-y-4">
      <div>
        <p className="text-xs text-gray-500">
          {rows.length} kriteria{evaluators.length > 0 && <> · Dinilai oleh {evaluators.join(', ')}</>}
        </p>
        <KpiCriteriaEditor role={user.role} division={user.divisi} session={session} onChange={list => onCriteriaChange(user, list)} />
      </div>

      {rows.length > 0 && (
        <div>
          <div className="grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] pb-1 text-[11px] text-gray-500 border-b border-gray-300">
            <span>Kriteria</span>
            <span className="text-right">Diri</span>
            <span className="text-right">Atasan</span>
          </div>
          <ul>
            {rows.map(row => {
              const comments = row.records.filter(a => a.evaluatorId !== a.userId || a.comment || a.late)
              const wide = row.gap != null && Math.abs(row.gap) >= 1
              return (
                <li key={row.key} className="py-2 border-b border-gray-200 text-sm">
                  <div className="grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] items-center">
                    <span className="text-gray-700">
                      {row.label}
                      {wide && (
                        <span className={clsx('ml-2 text-xs font-semibold whitespace-nowrap', Math.abs(row.gap) >= 2 ? 'text-red-700' : 'text-amber-700')}>
                          selisih {Math.round(Math.abs(row.gap) * 10) / 10}
                        </span>
                      )}
                    </span>
                    <span className={clsx('text-right tabular-nums', row.self != null ? 'font-bold text-ink-800' : 'text-xs text-gray-500')}>{row.self ?? 'belum'}</span>
                    <span className={clsx('text-right tabular-nums', row.sup != null ? 'font-bold text-brand-700' : 'text-xs text-gray-500')}>
                      {row.sup != null ? Math.round(row.sup * 10) / 10 : 'belum'}
                    </span>
                  </div>
                  {comments.map(a => (
                    <p key={a.id} className="text-xs text-gray-500 mt-1">
                      {a.evaluatorId === a.userId ? 'Diri' : a.evaluator?.name}: <span className="font-medium text-gray-700">{a.score}</span>
                      {a.comment && <> · {a.comment}</>}
                      {a.late && <span className="ml-2 px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-medium">Telat input</span>}
                    </p>
                  ))}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {notes.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-ink-800">Masukan Atasan</p>
          {notes.map(a => (
            <p key={a.id} className="text-xs text-gray-700 bg-white border border-gray-200 rounded-lg px-2 py-1.5">
              <span className="font-medium">{a.evaluator?.name} · {a.kpiKey.replace(MASUKAN_PREFIX, '')}: </span>{a.comment}
            </p>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-white border border-gray-200 p-3">
        <KpiEvaluationCard key={`${user.id}_${period}`} user={user} assessments={records} canEdit session={session} />
      </div>
    </div>
  )
}

/** Penilaian performa tim per bulan: penilaian diri dibanding atasan. Untuk Owner, Direksi, Finance. */
export default function KpiPerformaBoard({ session, period, onPeriodChange }) {
  const [state, setState] = useState(null) // { requested, shown, records, criteria, error }
  const [reload, setReload] = useState(0)
  const [filter, setFilter] = useState('all')
  const [expanded, setExpanded] = useState(null)
  const [edited, setEdited] = useState({}) // kriteria yang baru diubah, per jabatan & divisi
  const [reminding, setReminding] = useState(false)
  const [reminded, setReminded] = useState(null)

  useEffect(() => {
    let stale = false
    const viewer = session.user
    const get = async url => {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const list = await r.json()
      return Array.isArray(list) ? list : []
    }
    const getPeriod = async p => (await get(`/api/kpi?period=${p}`))
      .filter(a => seesAllDivisi(viewer) || a.user?.divisi === viewer.divisi)

    setExpanded(null)
    ;(async () => {
      try {
        const criteria = await get('/api/kpi/criteria')
        let shown = period
        let records = await getPeriod(period)
        // Bulan yang dipilih masih kosong: tampilkan bulan terakhir yang ada, paling jauh 6 bulan
        for (let back = 1; back <= 6 && !records.length; back++) {
          const older = previousPeriod(period, back)
          const found = await getPeriod(older)
          if (found.length) { records = found; shown = older }
        }
        if (!stale) setState({ requested: period, shown, records, criteria })
      } catch {
        if (!stale) setState({ requested: period, error: true })
      }
    })()
    return () => { stale = true }
  }, [period, reload]) // eslint-disable-line react-hooks/exhaustive-deps

  async function sendReminders() {
    setReminding(true)
    setReminded(null)
    try {
      const res = await fetch('/api/kpi/remind', { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setReminded(await res.json())
    } catch {
      setReminded({ error: true })
    }
    setReminding(false)
  }

  const loading = state?.requested !== period
  const records = loading || state.error ? [] : state.records

  const byUser = {}
  records.forEach(a => {
    if (['OWNER', 'DIRECTOR'].includes(a.user?.role)) return
    ;(byUser[a.userId] ||= []).push(a)
  })
  const people = sortByHierarchy(
    Object.values(byUser).map(list => {
      const user = list[0].user
      return buildPerson(list, edited[`${user.role}|${user.divisi}`] || resolveCriteria(state.criteria, user))
    }),
    p => p.user,
  )
  const count = key => people.filter(p => p.group === key).length
  const activeFilter = filter !== 'all' && count(filter) ? filter : 'all'

  const lateByEvaluator = {}
  records.filter(isScoredKpi).forEach(a => {
    const e = (lateByEvaluator[a.evaluatorId] ||= { id: a.evaluatorId, name: a.evaluator?.name, total: 0, late: 0 })
    e.total += 1
    if (a.late) e.late += 1
  })
  const lateEvaluators = Object.values(lateByEvaluator).filter(e => e.late > 0)

  return (
    <div className="card p-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-800">Penilaian Performa</p>
          <p className="text-xs text-gray-500">Penilaian diri dibanding penilaian atasan</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" aria-label="Bulan penilaian performa" className="input w-auto" value={period}
            onChange={e => { if (e.target.value) onPeriodChange(e.target.value) }} />
          <button type="button" onClick={sendReminders} disabled={reminding} className="btn-secondary whitespace-nowrap disabled:opacity-50">
            {reminding ? 'Mengirim...' : 'Ingatkan yang belum isi'}
          </button>
        </div>
      </div>

      <p role="status" className={clsx('text-xs mt-2 empty:mt-0', reminded?.error ? 'text-red-700' : 'text-gray-500')}>
        {reminded && (reminded.error
          ? 'Pengingat gagal dikirim. Coba lagi.'
          : reminded.remindedCount === 0
            ? `Semua penilai sudah mengisi KPI ${monthName(reminded.period)}.`
            : `Pengingat KPI ${monthName(reminded.period)} dikirim ke ${reminded.remindedCount} penilai.`)}
      </p>

      {loading ? (
        <p className="text-sm text-gray-500 text-center py-8">Memuat...</p>
      ) : state.error ? (
        <LoadError what="penilaian performa" onRetry={() => { setState(null); setReload(k => k + 1) }} />
      ) : people.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-8">Belum ada penilaian KPI untuk {monthName(period)}.</p>
      ) : (
        <>
          {state.shown !== period && (
            <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Belum ada data {monthName(period)}. Menampilkan <strong>{monthName(state.shown)}</strong>.
            </p>
          )}
          {lateEvaluators.length > 0 && (
            <p className="mt-3 text-xs text-red-800 bg-red-50 rounded-lg px-3 py-2">
              <span className="font-semibold">Telat mengisi KPI: </span>
              {lateEvaluators.map(e => `${e.name} (${e.late} dari ${e.total} penilaian)`).join(', ')}
            </p>
          )}

          <div className="flex flex-wrap gap-1 mt-3" role="group" aria-label="Saring penilaian">
            {[{ key: 'all', label: 'Semua' }, ...GROUPS].map(g => {
              const n = g.key === 'all' ? people.length : count(g.key)
              return (
                <button key={g.key} type="button" disabled={!n} aria-pressed={activeFilter === g.key} onClick={() => setFilter(g.key)}
                  className={clsx('px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-40',
                    activeFilter === g.key ? 'bg-brand text-white border-brand' : 'border-gray-200 text-gray-600 enabled:hover:bg-gray-50')}>
                  {g.label} <span className="tabular-nums">{n}</span>
                </button>
              )
            })}
          </div>

          <div aria-hidden="true" className={clsx(ROW_GRID, 'px-2 pt-3 text-xs text-gray-500')}>
            <span className="hidden md:block" />
            <span className="hidden md:block" />
            <span className="col-span-3 md:col-span-1">
              <span className="flex gap-4 mb-1">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full border-2 border-brand" />Diri</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-ink" />Atasan</span>
              </span>
              <span className="relative block h-4 mx-2">
                {[1, 2, 3, 4, 5].map(v => <span key={v} className="absolute -translate-x-1/2" style={{ left: position(v) }}>{v}</span>)}
              </span>
            </span>
          </div>

          {GROUPS.filter(g => (activeFilter === 'all' || activeFilter === g.key) && count(g.key)).map(g => (
            <section key={g.key}>
              <h3 className="px-2 pt-4 pb-1.5 border-b border-gray-300 text-sm font-semibold text-ink-800">
                {g.label} <span className="block sm:inline sm:ml-2 text-xs font-normal text-gray-500">{g.hint}</span>
              </h3>
              <ul>
                {people.filter(p => p.group === g.key).map(person => {
                  const { user, selfAvg, supAvg, status } = person
                  const open = expanded === user.id
                  const [tag, tone] = TAGS[status]
                  return (
                    <li key={user.id} className="border-b border-gray-100 last:border-0">
                      <button type="button" onClick={() => setExpanded(open ? null : user.id)} aria-expanded={open}
                        className={clsx(ROW_GRID, 'w-full text-left px-2 py-2.5 rounded-lg transition-colors hover:bg-brand-50', open && 'bg-brand-50')}>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink-800 truncate">{user.name}</span>
                          <span className="block text-xs text-gray-500 truncate">{user.jobTitle || user.role}{seesAllDivisi(session.user) && user.divisi && ` · ${user.divisi}`}</span>
                        </span>
                        <span className="grid grid-cols-2">
                          <Score label="Diri" value={selfAvg} />
                          <Score label="Atasan" value={supAvg} />
                        </span>
                        <span className="col-span-3 row-start-2 md:col-span-1 md:row-start-auto">
                          <Scale self={selfAvg} sup={supAvg} />
                        </span>
                        <span className="col-span-3 row-start-3 md:col-span-1 md:row-start-auto flex flex-wrap items-center gap-x-2 gap-y-1 md:flex-col md:items-start">
                          <span className={clsx('text-xs font-semibold rounded px-2 py-0.5', tone)}>{tag}</span>
                          <span className="text-xs text-gray-500">{verdict(person)}</span>
                        </span>
                        <svg className={clsx('w-5 h-5 text-gray-500 transition-transform col-start-3 row-start-1 md:col-start-auto md:row-start-auto', open && 'rotate-180')} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                      {open && (
                        <PersonDetail person={person} period={state.shown} session={session}
                          onCriteriaChange={(u, list) => setEdited(m => ({ ...m, [`${u.role}|${u.divisi}`]: list }))} />
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  )
}
