'use client'
import { useEffect, useState } from 'react'

const fmt = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
// Tanggal disimpan sebagai tengah malam UTC / timestamp → tampilkan sebagai tanggal WIB
const ymd = (d) => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : '')
const fmtYmd = (s) => (s ? new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–')
const DIV = { EVENT: 'Event', PH: 'PH', CREATIVE: 'Creative', FINANCE_HRGA: 'Finance', MARKETING: 'Marketing' }

const STAGE_COLOR = {
  2: 'bg-gray-100 text-gray-700',
  3: 'bg-blue-50 text-blue-700',
  4: 'bg-indigo-50 text-indigo-700',
  5: 'bg-amber-50 text-amber-700',
  6: 'bg-green-50 text-green-700',
}

const COLS = [
  { key: 'issueDate', label: 'Terbit' },
  { key: 'sentAt', label: 'Dikirim' },
  { key: 'receivedAt', label: 'Diterima klien' },
  { key: 'expectedPaymentDate', label: 'Asumsi bayar' },
]

export default function InvoiceTracking() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('open')
  const [saving, setSaving] = useState({}) // `${id}:${key}` → true
  const [msg, setMsg] = useState('')

  const load = () =>
    fetch('/api/invoice-tracking')
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setData)
      .catch(() => setError('Gagal memuat tracking invoice'))

  useEffect(() => { load() }, [])

  const save = async (row, key, value) => {
    const k = `${row.id}:${key}`
    setSaving(s => ({ ...s, [k]: true }))
    setMsg('')
    const res = await fetch(`/api/receivables/${row.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: value || null }),
    })
    setSaving(s => { const n = { ...s }; delete n[k]; return n })
    if (!res.ok) { setMsg('Gagal menyimpan tanggal'); return }
    setMsg('Tersimpan ✓ — to-do Finance ikut diperbarui')
    load()
  }

  if (error) return <div className="card p-4 text-sm text-red-600">{error}</div>
  if (!data) return <div className="card p-4 text-sm text-gray-400">Memuat tracking invoice…</div>

  const canEdit = data.canEdit
  const rows = data.receivables.filter(r => (tab === 'open' ? r.stage < 6 : r.stage === 6))
  const today = data.today

  return (
    <div className="card border-t-4 border-indigo-400 overflow-hidden">
      <div className="px-5 py-3 border-b border-gray-100">
        <p className="text-sm font-semibold text-gray-800">📋 Tracking Invoice</p>
        <p className="text-xs text-gray-400 mt-0.5">
          Kapan invoice diterbitkan, dikirim, diterima klien, dan asumsi tanggal pembayaran.
          {canEdit ? ' Isi tanggal langsung di tabel — tahap to-do Finance berikutnya muncul otomatis.' : ' Diisi oleh Finance.'}
        </p>
      </div>

      {/* Project selesai, belum ada invoice */}
      <div className="px-5 py-3 border-b border-gray-100">
        <p className="text-xs font-semibold text-gray-600 mb-2">
          Project selesai — belum ada invoice ({data.pending.length})
        </p>
        {data.pending.length === 0 ? (
          <p className="text-xs text-gray-400">Tidak ada. Semua project yang selesai 90 hari terakhir sudah tercatat invoicenya.</p>
        ) : (
          <ul className="space-y-1.5">
            {data.pending.map(p => (
              <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-gray-800 truncate">{p.name}</p>
                  <p className="text-xs text-gray-500">
                    {[p.code, DIV[p.division] || p.division, p.client, p.pic && `PIC: ${p.pic}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs text-gray-500">Selesai {fmtYmd(p.end)}</p>
                  <p className={`text-xs font-semibold ${p.daysSinceEnd > 7 ? 'text-red-600' : 'text-amber-600'}`}>H+{p.daysSinceEnd}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Piutang */}
      <div className="px-5 pt-3 flex items-center gap-2 flex-wrap">
        {[['open', 'Belum lunas'], ['paid', 'Lunas 30 hari terakhir']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`text-xs px-3 py-1 rounded-full font-medium ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
            {l} ({data.receivables.filter(r => (k === 'open' ? r.stage < 6 : r.stage === 6)).length})
          </button>
        ))}
        {msg && <span className="text-xs text-gray-500 ml-auto">{msg}</span>}
      </div>
      <div className="overflow-x-auto px-5 py-3">
        {rows.length === 0 ? (
          <p className="text-xs text-gray-400 py-2">Tidak ada data.</p>
        ) : (
          <table className="w-full text-xs min-w-[760px]">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="py-2 pr-3 font-medium">Project / Klien</th>
                <th className="py-2 pr-3 font-medium">Nilai</th>
                {COLS.map(c => <th key={c.key} className="py-2 pr-3 font-medium">{c.label}</th>)}
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map(r => {
                const overdue = r.stage === 5 && r.expectedPaymentDate && ymd(r.expectedPaymentDate) < today
                return (
                  <tr key={r.id} className="align-top">
                    <td className="py-2 pr-3">
                      <p className="font-medium text-gray-800">{r.project?.name || r.financeProjectName || '–'}</p>
                      <p className="text-gray-500">{r.clientName}</p>
                      {r.invoiceNumber && <p className="font-mono text-[10px] text-gray-400">{r.invoiceNumber}</p>}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap text-gray-700">{fmt(r.amount)}</td>
                    {COLS.map(c => {
                      const v = ymd(r[c.key])
                      const busy = saving[`${r.id}:${c.key}`]
                      return (
                        <td key={c.key} className="py-2 pr-3 whitespace-nowrap">
                          {canEdit && r.stage < 6 ? (
                            <input type="date" defaultValue={v} disabled={busy}
                              aria-label={`${c.label} — ${r.project?.name || r.clientName}`}
                              onBlur={e => { if (e.target.value !== v) save(r, c.key, e.target.value) }}
                              className={`border rounded px-1.5 py-1 text-xs ${v ? 'border-gray-200 text-gray-800' : 'border-dashed border-gray-300 text-gray-400'} ${busy ? 'opacity-50' : ''}`} />
                          ) : (
                            <span className={v ? 'text-gray-800' : 'text-gray-300'}>{fmtYmd(v)}</span>
                          )}
                        </td>
                      )
                    })}
                    <td className="py-2">
                      <span className={`inline-block px-2 py-0.5 rounded-full font-medium ${overdue ? 'bg-red-50 text-red-700' : STAGE_COLOR[r.stage]}`}>
                        {overdue ? 'Lewat asumsi bayar' : r.stageLabel}
                      </span>
                      {r.stage === 6 && r.paidAt && <p className="text-[10px] text-gray-400 mt-0.5">{fmtYmd(ymd(r.paidAt))}</p>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
