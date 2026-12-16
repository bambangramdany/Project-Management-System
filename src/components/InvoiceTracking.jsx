'use client'
import { useEffect, useRef, useState } from 'react'

const fmt = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
// Tanggal disimpan sebagai tengah malam UTC / timestamp → tampilkan sebagai tanggal WIB
const ymd = (d) => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : '')
const fmtYmd = (s) => (s ? new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–')
const todayYmd = () => ymd(new Date())
const DIV = { EVENT: 'Event', PH: 'PH', CREATIVE: 'Creative', FINANCE_HRGA: 'Finance', MARKETING: 'Marketing' }
const PENDING_PREVIEW = 5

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

/**
 * Tracking Invoice — tabel tanggal invoice (diisi Finance, dilihat direksi) + project selesai yang
 * belum ada invoice. `refreshKey` berubah → muat ulang; `onChanged` dipanggil setelah ada perubahan.
 */
export default function InvoiceTracking({ refreshKey = 0, onChanged }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('open')
  const [saving, setSaving] = useState({}) // `${id}:${key}` → true
  const lastSaved = useRef({})             // `${id}:${key}` → nilai terakhir yang dikirim (cegah simpan ganda)
  const timers = useRef({})                // `${id}:${key}` → timer simpan tertunda
  const [msg, setMsg] = useState('')
  const [showAllPending, setShowAllPending] = useState(false)
  const [showSkipped, setShowSkipped] = useState(false)
  const [recordFor, setRecordFor] = useState(null) // project → modal Catat invoice
  const [skipFor, setSkipFor] = useState(null)     // project → modal Sudah ditagih di luar aplikasi

  const load = () =>
    fetch('/api/invoice-tracking')
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { setData(d); setError('') })
      .catch(() => setError('Gagal memuat tracking invoice'))

  useEffect(() => { load() }, [refreshKey])

  const changed = (text) => { setMsg(text); load(); onChanged?.() }

  // Simpan langsung saat tanggal dipilih. Saat diketik di desktop, browser bisa mengirim tahun
  // setengah jadi (mis. 0002) — tanggal seperti itu ditunggu sampai kotak ditinggalkan (onBlur).
  const completeDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && +v.slice(0, 4) >= 2000 && +v.slice(0, 4) <= 2100
  // Saat mengetik, tanggal bisa berubah beberapa kali (mis. hari 1 → 16) — tunggu sebentar sebelum menyimpan.
  const saveSoon = (row, key, value) => {
    const k = `${row.id}:${key}`
    clearTimeout(timers.current[k])
    timers.current[k] = setTimeout(() => save(row, key, value), 700)
  }
  const save = async (row, key, value) => {
    const k = `${row.id}:${key}`
    clearTimeout(timers.current[k])
    const prev = k in lastSaved.current ? lastSaved.current[k] : ymd(row[key])
    if (value === prev) return
    if (value && !completeDate(value)) { setMsg('Tanggal tidak valid'); return }
    lastSaved.current[k] = value
    setSaving(s => ({ ...s, [k]: true }))
    setMsg('')
    const res = await fetch(`/api/receivables/${row.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: value || null }),
    })
    setSaving(s => { const n = { ...s }; delete n[k]; return n })
    if (!res.ok) { delete lastSaved.current[k]; setMsg('Gagal menyimpan tanggal'); return }
    changed(row.invoiceId && key === 'issueDate' ? 'Tersimpan ✓ — tanggal di invoice/PDF ikut diperbarui' : 'Tersimpan ✓ — to-do Finance ikut diperbarui')
  }

  const unskip = async (p) => {
    if (!confirm(`Kembalikan "${p.name}" ke daftar belum ada invoice?`)) return
    const res = await fetch('/api/invoice-tracking', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'unskip', projectId: p.id }),
    })
    if (res.ok) changed('Project dikembalikan ke daftar ✓')
    else setMsg('Gagal mengembalikan project')
  }

  if (error) return <div className="card p-4 text-sm text-red-600">{error}</div>
  if (!data) return <div className="card p-4 text-sm text-gray-400">Memuat tracking invoice…</div>

  const canEdit = data.canEdit
  const rows = data.receivables.filter(r => (tab === 'open' ? r.stage < 6 : r.stage === 6))
  const today = data.today
  const pending = showAllPending ? data.pending : data.pending.slice(0, PENDING_PREVIEW)
  const skipped = data.skipped || []

  return (
    <div className="card border-t-4 border-indigo-400 overflow-hidden">
      <div className="px-5 py-3 border-b border-gray-100">
        <p className="text-sm font-semibold text-gray-800">📋 Tracking Invoice</p>
        <p className="text-xs text-gray-400 mt-0.5">
          Kapan invoice diterbitkan, dikirim, diterima klien, dan asumsi tanggal pembayaran.
          {!canEdit && ' Diisi oleh Finance.'}
        </p>
        {canEdit && (
          <div className="mt-2 text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-2 space-y-0.5">
            <p><strong>Cara mengisi:</strong></p>
            <p>1. Klik kotak tanggal di tabel di bawah ini (Terbit, Dikirim, Diterima klien, Asumsi bayar), pilih tanggal — tersimpan otomatis. Di HP, geser tabel ke kanan.</p>
            <p>2. Project yang belum ada invoicenya: klik <strong>Catat invoice</strong> dulu, lalu project akan masuk ke tabel.</p>
            <p>3. Project lama yang sudah ditagih/dibayar di luar aplikasi: klik <strong>Sudah ditagih di luar aplikasi</strong>.</p>
          </div>
        )}
      </div>

      {/* Tabel piutang — tempat mengisi tanggal */}
      <div className="px-5 pt-3 flex items-center gap-2 flex-wrap">
        {[['open', 'Belum lunas'], ['paid', 'Lunas 30 hari terakhir']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`text-xs px-3 py-1 rounded-full font-medium ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
            {l} ({data.receivables.filter(r => (k === 'open' ? r.stage < 6 : r.stage === 6)).length})
          </button>
        ))}
        {msg && <span className="text-xs text-gray-500 ml-auto">{msg}</span>}
      </div>
      <div className="overflow-x-auto px-5 py-3 border-b border-gray-100">
        {rows.length === 0 ? (
          <p className="text-xs text-gray-400 py-2">
            {tab === 'open'
              ? 'Belum ada invoice yang tercatat. Catat invoice dari daftar project di bawah agar tanggalnya bisa diisi di sini.'
              : 'Tidak ada data.'}
          </p>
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
                              onChange={e => { if (completeDate(e.target.value)) saveSoon(r, c.key, e.target.value) }}
                              onBlur={e => save(r, c.key, e.target.value)}
                              className={`border rounded px-1.5 py-1 text-xs ${v ? 'border-gray-200 text-gray-800' : 'border-dashed border-indigo-300 bg-indigo-50/40 text-gray-400'} ${busy ? 'opacity-50' : ''}`} />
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

      {/* Project selesai, belum ada invoice */}
      <div className="px-5 py-3">
        <p className="text-xs font-semibold text-gray-600 mb-2">
          Project selesai — belum ada invoice ({data.pending.length})
        </p>
        {data.pending.length === 0 ? (
          <p className="text-xs text-gray-400">Tidak ada. Semua project yang selesai 90 hari terakhir sudah tercatat invoicenya.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {pending.map(p => (
              <li key={p.id} className="py-2 flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800">{p.name}</p>
                  <p className="text-xs text-gray-500">
                    {[p.code, DIV[p.division] || p.division, p.client, p.pic && `PIC: ${p.pic}`].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-xs text-gray-500">
                    Selesai {fmtYmd(p.end)} · <span className={`font-semibold ${p.daysSinceEnd > 7 ? 'text-red-600' : 'text-amber-600'}`}>H+{p.daysSinceEnd}</span>
                  </p>
                </div>
                {canEdit && (
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => setRecordFor(p)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium whitespace-nowrap">
                      + Catat invoice
                    </button>
                    <button onClick={() => setSkipFor(p)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 whitespace-nowrap">
                      Sudah ditagih di luar aplikasi
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.pending.length > PENDING_PREVIEW && (
          <button onClick={() => setShowAllPending(v => !v)} className="mt-2 text-xs font-medium text-indigo-600 hover:underline">
            {showAllPending ? 'Tampilkan lebih sedikit' : `Lihat semua (${data.pending.length})`}
          </button>
        )}

        {skipped.length > 0 && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            <button onClick={() => setShowSkipped(v => !v)} className="text-xs text-gray-500 hover:text-gray-700">
              {showSkipped ? '▾' : '▸'} Ditandai sudah ditagih di luar aplikasi ({skipped.length})
            </button>
            {showSkipped && (
              <ul className="mt-2 space-y-1.5">
                {skipped.map(p => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="text-gray-700">{p.name} <span className="text-gray-400">({[p.code, p.client].filter(Boolean).join(' · ')})</span></p>
                      <p className="text-gray-400">
                        {[p.by && `oleh ${p.by}`, p.at && fmtYmd(ymd(p.at))].filter(Boolean).join(' · ')}
                        {p.note && ` — ${p.note}`}
                      </p>
                    </div>
                    {canEdit && (
                      <button onClick={() => unskip(p)} className="text-indigo-600 hover:underline shrink-0">Kembalikan</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {recordFor && (
        <RecordInvoiceModal project={recordFor} onClose={() => setRecordFor(null)}
          onSaved={() => { setRecordFor(null); changed('Invoice tercatat ✓ — sekarang tampil di tabel di atas') }} />
      )}
      {skipFor && (
        <SkipModal project={skipFor} onClose={() => setSkipFor(null)}
          onSaved={() => { setSkipFor(null); changed('Project ditandai sudah ditagih di luar aplikasi ✓') }} />
      )}
    </div>
  )
}

function Modal({ title, subtitle, children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
      <div role="dialog" aria-label={title} className="bg-white rounded-2xl shadow-xl p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div>
          <p className="font-semibold text-gray-800">{title}</p>
          {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}

/** Catat invoice untuk project: dari quotation WON (nilai otomatis) atau manual (piutang). */
function RecordInvoiceModal({ project: p, onClose, onSaved }) {
  const quots = p.quotations || []
  // draft = buka form Buat Invoice di quotation (DRAFT, atur Detail/Bulky); quotation = langsung terbit; manual = piutang saja
  const [mode, setMode] = useState(quots.length ? 'draft' : 'manual')
  const [form, setForm] = useState({
    quotationId: quots[0]?.id || '',
    clientName: p.client || quots[0]?.clientName || '',
    invoiceNumber: '',
    amount: p.projectValue ? String(Math.round(p.projectValue)) : '',
    issueDate: todayYmd(),
    dueDate: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  const submit = async () => {
    setErr('')
    if (mode === 'draft') { window.location.href = `/quotation/${form.quotationId}?buatInvoice=1`; return }
    if (!form.issueDate) { setErr('Tanggal terbit wajib diisi'); return }
    let res
    setBusy(true)
    if (mode === 'quotation') {
      res = await fetch('/api/invoices/quick-issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quotationId: form.quotationId, issueDate: form.issueDate, dueDate: form.dueDate || null }),
      })
    } else {
      const amount = parseFloat(String(form.amount).replace(/[^\d.]/g, ''))
      if (!form.clientName.trim()) { setBusy(false); setErr('Nama klien wajib diisi'); return }
      if (!Number.isFinite(amount) || amount <= 0) { setBusy(false); setErr('Nilai invoice wajib diisi'); return }
      res = await fetch('/api/receivables', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: p.id, clientName: form.clientName.trim(), invoiceNumber: form.invoiceNumber.trim() || null,
          amount, issueDate: form.issueDate, dueDate: form.dueDate || null,
        }),
      })
    }
    setBusy(false)
    if (res.ok) onSaved()
    else { const d = await res.json().catch(() => ({})); setErr(d.error || 'Gagal menyimpan') }
  }

  return (
    <Modal title="Catat invoice" subtitle={`${p.name}${p.client ? ' — ' + p.client : ''}`} onClose={onClose}>
      {quots.length > 0 ? (
        <div className="space-y-1.5">
          {[
            ['draft', 'Buat invoice (DRAFT)', 'Disarankan. Pilih tampilan Detail per item atau Bulky, cek dulu PDF-nya (Agency Fee & PPN ikut dari quotation), lalu klik Issue.'],
            ['quotation', 'Langsung terbit', 'Invoice langsung berstatus Issued dengan nilai dari quotation. Tampilan PDF masih bisa diatur sesudahnya.'],
            ['manual', 'Catat piutang saja', 'Tanpa dokumen/PDF invoice — untuk invoice yang dibuat di luar aplikasi.'],
          ].map(([k, l, d]) => (
            <label key={k} className={`flex gap-2 items-start p-2 rounded-lg border cursor-pointer ${mode === k ? 'border-indigo-400 bg-indigo-50/60' : 'border-gray-200'}`}>
              <input type="radio" name="rec-mode" className="mt-0.5" checked={mode === k} onChange={() => setMode(k)} />
              <span><span className="text-sm font-medium text-gray-800">{l}</span><span className="block text-[11px] text-gray-500">{d}</span></span>
            </label>
          ))}
        </div>
      ) : (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          Project ini belum punya quotation berstatus WON, jadi form ini <strong>hanya mencatat piutang (tanpa dokumen/PDF invoice)</strong>.
          Untuk membuat PDF invoice dari aplikasi, catat dulu quotation dari PDF yang dibuat PM:{' '}
          <a href={`/quotation/from-file?projectId=${p.id}`} className="font-semibold text-indigo-700 underline">📄 Catat quotation dari PDF →</a>
        </p>
      )}
      <div className="space-y-3">
        {mode !== 'manual' ? (
          <div>
            <label className="block text-xs text-gray-500 mb-1">Quotation</label>
            <select className="input w-full" value={form.quotationId} onChange={set('quotationId')}>
              {quots.map(q => <option key={q.id} value={q.id}>{q.quotationNumber} — {q.eventName || q.clientName}</option>)}
            </select>
          </div>
        ) : (
          <>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nama klien *</label>
              <input className="input w-full" value={form.clientName} onChange={set('clientName')} />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">No. invoice</label>
              <input className="input w-full" value={form.invoiceNumber} onChange={set('invoiceNumber')} placeholder="opsional" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nilai invoice (Rp) *</label>
              <input className="input w-full" inputMode="numeric" value={form.amount} onChange={set('amount')} placeholder="mis. 150000000" />
            </div>
          </>
        )}
        {mode !== 'draft' && <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Tanggal terbit *</label>
            <input type="date" className="input w-full" value={form.issueDate} onChange={set('issueDate')} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Jatuh tempo</label>
            <input type="date" className="input w-full" value={form.dueDate} onChange={set('dueDate')} />
          </div>
        </div>}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="text-sm px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Batal</button>
        <button onClick={submit} disabled={busy} className="text-sm px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">
          {busy ? 'Menyimpan…' : mode === 'draft' ? 'Lanjut ke form Buat Invoice →' : 'Simpan'}
        </button>
      </div>
    </Modal>
  )
}

/** Tandai project sudah ditagih di luar aplikasi — tanpa membuat piutang/kas. */
function SkipModal({ project: p, onClose, onSaved }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async () => {
    setBusy(true); setErr('')
    const res = await fetch('/api/invoice-tracking', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'skip', projectId: p.id, note }),
    })
    setBusy(false)
    if (res.ok) onSaved()
    else { const d = await res.json().catch(() => ({})); setErr(d.error || 'Gagal menyimpan') }
  }
  return (
    <Modal title="Sudah ditagih di luar aplikasi" subtitle={`${p.name}${p.client ? ' — ' + p.client : ''}`} onClose={onClose}>
      <p className="text-xs text-gray-500">
        Project keluar dari daftar &quot;belum ada invoice&quot; dan to-do invoicing-nya ditutup.
        Tidak ada piutang atau kas yang dibuat. Bisa dikembalikan lagi kapan saja.
      </p>
      <div>
        <label className="block text-xs text-gray-500 mb-1">Catatan (opsional)</label>
        <input className="input w-full" value={note} onChange={e => setNote(e.target.value)} placeholder="mis. invoice INV/2026/045, lunas Okt" maxLength={500} />
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="text-sm px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Batal</button>
        <button onClick={submit} disabled={busy} className="text-sm px-4 py-2 rounded-lg bg-gray-800 text-white font-medium hover:bg-gray-900 disabled:opacity-50">
          {busy ? 'Menyimpan…' : 'Tandai'}
        </button>
      </div>
    </Modal>
  )
}
