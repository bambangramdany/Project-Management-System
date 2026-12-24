'use client'
import { useCallback, useEffect, useState } from 'react'
import LoadError from '@/components/LoadError'
import { canEvaluateAttitude, evaluatesAllDivisions } from '@/lib/attitudeAccess'
import { sortByHierarchy, roleStyle } from '@/lib/teamGroups'
import { todayWIBStr } from '@/lib/holidays'

const DIVISI_LABEL = { EVENT: 'Event Organizer', CREATIVE: 'Creative', PH: 'Production House', FINANCE_HRGA: 'Finance & HRGA' }

const GUIDE = [
  [5, 'Jadi contoh: tepat waktu, proaktif, membantu tim'],
  [4, 'Baik dan konsisten, hampir tanpa masalah'],
  [3, 'Cukup, sesekali perlu diingatkan'],
  [2, 'Sering terlambat atau sulit diajak kerja sama'],
  [1, 'Ada masalah serius, perlu pembinaan'],
]

const FIELDS = ['attitudeScore', 'attitudeNotes', 'skillScore', 'skillNotes', 'skillActivities']
const fromRecord = ev => ({
  attitudeScore: ev?.attitudeScore ?? null,
  attitudeNotes: ev?.attitudeNotes || '',
  skillScore: ev?.skillScore ?? null,
  skillNotes: ev?.skillNotes || '',
  skillActivities: ev?.skillActivities || '',
})

function monthOptions() {
  const [y, m] = todayWIBStr().split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(y, m - 1 - i, 1)
    return {
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
    }
  })
}

// Lima tombol nilai. Klik angka yang sedang aktif untuk mengosongkan.
function Rating({ label, hint, name, value, onChange }) {
  return (
    <div role="group" aria-label={`${label} ${name}`}>
      <p className="flex items-baseline gap-2 text-xs mb-1.5">
        <span className="font-bold text-ink">{label}</span>
        <span className="text-gray-500">{hint}</span>
      </p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(value === n ? null : n)}
            className={`h-11 flex-1 lg:flex-none lg:w-11 rounded-xl border text-sm font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 ${
              value === n ? 'bg-ink border-ink text-white' : 'bg-white border-brand-200 text-ink hover:bg-brand-50'
            }`}>
            {n}
          </button>
        ))}
      </div>
    </div>
  )
}

function PersonRow({ person, value, saved, dirty, error, open, onToggle, onChange }) {
  const role = person.jobTitle || roleStyle(person.role)?.label || person.role
  const filled = [saved.attitudeScore, saved.skillScore].filter(v => v !== null).length
  const state = dirty ? { text: 'Belum disimpan', cls: 'text-amber-700' }
    : filled === 2 ? { text: 'Sudah dinilai', cls: 'text-green-700' }
    : filled === 1 ? { text: 'Baru sebagian', cls: 'text-amber-700' }
    : { text: 'Belum dinilai', cls: 'text-gray-500' }
  const hasNotes = value.attitudeNotes || value.skillNotes || value.skillActivities
  const field = (key, label, placeholder) => (
    <label className="block">
      <span className="label">{label}</span>
      <textarea rows={2} className="input resize-none" placeholder={placeholder} value={value[key]}
        onChange={e => onChange(key, e.target.value)} />
    </label>
  )

  return (
    <li className={`px-4 sm:px-5 py-4 ${dirty ? 'bg-amber-50/50' : ''}`}>
      <div className="flex flex-col lg:flex-row lg:items-end gap-4">
        <div className="lg:flex-1 min-w-0 lg:self-center">
          <p className="text-base font-bold text-ink">{person.name}</p>
          <p className="text-xs text-gray-500">{role}</p>
          <p className={`text-xs font-semibold mt-1 ${state.cls}`}>{state.text}</p>
        </div>
        <Rating label="Sikap" hint="disiplin & kerja sama" name={person.name} value={value.attitudeScore}
          onChange={v => onChange('attitudeScore', v)} />
        <Rating label="Skill" hint="belajar & inisiatif" name={person.name} value={value.skillScore}
          onChange={v => onChange('skillScore', v)} />
        <button type="button" onClick={onToggle} aria-expanded={open}
          className="h-11 lg:w-28 shrink-0 rounded-xl text-sm font-semibold text-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          {open ? 'Tutup' : hasNotes ? 'Lihat catatan' : '+ Catatan'}
        </button>
      </div>
      {open && (
        <div className="grid sm:grid-cols-2 gap-3 mt-3">
          {field('attitudeNotes', 'Catatan sikap', 'Contoh kejadian yang mendasari nilai')}
          {field('skillNotes', 'Catatan skill', 'Perkembangan yang terlihat')}
          <label className="block sm:col-span-2">
            <span className="label">Training / aktivitas belajar</span>
            <input className="input" placeholder="Contoh: Workshop Figma" value={value.skillActivities}
              onChange={e => onChange('skillActivities', e.target.value)} />
          </label>
        </div>
      )}
      {error && <p role="alert" className="text-xs font-semibold text-red-600 mt-2">{error}</p>}
    </li>
  )
}

export default function AttitudeTeamBoard({ user, initialPeriod }) {
  const months = monthOptions()
  const [period, setPeriod] = useState(() => (months.some(m => m.value === initialPeriod) ? initialPeriod : months[0].value))
  const [data, setData] = useState(null) // { period, team, saved }
  const [drafts, setDrafts] = useState({})
  const [errors, setErrors] = useState({})
  const [open, setOpen] = useState({})
  const [loadError, setLoadError] = useState(false)
  const [reload, setReload] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let stale = false
    setData(null)
    setLoadError(false)
    const get = url => fetch(url, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
    Promise.all([get('/api/team'), get(`/api/hrd/evaluations?period=${period}`)])
      .then(([members, evals]) => {
        if (stale) return
        const team = members.filter(m => m.id !== user.id && !['OWNER', 'DIRECTOR'].includes(m.role) && canEvaluateAttitude(user, m))
        setData({ period, team: sortByHierarchy(team), saved: Object.fromEntries(evals.map(e => [e.userId, fromRecord(e)])) })
      })
      .catch(() => { if (!stale) setLoadError(true) })
    return () => { stale = true }
  }, [period, reload, user.id, user.role, user.divisi, user.canHrdEvaluate])

  const savedOf = useCallback(id => data?.saved[id] || fromRecord(null), [data])
  const valueOf = id => drafts[id] || savedOf(id)
  const dirtyIds = Object.keys(drafts).filter(id => FIELDS.some(f => drafts[id][f] !== savedOf(id)[f]))

  // Peringatan bila halaman ditutup sebelum disimpan
  useEffect(() => {
    if (!dirtyIds.length) return
    const warn = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirtyIds.length])

  function changePeriod(next) {
    if (dirtyIds.length && !window.confirm('Ada nilai yang belum disimpan. Buang dan ganti bulan?')) return
    setDrafts({})
    setErrors({})
    setPeriod(next)
  }

  function change(id, key, v) {
    setDrafts(d => ({ ...d, [id]: { ...(d[id] || savedOf(id)), [key]: v } }))
  }

  async function saveAll() {
    setSaving(true)
    setErrors({})
    for (const id of dirtyIds) {
      try {
        const res = await fetch('/api/hrd/evaluations', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: id, period, ...drafts[id] }),
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
        setData(d => ({ ...d, saved: { ...d.saved, [id]: fromRecord(body) } }))
        setDrafts(({ [id]: _, ...rest }) => rest)
      } catch (e) {
        setErrors(x => ({ ...x, [id]: `Gagal menyimpan: ${e.message}` }))
      }
    }
    setSaving(false)
  }

  const team = data?.team || []
  const done = team.filter(p => savedOf(p.id).attitudeScore !== null && savedOf(p.id).skillScore !== null).length
  const groups = {}
  team.forEach(p => { (groups[p.divisi || 'LAINNYA'] ||= []).push(p) })

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink">Penilaian Sikap &amp; Skill</h2>
          <p className="text-sm text-gray-500 mt-1">
            {evaluatesAllDivisions(user) ? 'Semua divisi' : `Tim ${DIVISI_LABEL[user.divisi] || user.divisi}`} · diisi sebulan sekali, masuk ke total skor kinerja
          </p>
        </div>
        <select aria-label="Bulan penilaian" className="select h-11 sm:w-52" value={period} disabled={saving} onChange={e => changePeriod(e.target.value)}>
          {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>

      {loadError ? (
        <div className="card"><LoadError what="penilaian sikap &amp; skill" onRetry={() => setReload(k => k + 1)} /></div>
      ) : !data ? (
        <p className="card px-5 py-10 text-center text-sm text-gray-500">Memuat tim...</p>
      ) : team.length === 0 ? (
        <p className="card px-5 py-10 text-center text-sm text-gray-500">Belum ada anggota tim yang perlu kamu nilai.</p>
      ) : (
        <>
          <div className="card px-5 py-4">
            <p className="text-sm text-ink"><strong className="text-2xl font-extrabold tabular-nums">{done}</strong> dari {team.length} orang sudah dinilai lengkap</p>
            <div aria-hidden="true" className="h-2 rounded-full bg-gray-100 overflow-hidden mt-2">
              <div className="h-full bg-brand transition-all duration-300 motion-reduce:transition-none" style={{ width: `${(done / team.length) * 100}%` }} />
            </div>
            <details className="mt-2">
              <summary className="inline-flex items-center min-h-[44px] cursor-pointer text-sm font-semibold text-brand-700">Patokan nilai 1 sampai 5</summary>
              <ul className="space-y-1.5 pb-1">
                {GUIDE.map(([n, text]) => (
                  <li key={n} className="flex gap-3 text-sm text-gray-500"><strong className="w-3 text-ink tabular-nums">{n}</strong>{text}</li>
                ))}
              </ul>
            </details>
          </div>

          {Object.entries(groups).map(([div, people]) => (
            <div key={div} className="card overflow-hidden">
              <p className="px-4 sm:px-5 py-3 border-b border-gray-100 text-sm font-bold text-ink">
                {DIVISI_LABEL[div] || 'Lainnya'} <span className="ml-1 text-xs font-normal text-gray-500">{people.length} orang</span>
              </p>
              <ul className="divide-y divide-gray-100">
                {people.map(p => (
                  <PersonRow key={p.id} person={p} value={valueOf(p.id)} saved={savedOf(p.id)} dirty={dirtyIds.includes(p.id)}
                    error={errors[p.id]} open={!!open[p.id]} onToggle={() => setOpen(o => ({ ...o, [p.id]: !o[p.id] }))}
                    onChange={(key, v) => { if (!saving) change(p.id, key, v) }} />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {dirtyIds.length > 0 && (
        <div className="sticky bottom-3 above-bottom-nav z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 shadow-lg">
          <p className="text-sm font-semibold text-white">{dirtyIds.length} orang belum disimpan</p>
          <div className="flex gap-2">
            <button type="button" disabled={saving} onClick={() => { setDrafts({}); setErrors({}) }}
              className="min-h-[44px] rounded-xl px-4 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50">Batal</button>
            <button type="button" disabled={saving} onClick={saveAll}
              className="min-h-[44px] rounded-xl bg-white px-5 text-sm font-bold text-ink hover:bg-brand-50 disabled:opacity-60">
              {saving ? 'Menyimpan...' : 'Simpan nilai'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
