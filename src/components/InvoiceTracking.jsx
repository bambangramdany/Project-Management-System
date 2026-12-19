'use client'
import { useEffect, useRef, useState } from 'react'
import ClientPicker from '@/components/ClientPicker'
import FileDrop from '@/components/FileDrop'
import DialogKeyboard from '@/components/DialogKeyboard'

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
            <p>3. Project lama yang sudah ditagih/dibayar di luar aplikasi: klik <strong>Sudah ditagih di luar aplikasi</strong> — isi nilai &amp; tanggal invoicenya agar masuk piutang. Yang sudah lunas tidak dicatat ulang ke Kas Masuk, kecuali dicentang.</p>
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
                      <AttachmentCell r={r} canEdit={canEdit} onChanged={changed} onError={setMsg} />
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
                      {r.stage === 6 && r.paidWithoutKas && <p className="text-[10px] text-gray-400">kas dicatat terpisah</p>}
                      {canEdit && !r.invoiceId && <DeleteReceivable r={r} onDeleted={changed} onError={setMsg} />}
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
        <p className="text-xs font-semibold text-gray-600">
          Project selesai — belum ada invoice ({data.pending.length})
        </p>
        {data.summary && data.summary.pendingCount > 0 && (
          <p className="text-xs text-gray-500 mt-0.5 mb-2">
            Estimasi belum ditagih <strong className="text-gray-800">{fmt(data.summary.pendingValue)}</strong>
            {data.summary.pendingNoValue > 0 && <> · <span className="text-amber-700">{data.summary.pendingNoValue} project belum ada nilainya (tidak ikut dihitung)</span></>}
            {' '}· project selesai {data.summary.windowDays} hari terakhir
          </p>
        )}
        {!(data.summary && data.summary.pendingCount > 0) && <div className="mb-2" />}
        {data.pending.length === 0 ? (
          <p className="text-xs text-gray-400">Tidak ada. Semua project yang selesai 90 hari terakhir sudah tercatat invoicenya.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {pending.map(p => (
              <li key={p.id} className="py-2 flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800">
                    {p.name}
                    {p.addCostOnly && <span className="ml-1.5 align-middle text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">Add Cost belum ditagih</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {[p.code, DIV[p.division] || p.division, p.client, p.pic && `PIC: ${p.pic}`].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-xs text-gray-500">
                    Selesai {fmtYmd(p.end)} · <span className={`font-semibold ${p.daysSinceEnd > 7 ? 'text-red-600' : 'text-amber-600'}`}>H+{p.daysSinceEnd}</span>
                    {p.estValue > 0 && <> · estimasi {fmt(p.estValue)}</>}
                  </p>
                  {(p.quotations || []).length > 0 && (
                    <p className="text-[11px] text-gray-400">
                      {p.addCostOnly ? 'Invoice utama sudah tercatat · ' : ''}Quotation belum ditagih:{' '}
                      {p.quotations.map(q => `${q.quotationNumber}${q.isAddCost ? ' (Add Cost)' : ''}${q.claimed ? ' — draft invoice' : ''}`).join(', ')}
                    </p>
                  )}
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
          onSaved={(m) => { setSkipFor(null); changed(m) }} />
      )}
    </div>
  )
}

function Modal({ title, subtitle, children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-2xl shadow-xl p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <DialogKeyboard onClose={onClose} />
        <div>
          <p className="font-semibold text-gray-800">{title}</p>
          {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}

/**
 * Pilihan quotation yang tercakup satu invoice (project dengan quotation utama + Add Cost).
 * Dipakai untuk invoice gabungan (Langsung terbit) dan invoice di luar aplikasi.
 */
function QuotationCoverage({ quotations, value, onChange, title, note }) {
  if (!quotations.length) return null
  const toggle = (id) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id])
  return (
    <div className="rounded-lg border border-gray-200 p-2.5 space-y-1.5">
      <p className="text-xs font-medium text-gray-700">{title}</p>
      {quotations.map(q => (
        <label key={q.id} className={`flex items-start gap-2 text-xs ${q.claimed ? 'opacity-50' : 'cursor-pointer'}`}>
          <input type="checkbox" className="mt-0.5" disabled={q.claimed} checked={value.includes(q.id)} onChange={() => toggle(q.id)} />
          <span>
            <span className="font-mono text-gray-800">{q.quotationNumber}</span>
            {q.isAddCost && <span className="ml-1 text-[10px] px-1 py-0.5 rounded bg-amber-100 text-amber-800">Add Cost</span>}
            {q.total > 0 && <span className="text-gray-500"> · {fmt(q.total)}</span>}
            {q.claimed && <span className="block text-[11px] text-gray-500">sudah ada draft invoice-nya</span>}
          </span>
        </label>
      ))}
      {note && <p className="text-[11px] text-gray-500">{note}</p>}
    </div>
  )
}

/** Catat invoice untuk project: dari quotation WON (nilai otomatis) atau manual (piutang). */
function RecordInvoiceModal({ project: p, onClose, onSaved }) {
  const quots = p.quotations || []
  const free = quots.filter(q => !q.claimed)
  // draft = buka form Buat Invoice di quotation (DRAFT, atur Detail/Bulky); quotation = langsung terbit; manual = piutang saja
  const [mode, setMode] = useState(quots.length ? 'draft' : 'manual')
  const [client, setClient] = useState(p.clientId ? { id: p.clientId, name: p.client } : null)
  const clientHint = p.clientId ? null : 'Project ini belum punya klien — klien yang dipilih juga dipasang ke project.'
  const [form, setForm] = useState({
    quotationId: (free[0] || quots[0])?.id || '',
    invoiceNumber: '',
    amount: p.estValue ? String(Math.round(p.estValue)) : p.projectValue ? String(Math.round(p.projectValue)) : '',
    issueDate: todayYmd(),
    dueDate: '',
  })
  const [combineIds, setCombineIds] = useState([])          // Add Cost digabung (Langsung terbit)
  const [coverIds, setCoverIds] = useState(free.map(q => q.id)) // quotation tercakup piutang manual
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  const selected = quots.find(q => q.id === form.quotationId)
  // Add Cost lain di project ini yang bisa digabung ke invoice quotation utama yang dipilih
  const combinable = selected && !selected.isAddCost ? quots.filter(q => q.isAddCost && q.id !== selected.id) : []
  const coverTotal = quots.filter(q => coverIds.includes(q.id)).reduce((s, q) => s + (q.total || 0), 0)

  const submit = async () => {
    setErr('')
    if (mode === 'draft') { window.location.href = `/quotation/${form.quotationId}?buatInvoice=1`; return }
    if (!form.issueDate) { setErr('Tanggal terbit wajib diisi'); return }
    let res
    setBusy(true)
    if (mode === 'quotation') {
      res = await fetch('/api/invoices/quick-issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quotationId: form.quotationId, issueDate: form.issueDate, dueDate: form.dueDate || null,
          addCostQuotationIds: combineIds.filter(id => combinable.some(q => q.id === id)) }),
      })
    } else {
      const amount = parseFloat(String(form.amount).replace(/[^\d.]/g, ''))
      if (!client) { setBusy(false); setErr('Pilih klien dari daftar'); return }
      if (!Number.isFinite(amount) || amount <= 0) { setBusy(false); setErr('Nilai invoice wajib diisi'); return }
      res = await fetch('/api/receivables', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: p.id, clientId: client.id, invoiceNumber: form.invoiceNumber.trim() || null,
          amount, issueDate: form.issueDate, dueDate: form.dueDate || null, quotationIds: coverIds,
        }),
      })
    }
    setBusy(false)
    if (res.ok) onSaved()
    else { const d = await res.json().catch(() => ({})); setErr(d.error || 'Gagal menyimpan') }
  }

  return (
    <Modal title={p.addCostOnly ? 'Catat invoice Add Cost' : 'Catat invoice'} subtitle={`${p.name}${p.client ? ' — ' + p.client : ''}`} onClose={onClose}>
      {quots.length > 0 ? (
        <div className="space-y-1.5">
          {[
            ['draft', 'Buat invoice (DRAFT)', 'Disarankan. Pilih tampilan Detail per item atau Bulky, cek dulu PDF-nya (Agency Fee & PPN ikut dari quotation), lalu klik Issue. Add Cost bisa digabung di form itu.'],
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
          <>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Quotation</label>
              <select aria-label="Quotation" className="input w-full" value={form.quotationId} onChange={e => { set('quotationId')(e); setCombineIds([]) }}>
                {quots.map(q => (
                  <option key={q.id} value={q.id} disabled={q.claimed}>
                    {q.quotationNumber}{q.isAddCost ? ' (Add Cost)' : ''} — {q.eventName || q.clientName}{q.claimed ? ' · sudah ada draft invoice' : ''}
                  </option>
                ))}
              </select>
              {selected?.isAddCost && <p className="text-[11px] text-gray-500 mt-1">Invoice terpisah khusus Add Cost ini.</p>}
            </div>
            {mode === 'quotation' && combinable.length > 0 && (
              <QuotationCoverage quotations={combinable} value={combineIds} onChange={setCombineIds}
                title="Gabungkan Add Cost ke invoice ini? (opsional)"
                note="Yang dicentang ikut ditagih di invoice ini (item Add Cost ditambahkan sesudah item quotation utama). Yang tidak dicentang tetap bisa dibuatkan invoice sendiri." />
            )}
          </>
        ) : (
          <>
            <ClientPicker value={client} onChange={setClient} hint={clientHint} />
            <QuotationCoverage quotations={quots} value={coverIds} onChange={setCoverIds}
              title="Invoice ini mencakup quotation:"
              note={coverIds.length ? `Total quotation dicentang ${fmt(coverTotal)}. Quotation yang tidak dicentang tetap tampil sebagai belum ditagih.` : 'Tidak ada yang dicentang — quotation tetap tampil sebagai belum ditagih.'} />
            <div>
              <label className="block text-xs text-gray-500 mb-1">No. invoice</label>
              <input aria-label="No. invoice" className="input w-full" value={form.invoiceNumber} onChange={set('invoiceNumber')} placeholder="opsional" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nilai invoice (Rp) *</label>
              <input aria-label="Nilai invoice (Rp)" className="input w-full" inputMode="numeric" value={form.amount} onChange={set('amount')} placeholder="mis. 150000000" />
            </div>
          </>
        )}
        {mode !== 'draft' && <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Tanggal terbit *</label>
            <input aria-label="Tanggal terbit" type="date" className="input w-full" value={form.issueDate} onChange={set('issueDate')} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Jatuh tempo</label>
            <input aria-label="Jatuh tempo" type="date" className="input w-full" value={form.dueDate} onChange={set('dueDate')} />
          </div>
        </div>}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="text-sm px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Batal</button>
        <button onClick={submit} disabled={busy || (mode !== 'manual' && (!selected || selected.claimed))} className="text-sm px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">
          {busy ? 'Menyimpan…' : mode === 'draft' ? 'Lanjut ke form Buat Invoice →' : 'Simpan'}
        </button>
      </div>
    </Modal>
  )
}

/** Lampiran piutang di tabel Tracking: lihat, ganti, hapus (salah upload). */
function AttachmentCell({ r, canEdit, onChanged, onError }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const upload = async (file) => {
    if (!file) return
    if (file.size > 4 * 1024 * 1024) { onError('Lampiran maksimal 4 MB'); return }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) { onError('Lampiran harus PDF, JPG, atau PNG'); return }
    setBusy(true)
    const fd = new FormData(); fd.append('file', file)
    const res = await fetch(`/api/receivables/${r.id}/attachment`, { method: 'POST', body: fd })
    setBusy(false)
    if (res.ok) onChanged(r.fileUrl ? 'Lampiran diganti ✓' : 'Lampiran ditambahkan ✓')
    else { const d = await res.json().catch(() => ({})); onError(d.error || 'Gagal upload lampiran') }
  }
  const remove = async () => {
    setBusy(true)
    const res = await fetch(`/api/receivables/${r.id}/attachment`, { method: 'DELETE' })
    setBusy(false); setConfirmDel(false)
    if (res.ok) onChanged('Lampiran dihapus ✓')
    else onError('Gagal menghapus lampiran')
  }
  return (
    <div className="text-[10px]">
      {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline break-all">📎 {r.fileName || 'Lampiran'}</a>}
      {canEdit && (
        <div className="flex items-center gap-2 mt-0.5">
          <input ref={inputRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden"
            aria-label={`Lampiran — ${r.project?.name || r.clientName}`}
            onChange={e => { upload(e.target.files?.[0] || null); e.target.value = '' }} />
          {busy ? <span className="text-gray-400">Memproses…</span> : confirmDel ? (
            <>
              <span className="text-gray-600">Hapus lampiran?</span>
              <button onClick={remove} className="px-1.5 py-0.5 rounded bg-red-600 text-white">Hapus</button>
              <button onClick={() => setConfirmDel(false)} className="text-gray-400 hover:underline">Batal</button>
            </>
          ) : (
            <>
              <button onClick={() => inputRef.current?.click()} className="text-gray-500 hover:text-indigo-600">{r.fileUrl ? 'Ganti' : '+ Lampiran'}</button>
              {r.fileUrl && <button onClick={() => setConfirmDel(true)} className="text-gray-500 hover:text-red-600">Hapus lampiran</button>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Hapus catatan piutang luar aplikasi yang salah input (bukan piutang dari invoice aplikasi). */
function DeleteReceivable({ r, onDeleted, onError }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const remove = async () => {
    setBusy(true)
    const res = await fetch(`/api/receivables/${r.id}`, { method: 'DELETE' })
    setBusy(false); setAsking(false)
    if (res.ok) onDeleted('Catatan piutang dihapus ✓ — project kembali ke daftar belum ada invoice bila belum ada invoice lain')
    else { const d = await res.json().catch(() => ({})); onError(d.error || 'Gagal menghapus') }
  }
  if (!asking) return <button onClick={() => setAsking(true)} className="block mt-1 text-[10px] text-gray-400 hover:text-red-600">Hapus catatan</button>
  return (
    <div className="mt-1 text-[10px] max-w-[180px] space-y-1">
      <p className="text-gray-600">
        Hapus catatan piutang ini?{r.status === 'PAID' && !r.paidWithoutKas ? ' Kas Masuk dari pelunasannya ikut terhapus.' : ''}
      </p>
      <div className="flex gap-1.5">
        <button onClick={remove} disabled={busy} className="px-1.5 py-0.5 rounded bg-red-600 text-white disabled:opacity-50">{busy ? '…' : 'Hapus'}</button>
        <button onClick={() => setAsking(false)} className="text-gray-400 hover:underline">Batal</button>
      </div>
    </div>
  )
}

const moneyInput = (v) => {
  const digits = String(v || '').replace(/\D/g, '')
  return digits ? Number(digits).toLocaleString('id-ID') : ''
}
const moneyValue = (v) => Number(String(v || '').replace(/\D/g, '')) || 0

/**
 * Project yang sudah ditagih di luar aplikasi.
 *  - "Catat data invoice": dibuat sebagai PIUTANG (belum lunas → tampil di tabel; lunas → piutang lunas).
 *    Kas Masuk hanya dibuat bila dicentang — default tidak, karena pembayarannya biasanya sudah tercatat di kas.
 *  - "Tandai saja": tanpa data, tanpa piutang/kas.
 */
function SkipModal({ project: p, onClose, onSaved }) {
  const [mode, setMode] = useState('data')
  const [client, setClient] = useState(p.clientId ? { id: p.clientId, name: p.client } : null)
  const clientHint = p.clientId ? null : 'Project ini belum punya klien — klien yang dipilih juga dipasang ke project.'
  const [form, setForm] = useState({
    invoiceNumber: '',
    amount: p.estValue ? moneyInput(Math.round(p.estValue)) : p.projectValue ? moneyInput(Math.round(p.projectValue)) : '',
    issueDate: '',
    dueDate: '',
    isPaid: false,
    paidAt: '',
    paidAmount: '',
    pphAmount: '',
    recordKas: false,
    notes: '',
  })
  const [file, setFile] = useState(null)
  const quots = p.quotations || []
  const [coverIds, setCoverIds] = useState(quots.filter(q => !q.claimed).map(q => q.id))
  const coverTotal = quots.filter(q => coverIds.includes(q.id)).reduce((s, q) => s + (q.total || 0), 0)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const setMoney = (k) => (e) => setForm(f => ({ ...f, [k]: moneyInput(e.target.value) }))

  const submit = async () => {
    setErr('')
    let res
    if (mode === 'skip') {
      setBusy(true)
      res = await fetch('/api/invoice-tracking', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'skip', projectId: p.id, note }),
      })
    } else {
      if (!client) return setErr('Pilih klien dari daftar')
      if (!moneyValue(form.amount)) return setErr('Nilai invoice wajib diisi')
      if (!form.issueDate) return setErr('Tanggal terbit wajib diisi')
      if (form.isPaid && !form.paidAt) return setErr('Tanggal dibayar wajib diisi')
      if (form.isPaid && form.paidAt < form.issueDate) return setErr('Tanggal dibayar tidak boleh sebelum tanggal terbit')
      if (file && file.size > 4 * 1024 * 1024) return setErr('Lampiran maksimal 4 MB')
      const data = {
        action: 'external', projectId: p.id,
        clientId: client.id, invoiceNumber: form.invoiceNumber.trim(),
        amount: moneyValue(form.amount), issueDate: form.issueDate,
        dueDate: form.isPaid ? '' : form.dueDate,
        isPaid: form.isPaid,
        paidAt: form.isPaid ? form.paidAt : '',
        paidAmount: form.isPaid ? moneyValue(form.paidAmount) : 0,
        pphAmount: form.isPaid ? moneyValue(form.pphAmount) : 0,
        recordKas: form.isPaid && form.recordKas,
        notes: form.notes,
        quotationIds: coverIds,
      }
      setBusy(true)
      if (file) {
        const fd = new FormData()
        fd.append('data', JSON.stringify(data))
        fd.append('file', file)
        res = await fetch('/api/invoice-tracking', { method: 'POST', body: fd })
      } else {
        res = await fetch('/api/invoice-tracking', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
        })
      }
    }
    setBusy(false)
    if (res.ok) {
      onSaved(mode === 'skip'
        ? 'Project ditandai sudah ditagih di luar aplikasi ✓'
        : form.isPaid
          ? `Invoice tercatat sebagai piutang LUNAS ✓ — lihat di Finance → Piutang${form.recordKas ? ' (Kas Masuk dibuat)' : ''}`
          : 'Invoice tercatat sebagai piutang ✓ — sekarang tampil di tabel di atas')
    } else {
      const d = await res.json().catch(() => ({})); setErr(d.error || 'Gagal menyimpan')
    }
  }

  const paidNet = moneyValue(form.paidAmount) || Math.max(0, moneyValue(form.amount) - moneyValue(form.pphAmount))
  return (
    <Modal title="Sudah ditagih di luar aplikasi" subtitle={`${p.name}${p.client ? ' — ' + p.client : ''}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {[['data', 'Catat data invoice', 'masuk piutang'], ['skip', 'Tandai saja', 'tanpa data']].map(([k, l, d]) => (
          <button key={k} type="button" onClick={() => setMode(k)}
            className={`text-left rounded-lg border px-3 py-2 ${mode === k ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 hover:bg-gray-50'}`}>
            <p className={`text-sm font-medium ${mode === k ? 'text-indigo-700' : 'text-gray-700'}`}>{l}</p>
            <p className="text-[11px] text-gray-500">{d}</p>
          </button>
        ))}
      </div>

      {mode === 'skip' ? (
        <>
          <p className="text-xs text-gray-500">
            Project keluar dari daftar &quot;belum ada invoice&quot; dan to-do invoicing-nya ditutup.
            Tidak ada piutang atau kas yang dibuat. Bisa dikembalikan lagi kapan saja.
          </p>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Catatan (opsional)</label>
            <input aria-label="Catatan (opsional)" className="input w-full" value={note} onChange={e => setNote(e.target.value)} placeholder="mis. ditagih lewat kontrak induk" maxLength={500} />
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-gray-500">
            Invoice dicatat sebagai <strong>piutang</strong>: ikut di Tracking Invoice, laporan piutang, dan Laba Rugi (per tanggal terbit).
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <ClientPicker value={client} onChange={setClient} hint={clientHint} />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">No. invoice</label>
              <input aria-label="No. invoice" className="input w-full" value={form.invoiceNumber} onChange={set('invoiceNumber')} placeholder="INV/2026/045" maxLength={100} />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nilai invoice (Rp) *</label>
              <input aria-label="Nilai invoice (Rp)" className="input w-full" inputMode="numeric" value={form.amount} onChange={setMoney('amount')} placeholder="0" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Tanggal terbit *</label>
              <input aria-label="Tanggal terbit" type="date" className="input w-full" value={form.issueDate} onChange={set('issueDate')} />
            </div>
            {!form.isPaid && (
              <div>
                <label className="block text-xs text-gray-500 mb-1">Jatuh tempo</label>
                <input aria-label="Jatuh tempo" type="date" className="input w-full" value={form.dueDate} onChange={set('dueDate')} />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Status pembayaran</label>
            <div className="flex gap-2">
              {[[false, 'Belum lunas'], [true, 'Sudah lunas']].map(([v, l]) => (
                <button key={l} type="button" onClick={() => setForm(f => ({ ...f, isPaid: v }))}
                  className={`text-xs px-3 py-1.5 rounded-full font-medium ${form.isPaid === v ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          {form.isPaid && (
            <div className="rounded-lg border border-green-100 bg-green-50/50 p-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Tanggal dibayar *</label>
                  <input aria-label="Tanggal dibayar" type="date" className="input w-full" value={form.paidAt} onChange={set('paidAt')} />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Nominal diterima</label>
                  <input aria-label="Nominal diterima" className="input w-full" inputMode="numeric" value={form.paidAmount} onChange={setMoney('paidAmount')} placeholder={moneyInput(paidNet) || 'nilai − PPh'} />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">PPh dipotong klien</label>
                  <input aria-label="PPh dipotong klien" className="input w-full" inputMode="numeric" value={form.pphAmount} onChange={setMoney('pphAmount')} placeholder="0" />
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                <input type="checkbox" className="mt-0.5" checked={form.recordKas} onChange={e => setForm(f => ({ ...f, recordKas: e.target.checked }))} />
                <span>
                  <strong>Catat juga ke Kas Masuk</strong> (pembayaran ini belum tercatat di buku kas)
                  <span className="block text-gray-500 mt-0.5">
                    {form.recordKas
                      ? `Akan dibuat Kas Masuk ${fmt(paidNet)}${moneyValue(form.pphAmount) ? ` + Kas Keluar PPh ${fmt(moneyValue(form.pphAmount))}` : ''} pada tanggal dibayar.`
                      : 'Biarkan kosong bila pembayarannya sudah dicatat di Kas Masuk — supaya tidak tercatat dua kali.'}
                  </span>
                </span>
              </label>
            </div>
          )}

          <QuotationCoverage quotations={quots} value={coverIds} onChange={setCoverIds}
            title="Invoice ini mencakup quotation:"
            note={coverIds.length ? `Total quotation dicentang ${fmt(coverTotal)}. Yang tidak dicentang tetap tampil sebagai belum ditagih (mis. Add Cost yang ditagih terpisah).` : 'Tidak ada yang dicentang — quotation tetap tampil sebagai belum ditagih.'} />

          <div>
            <label className="block text-xs text-gray-500 mb-1">Lampiran (PDF invoice / bukti transfer, opsional — maks 4 MB)</label>
            <FileDrop value={file} onChange={setFile} accept="application/pdf,image/jpeg,image/png"
              types={['application/pdf', 'image/jpeg', 'image/png']} maxBytes={4 * 1024 * 1024}
              label="Pilih file" hint="PDF, JPG, atau PNG — salah pilih? klik ✕ Hapus" onError={setErr} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Catatan (opsional)</label>
            <input aria-label="Catatan (opsional)" className="input w-full" value={form.notes} onChange={set('notes')} maxLength={1000} placeholder="mis. ditagih via email, termin 2 dari 2" />
          </div>
        </>
      )}

      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="text-sm px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Batal</button>
        <button onClick={submit} disabled={busy} className="text-sm px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">
          {busy ? 'Menyimpan…' : mode === 'skip' ? 'Tandai' : 'Simpan'}
        </button>
      </div>
    </Modal>
  )
}
