'use client'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CalendarIcon, CheckIcon, EllipsisHorizontalIcon } from '@heroicons/react/24/outline'
import ClientPicker from '@/components/ClientPicker'
import FileDrop from '@/components/FileDrop'
import DialogKeyboard from '@/components/DialogKeyboard'
import { projectLabel } from '@/lib/projectLabel'

const fmt = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
// Tanggal disimpan sebagai tengah malam UTC / timestamp → tampilkan sebagai tanggal WIB
const ymd = (d) => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : '')
const fmtYmd = (s) => (s ? new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–')
const todayYmd = () => ymd(new Date())
const dayDiff = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
const DIV = { EVENT: 'Event', PH: 'PH', CREATIVE: 'Creative', FINANCE_HRGA: 'Finance', MARKETING: 'Marketing' }
const PENDING_PREVIEW = 5

const STEPS = [
  { key: 'issueDate', label: 'Terbit' },
  { key: 'sentAt', label: 'Dikirim' },
  { key: 'receivedAt', label: 'Diterima klien' },
  { key: 'expectedPaymentDate', label: 'Perkiraan bayar' },
]

const rowName = (r) => (r.project ? projectLabel(r.project) : r.financeProjectName || r.clientName || '–')

/** Kalimat status invoice + keterangan harinya. `d` = tanggal per langkah ('YYYY-MM-DD' atau ''). */
function invoiceStatus(r, d, today) {
  if (r.stage === 6) {
    return { text: 'Lunas.', note: [r.paidAt && `Dibayar ${fmtYmd(ymd(r.paidAt))}.`, r.paidWithoutKas && 'Kas dicatat terpisah.'].filter(Boolean).join(' '), tone: 'text-gray-500' }
  }
  if (!d.issueDate) return { text: 'Isi tanggal terbit.' }
  if (!d.sentAt) return { text: 'Invoice belum dikirim.' }
  if (!d.receivedAt) {
    const n = dayDiff(d.sentAt, today)
    return { text: 'Menunggu konfirmasi diterima.', note: n > 0 ? `Dikirim ${n} hari lalu.` : n === 0 ? 'Dikirim hari ini.' : '', tone: 'text-gray-500' }
  }
  if (!d.expectedPaymentDate) return { text: 'Isi perkiraan tanggal bayar.' }
  const n = dayDiff(today, d.expectedPaymentDate)
  return {
    text: 'Menunggu pembayaran.',
    note: n > 0 ? `Perkiraan ${n} hari lagi.` : n === 0 ? 'Perkiraan bayar hari ini.' : `Lewat ${-n} hari dari perkiraan.`,
    tone: n > 0 ? 'text-gray-500' : n === 0 ? 'text-amber-800' : 'text-red-700',
  }
}

/** Urutan tanggal yang janggal (kemungkinan salah input). Hanya peringatan, tidak menghalangi simpan. */
function dateConflict(d) {
  if (d.issueDate && d.sentAt && d.sentAt < d.issueDate) {
    return { keys: ['issueDate', 'sentAt'], text: `Invoice dikirim ${fmtYmd(d.sentAt)}, tapi baru terbit ${fmtYmd(d.issueDate)}.` }
  }
  if (d.sentAt && d.receivedAt && d.receivedAt < d.sentAt) {
    return { keys: ['sentAt', 'receivedAt'], text: `Invoice diterima ${fmtYmd(d.receivedAt)}, tapi baru dikirim ${fmtYmd(d.sentAt)}.` }
  }
  return null
}

/**
 * Tracking Invoice: alur tanggal tiap invoice (diisi Finance, dilihat direksi) + project selesai yang
 * belum ada invoice. `refreshKey` berubah → muat ulang; `onChanged` dipanggil setelah ada perubahan.
 */
export default function InvoiceTracking({ refreshKey = 0, onChanged }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('open')
  const [filter, setFilter] = useState('all')
  const [saving, setSaving] = useState({}) // `${id}:${key}` → true
  const [draft, setDraft] = useState({})   // `${id}:${key}` → tanggal yang sudah dikirim, tampil sebelum data dimuat ulang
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
      .then(d => {
        setData(d); setError('')
        const saved = {}
        d.receivables.forEach(r => STEPS.forEach(s => { saved[`${r.id}:${s.key}`] = ymd(r[s.key]) }))
        setDraft(cur => Object.fromEntries(Object.entries(cur).filter(([k, v]) => k in saved && saved[k] !== v)))
      })
      .catch(() => setError('Gagal memuat tracking invoice'))

  useEffect(() => { load() }, [refreshKey])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 6000)
    return () => clearTimeout(t)
  }, [msg])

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
    setDraft(s => ({ ...s, [k]: value }))
    setMsg('')
    const res = await fetch(`/api/receivables/${row.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: value || null }),
    }).catch(() => ({ ok: false }))
    setSaving(s => { const n = { ...s }; delete n[k]; return n })
    if (!res.ok) {
      delete lastSaved.current[k]
      setDraft(s => { const n = { ...s }; delete n[k]; return n })
      setMsg('Gagal menyimpan tanggal'); return
    }
    changed(row.invoiceId && key === 'issueDate' ? 'Tersimpan ✓, tanggal di invoice/PDF ikut diperbarui' : 'Tersimpan ✓, to-do Finance ikut diperbarui')
  }

  const unskip = async (p) => {
    if (!confirm(`Kembalikan "${projectLabel(p, p.client)}" ke daftar belum ada invoice?`)) return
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
  const today = data.today
  const open = data.receivables.filter(r => r.stage < 6)
  const paid = data.receivables.filter(r => r.stage === 6)
  const rows = tab === 'open' ? open : paid
  const noValue = data.pending.filter(p => p.estValue == null)
  const withValue = data.pending.filter(p => p.estValue != null)
  const filtered = filter === 'yes' ? withValue : filter === 'no' ? noValue : data.pending
  const pending = showAllPending ? filtered : filtered.slice(0, PENDING_PREVIEW)
  const skipped = data.skipped || []

  return (
    <>
      <section aria-labelledby="tracking-invoice" className="card">
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
          <div>
            <h2 id="tracking-invoice" className="text-lg font-bold tracking-tight text-ink">Tracking invoice</h2>
            {!canEdit && <p className="text-sm text-gray-500">Tanggal diisi oleh Finance.</p>}
          </div>
          <Segments value={tab} onChange={setTab}
            options={[['open', `Belum lunas (${open.length})`], ['paid', `Lunas 30 hari terakhir (${paid.length})`]]} />
        </div>

        {rows.length === 0 ? (
          <p className="px-4 sm:px-6 py-5 border-t border-gray-100 text-sm text-gray-500">
            {tab === 'open'
              ? 'Belum ada invoice yang tercatat. Catat invoice dari daftar project di bawah agar tanggalnya bisa diisi di sini.'
              : 'Belum ada invoice yang lunas dalam 30 hari terakhir.'}
          </p>
        ) : rows.map(r => {
          const d = Object.fromEntries(STEPS.map(s => [s.key, draft[`${r.id}:${s.key}`] ?? ymd(r[s.key])]))
          const editable = canEdit && r.stage < 6
          const status = invoiceStatus(r, d, today)
          const conflict = r.stage < 6 ? dateConflict(d) : null
          const next = r.stage < 6 ? STEPS.findIndex(s => !d[s.key]) : -1
          return (
            <article key={r.id} className="px-4 sm:px-6 py-5 border-t border-gray-100 flex flex-col lg:flex-row gap-5 lg:gap-10">
              <div className="min-w-0 lg:w-[30%] lg:shrink-0">
                <h3 className="text-[15px] font-bold text-ink break-words">{rowName(r)}</h3>
                <p className="text-sm text-gray-500">{r.clientName}</p>
                <p className="text-xl font-bold tracking-tight tabular-nums text-ink mt-0.5">{fmt(r.amount)}</p>
                {r.invoiceNumber && <p className="text-xs text-gray-500 break-all mt-0.5">{r.invoiceNumber}</p>}
                <div className="flex flex-wrap items-start gap-x-4">
                  <AttachmentCell r={r} canEdit={canEdit} onChanged={changed} onError={setMsg} />
                  {canEdit && !r.invoiceId && <DeleteReceivable r={r} onDeleted={changed} onError={setMsg} />}
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-4">
                <p className="text-sm">
                  <span className="font-bold text-ink">{status.text}</span>
                  {status.note && <> <span className={status.tone}>{status.note}</span></>}
                </p>
                <ol className="flex flex-col gap-1 md:flex-row md:gap-0">
                  {STEPS.map((s, i) => {
                    const k = `${r.id}:${s.key}`
                    const done = !!d[s.key]
                    const lineDone = done && STEPS[i + 1] && d[STEPS[i + 1].key]
                    return (
                      <li key={s.key} className="min-w-0 flex items-center gap-3 md:flex-1 md:flex-col md:items-stretch md:gap-1.5">
                        <div className="flex items-center h-6" aria-hidden="true">
                          {done
                            ? <span className="w-6 h-6 shrink-0 rounded-full bg-brand text-white grid place-items-center"><CheckIcon className="w-3.5 h-3.5" strokeWidth={3} /></span>
                            : <span className={`w-6 h-6 shrink-0 rounded-full bg-white ${i === next ? 'border-[6px] border-brand' : 'border-2 border-brand-300'}`} />}
                          {i < STEPS.length - 1 && <span className={`hidden md:block flex-1 h-0.5 ${lineDone ? 'bg-brand' : 'bg-brand-200'}`} />}
                        </div>
                        <span className="flex-1 md:flex-none text-sm font-semibold text-ink">{s.label}</span>
                        <div className="w-40 md:w-auto md:pr-3">
                          {editable ? (
                            <DateStep value={d[s.key]} label={`${s.label}, ${rowName(r)}`} next={i === next}
                              warn={!!conflict?.keys.includes(s.key)} busy={!!saving[k]}
                              onPick={v => { if (completeDate(v)) saveSoon(r, s.key, v) }}
                              onLeave={v => save(r, s.key, v)} onBad={() => setMsg('Tanggal belum lengkap, tidak disimpan')} />
                          ) : (
                            <span className={`block py-1 text-sm tabular-nums ${done ? 'text-ink' : 'text-gray-500'}`}>{done ? fmtYmd(d[s.key]) : 'Belum diisi'}</span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
                {conflict && (
                  <p className="text-sm text-amber-900 bg-amber-50 rounded-xl px-3.5 py-2.5"><strong>Cek tanggalnya.</strong> {conflict.text}</p>
                )}
              </div>
            </article>
          )
        })}
      </section>

      <section aria-labelledby="project-belum-invoice" className="card">
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
          <div>
            <h2 id="project-belum-invoice" className="text-lg font-bold tracking-tight text-ink">Project selesai, belum ada invoice</h2>
            <p className="text-sm text-gray-500">Selesai dalam {data.summary?.windowDays || 90} hari terakhir, yang paling lama di atas</p>
          </div>
          {data.pending.length > 0 && (
            <Segments value={filter} onChange={v => { setFilter(v); setShowAllPending(false) }}
              options={[['all', `Semua (${data.pending.length})`], ['yes', `Ada nilai (${withValue.length})`], ['no', `Tanpa nilai (${noValue.length})`]]} />
          )}
        </div>
        {filtered.length === 0 ? (
          <p className="px-4 sm:px-6 py-5 border-t border-gray-100 text-sm text-gray-500">
            {data.pending.length === 0
              ? `Tidak ada. Semua project yang selesai ${data.summary?.windowDays || 90} hari terakhir sudah tercatat invoicenya.`
              : filter === 'no' ? 'Semua project di daftar ini sudah ada nilainya.' : 'Belum ada project yang punya nilai.'}
          </p>
        ) : (
          <ul>
            {pending.map(p => (
              <li key={p.id} className="px-4 sm:px-6 py-3.5 border-t border-gray-100 grid grid-cols-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2.5">
                <div className="min-w-0 col-span-2 md:col-span-1">
                  <p className="text-[15px] font-semibold text-ink break-words">
                    {projectLabel(p, p.client)}
                    {p.addCostOnly && <span className="ml-1.5 align-middle text-xs px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 font-medium">Add Cost belum ditagih</span>}
                  </p>
                  <p className="text-sm text-gray-500">
                    {[DIV[p.division] || p.division, p.pic && `PIC ${p.pic}`].filter(Boolean).join(', ')}
                  </p>
                  {(p.quotations || []).length > 0 && (
                    <p className="text-xs text-gray-500 break-words mt-0.5">
                      {p.addCostOnly ? 'Invoice utama sudah tercatat. ' : ''}Quotation belum ditagih:{' '}
                      {p.quotations.map(q => `${q.quotationNumber}${q.isAddCost ? ' (Add Cost)' : ''}${q.claimed ? ' (draft invoice)' : ''}`).join(', ')}
                    </p>
                  )}
                </div>
                <div>
                  <p className={`text-sm font-bold tabular-nums ${p.daysSinceEnd > 7 ? 'text-red-700' : 'text-amber-800'}`}>H+{p.daysSinceEnd}</p>
                  <p className="text-sm text-gray-500">Selesai {fmtYmd(p.end)}</p>
                </div>
                <div>
                  {p.estValue == null ? (
                    <><p className="text-sm font-bold text-amber-800">Belum ada nilai</p><p className="text-sm text-gray-500">Tidak ikut dihitung</p></>
                  ) : (
                    <><p className="text-sm font-bold tabular-nums text-ink">{fmt(p.estValue)}</p><p className="text-sm text-gray-500">Estimasi</p></>
                  )}
                </div>
                {canEdit && (
                  <div className="col-span-2 md:col-span-1 flex gap-2">
                    <button type="button" onClick={() => setRecordFor(p)}
                      className="flex-1 md:flex-none min-h-[44px] px-4 rounded-xl bg-brand-100 hover:bg-brand-200 text-brand-800 text-sm font-bold whitespace-nowrap transition-colors">
                      Catat invoice
                    </button>
                    <MoreMenu label={`Pilihan lain untuk ${projectLabel(p, p.client)}`} onSkip={() => setSkipFor(p)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {filtered.length > PENDING_PREVIEW && (
          <div className="px-4 sm:px-6 py-1.5 border-t border-gray-100">
            <button type="button" onClick={() => setShowAllPending(v => !v)} className="min-h-[44px] text-sm font-semibold text-brand hover:underline">
              {showAllPending ? 'Tampilkan lebih sedikit' : `Lihat ${filtered.length - PENDING_PREVIEW} project lainnya`}
            </button>
          </div>
        )}

        {skipped.length > 0 && (
          <div className="px-4 sm:px-6 py-1.5 border-t border-gray-100">
            <button type="button" aria-expanded={showSkipped} onClick={() => setShowSkipped(v => !v)} className="min-h-[44px] text-left text-sm font-medium text-gray-500 hover:text-ink">
              {showSkipped ? 'Sembunyikan' : 'Lihat'} yang ditandai sudah ditagih di luar aplikasi ({skipped.length})
            </button>
            {showSkipped && (
              <ul className="pb-3 space-y-2">
                {skipped.map(p => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="text-ink break-words">{projectLabel(p, p.client)}</p>
                      <p className="text-gray-500 break-words">
                        {[p.by && `oleh ${p.by}`, p.at && fmtYmd(ymd(p.at)), p.note].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    {canEdit && (
                      <button type="button" onClick={() => unskip(p)} className="min-h-[44px] font-semibold text-brand hover:underline shrink-0">Kembalikan</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <div role="status" className="above-bottom-nav fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-4 pointer-events-none">
        {msg && <p className="rounded-xl bg-ink text-white text-sm font-medium px-4 py-3 shadow-lg">{msg}</p>}
      </div>

      {recordFor && (
        <RecordInvoiceModal project={recordFor} onClose={() => setRecordFor(null)}
          onSaved={() => { setRecordFor(null); changed('Invoice tercatat ✓, sekarang tampil di Tracking invoice') }} />
      )}
      {skipFor && (
        <SkipModal project={skipFor} onClose={() => setSkipFor(null)}
          onSaved={(m) => { setSkipFor(null); changed(m) }} />
      )}
    </>
  )
}

function Segments({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-1 -mx-1 sm:mx-0">
      {options.map(([k, label]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={`min-h-[44px] px-3 rounded-xl text-[13px] font-semibold text-brand-700 whitespace-nowrap transition-colors ${value === k ? 'bg-brand-100' : 'hover:bg-brand-50'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** Tombol tanggal: diklik berubah jadi kolom tanggal bawaan browser, kembali jadi tombol saat ditinggalkan. */
function DateStep({ value, label, next, warn, busy, onPick, onLeave, onBad }) {
  const [editing, setEditing] = useState(false)
  const ref = useRef(null)
  const start = (e) => {
    // Fokus & pemilih tanggal harus dibuka di dalam klik yang sama (syarat Safari/iOS)
    flushSync(() => setEditing(true))
    ref.current?.focus()
    // Dibuka lewat keyboard: jangan buka kalender, karena ketikan tanggal akan masuk ke kalender
    if (e.detail === 0) return
    try { ref.current?.showPicker?.() } catch { /* browser menolak: tanggal tetap bisa diketik */ }
  }
  if (editing) {
    return (
      <input ref={ref} type="date" defaultValue={value} aria-label={label}
        onChange={e => onPick(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }}
        onBlur={e => {
          // Tanggal setengah diketik terbaca kosong; jangan sampai menghapus tanggal lama
          if (e.target.validity.badInput) onBad()
          else onLeave(e.target.value)
          setEditing(false)
        }}
        className="w-full h-11 px-2 rounded-xl border border-brand bg-white text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-brand-500" />
    )
  }
  const look = next ? 'bg-brand border-brand text-white hover:bg-brand-700'
    : `bg-white hover:bg-brand-50 ${warn ? 'border-amber-600' : 'border-brand-200'} ${value ? 'text-ink' : 'text-gray-500'}`
  return (
    <button type="button" onClick={start} aria-label={`${label}: ${value ? `${fmtYmd(value)}, ubah` : 'isi tanggal'}`}
      className={`w-full min-h-[44px] px-3 rounded-xl border flex items-center justify-between gap-1.5 text-[13px] font-semibold tabular-nums whitespace-nowrap transition-colors ${look} ${busy ? 'opacity-60' : ''}`}>
      {value ? fmtYmd(value) : 'Isi tanggal'}
      <CalendarIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
    </button>
  )
}

/** Menu titik tiga pada project yang belum ada invoice. */
function MoreMenu({ label, onSkip }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const buttonRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const away = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus() } }
    document.addEventListener('mousedown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={wrapRef} className="relative">
      <button ref={buttonRef} type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="w-11 h-11 rounded-xl border border-brand-200 bg-white hover:bg-brand-50 text-brand-700 grid place-items-center transition-colors">
        <EllipsisHorizontalIcon className="w-5 h-5" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-20 rounded-xl border border-brand-200 bg-white shadow-lg p-1">
          <button type="button" onClick={() => { setOpen(false); onSkip() }}
            className="min-h-[44px] px-3 rounded-lg text-sm font-medium text-ink whitespace-nowrap hover:bg-brand-50">
            Sudah ditagih di luar aplikasi
          </button>
        </div>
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
            {q.isAddCost && <span className="ml-1 text-xs px-1 py-0.5 rounded bg-amber-100 text-amber-800">Add Cost</span>}
            {q.total > 0 && <span className="text-gray-500"> · {fmt(q.total)}</span>}
            {q.claimed && <span className="block text-xs text-gray-500">sudah ada draft invoice-nya</span>}
          </span>
        </label>
      ))}
      {note && <p className="text-xs text-gray-500">{note}</p>}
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
  const clientHint = p.clientId ? null : 'Project ini belum punya klien, klien yang dipilih juga dipasang ke project.'
  const [form, setForm] = useState({
    quotationId: (free[0] || quots[0])?.id || '',
    invoiceNumber: '',
    amount: p.estValue ? String(Math.round(p.estValue)) : p.billValue ? String(Math.round(p.billValue)) : '',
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
    <Modal title={p.addCostOnly ? 'Catat invoice Add Cost' : 'Catat invoice'} subtitle={projectLabel(p, p.client)} onClose={onClose}>
      {quots.length > 0 ? (
        <div className="space-y-1.5">
          {[
            ['draft', 'Buat invoice (DRAFT)', 'Disarankan. Pilih tampilan Detail per item atau Bulky, cek dulu PDF-nya (Agency Fee & PPN ikut dari quotation), lalu klik Issue. Add Cost bisa digabung di form itu.'],
            ['quotation', 'Langsung terbit', 'Invoice langsung berstatus Issued dengan nilai dari quotation. Tampilan PDF masih bisa diatur sesudahnya.'],
            ['manual', 'Catat piutang saja', 'Tanpa dokumen/PDF invoice, untuk invoice yang dibuat di luar aplikasi.'],
          ].map(([k, l, d]) => (
            <label key={k} className={`flex gap-2 items-start p-2 rounded-lg border cursor-pointer ${mode === k ? 'border-brand-400 bg-brand-50/60' : 'border-gray-200'}`}>
              <input type="radio" name="rec-mode" className="mt-0.5" checked={mode === k} onChange={() => setMode(k)} />
              <span><span className="text-sm font-medium text-gray-800">{l}</span><span className="block text-xs text-gray-500">{d}</span></span>
            </label>
          ))}
        </div>
      ) : (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          Project ini belum punya quotation berstatus WON, jadi form ini <strong>hanya mencatat piutang (tanpa dokumen/PDF invoice)</strong>.
          Untuk membuat PDF invoice dari aplikasi, catat dulu quotation dari PDF yang dibuat PM:{' '}
          <a href={`/quotation/from-file?projectId=${p.id}`} className="font-semibold text-brand-700 underline">Catat quotation dari PDF</a>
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
                    {q.quotationNumber}{q.isAddCost ? ' (Add Cost)' : ''} · {q.eventName || q.clientName}{q.claimed ? ' · sudah ada draft invoice' : ''}
                  </option>
                ))}
              </select>
              {selected?.isAddCost && <p className="text-xs text-gray-500 mt-1">Invoice terpisah khusus Add Cost ini.</p>}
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
              note={coverIds.length ? `Total quotation dicentang ${fmt(coverTotal)}. Quotation yang tidak dicentang tetap tampil sebagai belum ditagih.` : 'Tidak ada yang dicentang, quotation tetap tampil sebagai belum ditagih.'} />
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
        <button onClick={submit} disabled={busy || (mode !== 'manual' && (!selected || selected.claimed))} className="text-sm px-4 py-2 rounded-lg bg-brand-600 text-white font-medium hover:bg-brand-700 disabled:opacity-50">
          {busy ? 'Menyimpan…' : mode === 'draft' ? 'Lanjut ke form Buat Invoice' : 'Simpan'}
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
    <div className="text-[13px] min-w-0">
      {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-1.5 text-brand-600 hover:underline break-all">{r.fileName || 'Lampiran'}</a>}
      {canEdit && (
        <div className="flex items-center flex-wrap gap-x-4 min-h-[44px]">
          <input ref={inputRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden"
            aria-label={`Lampiran · ${r.project ? projectLabel(r.project) : r.clientName}`}
            onChange={e => { upload(e.target.files?.[0] || null); e.target.value = '' }} />
          {busy ? <span className="text-gray-400">Memproses…</span> : confirmDel ? (
            <>
              <span className="text-gray-600">Hapus lampiran?</span>
              <button onClick={remove} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold">Hapus</button>
              <button onClick={() => setConfirmDel(false)} className="min-h-[44px] text-gray-500 hover:underline">Batal</button>
            </>
          ) : (
            <>
              <button onClick={() => inputRef.current?.click()} className="min-h-[44px] font-semibold text-brand hover:underline">{r.fileUrl ? 'Ganti lampiran' : 'Tambah lampiran'}</button>
              {r.fileUrl && <button onClick={() => setConfirmDel(true)} className="min-h-[44px] text-gray-500 hover:text-red-600">Hapus lampiran</button>}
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
    if (res.ok) onDeleted('Catatan piutang dihapus ✓, project kembali ke daftar belum ada invoice bila belum ada invoice lain')
    else { const d = await res.json().catch(() => ({})); onError(d.error || 'Gagal menghapus') }
  }
  if (!asking) return <button onClick={() => setAsking(true)} className="min-h-[44px] text-[13px] text-gray-500 hover:text-red-600">Hapus catatan</button>
  return (
    <div className="py-2 text-[13px] space-y-1.5">
      <p className="text-gray-600">
        Hapus catatan piutang ini?{r.status === 'PAID' && !r.paidWithoutKas ? ' Kas Masuk dari pelunasannya ikut terhapus.' : ''}
      </p>
      <div className="flex items-center gap-3">
        <button onClick={remove} disabled={busy} className="px-3 py-1.5 rounded-lg font-semibold bg-red-600 text-white disabled:opacity-50">{busy ? '…' : 'Hapus'}</button>
        <button onClick={() => setAsking(false)} className="min-h-[44px] text-gray-500 hover:underline">Batal</button>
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
  const clientHint = p.clientId ? null : 'Project ini belum punya klien, klien yang dipilih juga dipasang ke project.'
  const [form, setForm] = useState({
    invoiceNumber: '',
    amount: p.estValue ? moneyInput(Math.round(p.estValue)) : p.billValue ? moneyInput(Math.round(p.billValue)) : '',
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
          ? `Invoice tercatat sebagai piutang LUNAS ✓, lihat di Finance → Piutang${form.recordKas ? ' (Kas Masuk dibuat)' : ''}`
          : 'Invoice tercatat sebagai piutang ✓, sekarang tampil di tabel di atas')
    } else {
      const d = await res.json().catch(() => ({})); setErr(d.error || 'Gagal menyimpan')
    }
  }

  const paidNet = moneyValue(form.paidAmount) || Math.max(0, moneyValue(form.amount) - moneyValue(form.pphAmount))
  return (
    <Modal title="Sudah ditagih di luar aplikasi" subtitle={projectLabel(p, p.client)} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {[['data', 'Catat data invoice', 'masuk piutang'], ['skip', 'Tandai saja', 'tanpa data']].map(([k, l, d]) => (
          <button key={k} type="button" onClick={() => setMode(k)}
            className={`text-left rounded-lg border px-3 py-2 ${mode === k ? 'border-brand-500 bg-brand-50' : 'border-gray-200 hover:bg-gray-50'}`}>
            <p className={`text-sm font-medium ${mode === k ? 'text-brand-700' : 'text-gray-700'}`}>{l}</p>
            <p className="text-xs text-gray-500">{d}</p>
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
                  className={`text-xs px-3 py-1.5 rounded-full font-medium ${form.isPaid === v ? 'bg-brand-600 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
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
                      : 'Biarkan kosong bila pembayarannya sudah dicatat di Kas Masuk, supaya tidak tercatat dua kali.'}
                  </span>
                </span>
              </label>
            </div>
          )}

          <QuotationCoverage quotations={quots} value={coverIds} onChange={setCoverIds}
            title="Invoice ini mencakup quotation:"
            note={coverIds.length ? `Total quotation dicentang ${fmt(coverTotal)}. Yang tidak dicentang tetap tampil sebagai belum ditagih (mis. Add Cost yang ditagih terpisah).` : 'Tidak ada yang dicentang, quotation tetap tampil sebagai belum ditagih.'} />

          <div>
            <label className="block text-xs text-gray-500 mb-1">Lampiran (PDF invoice / bukti transfer, opsional, maks 4 MB)</label>
            <FileDrop value={file} onChange={setFile} accept="application/pdf,image/jpeg,image/png"
              types={['application/pdf', 'image/jpeg', 'image/png']} maxBytes={4 * 1024 * 1024}
              label="Pilih file" hint="PDF, JPG, atau PNG, salah pilih? klik ✕ Hapus" onError={setErr} />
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
        <button onClick={submit} disabled={busy} className="text-sm px-4 py-2 rounded-lg bg-brand-600 text-white font-medium hover:bg-brand-700 disabled:opacity-50">
          {busy ? 'Menyimpan…' : mode === 'skip' ? 'Tandai' : 'Simpan'}
        </button>
      </div>
    </Modal>
  )
}
