'use client'
import { useEffect, useRef, useState } from 'react'
import LoadError from '@/components/LoadError'

const DIVISIONS = ['EVENT', 'CREATIVE', 'PH', 'FINANCE_HRGA']
const DIV_LABEL = { EVENT: 'Event Organizer', CREATIVE: 'Creative', PH: 'Production House', FINANCE_HRGA: 'Finance / HR-GA', MARKETING: 'Marketing' }
const FIRST_YEAR = 2024
const COLS = 'md:grid md:grid-cols-[minmax(9rem,1.1fr)_minmax(0,3fr)_minmax(8.5rem,1fr)] md:gap-8'

const fmt = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
const digits = (v) => String(v ?? '').replace(/\D/g, '')
const thousands = (v) => (digits(v) ? Number(digits(v)).toLocaleString('id-ID') : '')

/** Dibulatkan ke bawah supaya 99,6% tidak terbaca sudah tercapai. */
function pctLabel(actual, target) {
  const pct = (actual / target) * 100
  return pct > 0 && pct < 1 ? '<1%' : `${Math.floor(pct)}%`
}

function Bar({ actual, target, className = 'h-2' }) {
  const reached = actual >= target
  return (
    <div className={`${className} rounded overflow-hidden bg-brand-100`} aria-hidden="true">
      <div className={`h-full ${reached ? 'bg-green-700' : 'bg-brand'}`} style={{ width: `${Math.min(100, (actual / target) * 100)}%` }} />
    </div>
  )
}

function buildRows(data) {
  const extra = Object.keys(data.actuals).filter(d => !DIVISIONS.includes(d) && data.actuals[d].projectCount > 0)
  return [...DIVISIONS, ...extra].map(key => ({
    key,
    label: DIV_LABEL[key] || key,
    revenue: data.actuals[key]?.revenue || 0,
    count: data.actuals[key]?.projectCount || 0,
    revenueTarget: data.targets[key]?.revenueTarget || 0,
    countTarget: data.targets[key]?.projectCountTarget || 0,
  }))
}

const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0)

function Summary({ rows, year, canEdit, onEdit }) {
  const revenue = sum(rows, 'revenue')
  const count = sum(rows, 'count')
  // Capaian hanya membandingkan divisi yang punya target, supaya persennya tidak menggelembung.
  const targeted = rows.filter(r => r.revenueTarget > 0)
  const target = sum(targeted, 'revenueTarget')
  const reached = sum(targeted, 'revenue')
  const excluded = rows.filter(r => r.revenueTarget === 0 && r.revenue > 0)
  const hasAnyTarget = rows.some(r => r.revenueTarget > 0 || r.countTarget > 0)

  return (
    <section aria-label={`Ringkasan target ${year}`}>
      <p className="text-sm font-semibold text-ink">Nilai project menang {year}</p>
      <p className="text-[clamp(1.75rem,8.5vw,2.375rem)] leading-tight font-extrabold tracking-tight tabular-nums text-ink">{fmt(revenue)}</p>
      <p className="text-sm text-gray-500">{count > 0 ? `Dari ${count} project` : 'Belum ada project menang di tahun ini'}</p>

      {target > 0 && (
        <div className="mt-4">
          <Bar actual={reached} target={target} className="h-3.5" />
          <div className="mt-2 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-gray-500 tabular-nums">
            <p>
              <span className="font-bold text-ink">{pctLabel(reached, target)}</span> dari target {fmt(target)}
            </p>
            <p className={reached >= target ? 'font-semibold text-green-700' : ''}>
              {reached >= target ? 'Target tercapai' : `Kurang ${fmt(target - reached)}`}
            </p>
          </div>
          {excluded.length > 0 && (
            <p className="mt-1 text-sm text-gray-500">
              {excluded.map(r => r.label).join(', ')} belum punya target, jadi tidak masuk hitungan persen.
            </p>
          )}
        </div>
      )}

      {!hasAnyTarget && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-brand-50 border border-brand-100 px-4 sm:px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-ink">Target {year} belum diisi</p>
            <p className="text-sm text-gray-600">
              {canEdit ? 'Isi target tiap divisi untuk melihat capaiannya.' : 'Capaian muncul di sini setelah Owner mengisi target tiap divisi.'}
            </p>
          </div>
          {canEdit && <button type="button" onClick={onEdit} className="btn-primary min-h-[44px]">Isi target {year}</button>}
        </div>
      )}
    </section>
  )
}

function DivisionRow({ row, showNoTarget }) {
  return (
    <li className={`${COLS} px-4 sm:px-5 py-4 md:items-center`}>
      <h3 className="text-[15px] font-bold text-ink">{row.label}</h3>

      <div className="mt-2 md:mt-0 min-w-0">
        <p className="md:sr-only text-xs text-gray-500">Nilai project menang</p>
        <div className="flex items-baseline justify-between gap-x-4 tabular-nums">
          <p className="text-sm text-gray-500">
            <span className="text-base font-bold text-ink">{fmt(row.revenue)}</span>
            {row.revenueTarget > 0 && <span className="block lg:inline"> dari {fmt(row.revenueTarget)}</span>}
          </p>
          {row.revenueTarget > 0
            ? <p className={`text-sm font-bold ${row.revenue >= row.revenueTarget ? 'text-green-700' : 'text-ink'}`}>{pctLabel(row.revenue, row.revenueTarget)}</p>
            : showNoTarget && <p className="text-sm text-gray-500">Tanpa target</p>}
        </div>
        {row.revenueTarget > 0 && <div className="mt-2"><Bar actual={row.revenue} target={row.revenueTarget} /></div>}
      </div>

      <div className="mt-3 md:mt-0 flex items-baseline justify-between md:justify-end gap-3 tabular-nums">
        <p className="md:sr-only text-xs text-gray-500">Project menang</p>
        <p className="text-sm text-gray-500">
          <span className={`text-base font-bold ${row.countTarget > 0 && row.count >= row.countTarget ? 'text-green-700' : 'text-ink'}`}>{row.count}</span>
          {row.countTarget > 0 ? ` dari ${row.countTarget}` : ' project'}
        </p>
      </div>
    </li>
  )
}

function EditForm({ data, year, onCancel, onSaved }) {
  const [form, setForm] = useState(() => Object.fromEntries(DIVISIONS.map(d => [d, {
    revenueTarget: data.targets[d]?.revenueTarget ? String(Math.round(data.targets[d].revenueTarget)) : '',
    projectCountTarget: data.targets[d]?.projectCountTarget ? String(data.targets[d].projectCountTarget) : '',
  }])))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (d, key, value) => setForm(f => ({ ...f, [d]: { ...f[d], [key]: digits(value) } }))

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    const targets = Object.fromEntries(DIVISIONS.map(d => [d, {
      revenueTarget: Number(form[d].revenueTarget) || 0,
      projectCountTarget: Number(form[d].projectCountTarget) || 0,
    }]))
    try {
      const res = await fetch('/api/targets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, targets }),
      })
      if (res.ok) return onSaved()
      const d = await res.json().catch(() => ({}))
      setError(d.error || 'Target gagal disimpan. Coba lagi.')
    } catch {
      setError('Target gagal disimpan. Cek koneksi internet lalu coba lagi.')
    }
    setSaving(false)
  }

  return (
    <form onSubmit={save} className="card overflow-hidden">
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-gray-200">
        <h2 className="text-base font-bold text-ink">Ubah target {year}</h2>
        <p className="text-sm text-gray-500">Target untuk satu tahun penuh. Kosongkan bila divisi tidak punya target.</p>
      </div>
      <div className="divide-y divide-gray-200">
        {DIVISIONS.map((d, i) => (
          <fieldset key={d} className="px-4 sm:px-5 py-4">
            <legend className="sr-only">{DIV_LABEL[d]}</legend>
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] md:grid-cols-[minmax(9rem,1.1fr)_minmax(0,3fr)_minmax(8.5rem,1fr)] gap-x-3 md:gap-x-8 gap-y-2 md:items-end">
              <p aria-hidden="true" className="col-span-2 md:col-span-1 text-[15px] font-bold text-ink md:pb-3">{DIV_LABEL[d]}</p>
              <div>
                <label htmlFor={`rev-${d}`} className="label">Nilai project (Rp)</label>
                <input id={`rev-${d}`} type="text" inputMode="numeric" autoComplete="off" autoFocus={i === 0} className="input min-h-[44px] tabular-nums"
                  value={thousands(form[d].revenueTarget)} onChange={e => set(d, 'revenueTarget', e.target.value)} />
              </div>
              <div>
                <label htmlFor={`cnt-${d}`} className="label">Jumlah project</label>
                <input id={`cnt-${d}`} type="text" inputMode="numeric" autoComplete="off" maxLength={5} className="input min-h-[44px] tabular-nums"
                  value={form[d].projectCountTarget} onChange={e => set(d, 'projectCountTarget', e.target.value)} />
              </div>
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-4 border-t border-gray-200">
        {error && <p role="alert" className="mr-auto text-sm font-medium text-red-700">{error}</p>}
        <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary min-h-[44px] disabled:opacity-50">Batal</button>
        <button type="submit" disabled={saving} className="btn-primary min-h-[44px]">{saving ? 'Menyimpan…' : 'Simpan target'}</button>
      </div>
    </form>
  )
}

export default function TargetTab() {
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState(false)
  const requestRef = useRef(0)

  const load = async () => {
    const id = ++requestRef.current
    setData(null)
    setLoadError(false)
    try {
      const res = await fetch(`/api/targets?year=${year}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const d = await res.json()
      if (id === requestRef.current) setData(d)
    } catch {
      if (id === requestRef.current) setLoadError(true)
    }
  }
  useEffect(() => { load() }, [year])

  const years = Array.from({ length: thisYear + 1 - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i)
  const rows = data ? buildRows(data) : []
  const hasAnyTarget = rows.some(r => r.revenueTarget > 0 || r.countTarget > 0)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="target-year" className="text-sm font-semibold text-ink">Tahun</label>
          <select id="target-year" className="select w-auto min-h-[44px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60" value={year} disabled={editing} onChange={e => setYear(parseInt(e.target.value))}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        {data?.canEdit && hasAnyTarget && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="btn-secondary min-h-[44px]">Ubah target</button>
        )}
      </div>

      {loadError && <div className="card"><LoadError what={`target ${year}`} onRetry={load} /></div>}
      {!data && !loadError && <p role="status" className="text-sm text-gray-500 min-h-[24rem]">Memuat target {year}…</p>}

      {data && editing && (
        <EditForm data={data} year={year} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); load() }} />
      )}

      {data && !editing && (
        <>
          <Summary rows={rows} year={year} canEdit={data.canEdit} onEdit={() => setEditing(true)} />
          <section aria-labelledby="target-divisi">
            <h2 id="target-divisi" className="text-base font-bold text-ink mb-3">Per divisi</h2>
            <div className="card overflow-hidden">
              <div aria-hidden="true" className={`hidden ${COLS} px-5 py-2.5 border-b border-gray-200 text-xs font-semibold text-gray-500`}>
                <span>Divisi</span><span>Nilai project menang</span><span className="text-right">Project menang</span>
              </div>
              <ul className="divide-y divide-gray-200">
                {rows.map(r => <DivisionRow key={r.key} row={r} showNoTarget={hasAnyTarget} />)}
              </ul>
            </div>
            <p className="mt-3 text-sm text-gray-500">Dihitung dari project berstatus menang yang mulai di {year}. Bila tanggal mulai belum diisi, dipakai tanggal submit.</p>
          </section>
        </>
      )}
    </div>
  )
}
