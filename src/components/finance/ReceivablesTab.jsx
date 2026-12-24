'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import Segments from '@/components/Segments'
import ClientPicker from '@/components/ClientPicker'
import { Dialog, ExportButton, Field, Figure, MoneyField, ProportionBar, dayDiff, exportCsv, fmtDate, rupiah, send, todayYmd, ymd } from './shared'

const PREVIEW = 20
const SOON_DAYS = 30

/** Kelompok umur tagihan yang belum lunas. */
function bucketOf(r, today) {
  if (!r.dueDate) return 'none'
  const n = dayDiff(today, ymd(r.dueDate))
  return n < 0 ? 'late' : n <= SOON_DAYS ? 'soon' : 'later'
}
const BUCKETS = [
  { key: 'late', label: 'Lewat tenggat', color: 'bg-red-700' },
  { key: 'soon', label: `Dalam ${SOON_DAYS} hari`, color: 'bg-amber-600' },
  { key: 'later', label: `Lebih dari ${SOON_DAYS} hari`, color: 'bg-brand' },
  { key: 'none', label: 'Tanpa jatuh tempo', color: 'bg-brand-300' },
]

export function isOverdue(r, today = todayYmd()) {
  return r.status === 'UNPAID' && !r.isVirtual && bucketOf(r, today) === 'late'
}

const byDue = (a, b) => (a.dueDate ? ymd(a.dueDate) : '9999').localeCompare(b.dueDate ? ymd(b.dueDate) : '9999') || b.amount - a.amount
const byPaid = (a, b) => ymd(b.paidAt).localeCompare(ymd(a.paidAt))
const byAmount = (a, b) => b.amount - a.amount

export default function ReceivablesTab({ receivables, pending, canManage, onChanged }) {
  const [filter, setFilter] = useState('open')
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [adding, setAdding] = useState(false)
  const [payFor, setPayFor] = useState(null)

  const today = todayYmd()
  const real = receivables.filter(r => !r.isVirtual)
  const open = real.filter(r => r.status === 'UNPAID')
  const lists = {
    open: [...open].sort(byDue),
    late: open.filter(r => bucketOf(r, today) === 'late').sort(byDue),
    paid: real.filter(r => r.status === 'PAID').sort(byPaid),
    // Project bernilai yang belum punya piutang, belum tersimpan di database
    draft: receivables.filter(r => r.isVirtual).sort(byAmount),
  }
  const q = search.trim().toLowerCase()
  const matches = lists[filter].filter(r => !q || [r.clientName, r.financeProjectName, r.project?.name, r.invoiceNumber, r.poNumber, r.taxInvoiceNumber, r.notes]
    .some(v => v?.toLowerCase().includes(q)))
  const rows = showAll ? matches : matches.slice(0, PREVIEW)
  const totalOf = list => list.reduce((s, r) => s + r.amount, 0)
  const buckets = BUCKETS.map(b => ({ ...b, items: open.filter(r => bucketOf(r, today) === b.key) })).map(b => ({ ...b, value: totalOf(b.items) }))

  return (
    <div className="space-y-8">
      <section aria-label="Ringkasan piutang" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-ink">Menunggu dibayar klien</p>
            <p className="text-[clamp(1.75rem,8.5vw,2.75rem)] leading-tight font-extrabold tracking-tight tabular-nums text-ink">{rupiah(totalOf(open))}</p>
            <p className="text-sm text-gray-500">{open.length} invoice. Sudah dibayar {rupiah(totalOf(lists.paid))} dari {lists.paid.length} invoice.</p>
          </div>
          {canManage && <button type="button" onClick={() => setAdding(true)} className="btn-primary min-h-[44px]">Tambah piutang</button>}
        </div>
        {open.length > 0 && (
          <>
            <ProportionBar parts={buckets} label={buckets.map(b => `${b.label} ${rupiah(b.value)}`).join(', ')} />
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5">
              {buckets.map(b => (
                <Figure key={b.key} dot={b.color} label={b.label} value={rupiah(b.value)} note={`${b.items.length} invoice`}
                  tone={b.key === 'late' && b.value > 0 ? 'text-red-700' : 'text-ink'} />
              ))}
            </dl>
          </>
        )}
        {pending?.pendingCount > 0 && (
          <p className="text-sm text-gray-500">
            Di luar angka ini, {pending.pendingCount} project selesai belum ditagih, estimasi <b className="text-ink tabular-nums">{rupiah(pending.pendingValue)}</b>
            {pending.pendingNoValue > 0 && ` (${pending.pendingNoValue} belum ada nilainya)`}.{' '}
            <Link href="/invoice" className="inline-block py-3 -my-3 font-semibold text-brand underline underline-offset-2">Tagih di halaman Invoice</Link>
          </p>
        )}
      </section>

      <section aria-labelledby="daftar-piutang" className="card">
        <div className="px-4 sm:px-6 pt-4 pb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="daftar-piutang" className="text-lg font-bold tracking-tight text-ink">Daftar piutang</h2>
          <Segments label="Saring piutang" value={filter} onChange={f => { setFilter(f); setShowAll(false) }}
            options={[['open', `Belum lunas (${lists.open.length})`], ['late', `Lewat tenggat (${lists.late.length})`], ['paid', `Lunas (${lists.paid.length})`],
              ...(lists.draft.length ? [['draft', `Belum jadi piutang (${lists.draft.length})`]] : [])]} />
        </div>
        <div className="px-4 sm:px-6 pb-4 flex items-center gap-2">
          <input type="search" aria-label="Cari piutang" className="input min-h-[44px] flex-1" placeholder="Cari klien, project, nomor invoice, atau PO"
            value={search} onChange={e => setSearch(e.target.value)} />
          {matches.length > 0 && (
            <ExportButton onClick={() => exportCsv(`piutang-${filter}.csv`, matches.map(r => ({
              Klien: r.clientName, Project: r.financeProjectName || r.project?.name, NoInvoice: r.invoiceNumber, NoPO: r.poNumber, FakturPajak: r.taxInvoiceNumber,
              Nominal: r.amount, TanggalInvoice: ymd(r.issueDate), JatuhTempo: ymd(r.dueDate), Status: r.isVirtual ? 'Belum jadi piutang' : r.status === 'PAID' ? 'Lunas' : 'Belum lunas',
              TanggalBayar: ymd(r.paidAt), Diterima: r.paidAmount, PPh: r.pphAmount, Catatan: r.notes,
            })))} />
          )}
        </div>
        {filter === 'draft' && (
          <p className="px-4 sm:px-6 pb-4 text-sm text-gray-500">Project yang nilainya sudah ada tapi belum tercatat sebagai piutang, termasuk yang masih berjalan.</p>
        )}
        {matches.length === 0 ? (
          <p className="px-4 sm:px-6 py-6 border-t border-gray-100 text-sm text-gray-500">
            {q ? `Tidak ada piutang yang cocok dengan "${search.trim()}" di daftar ini.`
              : filter === 'late' ? 'Tidak ada tagihan yang lewat tenggat.'
              : filter === 'paid' ? 'Belum ada piutang yang lunas.'
              : filter === 'draft' ? 'Semua project bernilai sudah tercatat sebagai piutang.'
              : 'Tidak ada tagihan yang menunggu dibayar.'}
          </p>
        ) : (
          <ul>{rows.map(r => <Row key={r.id} r={r} today={today} canManage={canManage} onPay={() => setPayFor(r)} onChanged={onChanged} />)}</ul>
        )}
        {matches.length > PREVIEW && (
          <div className="px-4 sm:px-6 py-1.5 border-t border-gray-100">
            <button type="button" onClick={() => setShowAll(v => !v)} className="min-h-[44px] text-sm font-semibold text-brand hover:underline">
              {showAll ? 'Tampilkan lebih sedikit' : `Lihat ${matches.length - PREVIEW} lainnya`}
            </button>
          </div>
        )}
      </section>

      {adding && <AddDialog onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged() }} />}
      {payFor && <PayDialog receivable={payFor} onClose={() => setPayFor(null)} onSaved={() => { setPayFor(null); onChanged() }} />}
    </div>
  )
}

function dueStatus(r, today) {
  if (r.isVirtual) return null
  if (r.status === 'PAID') return { text: 'Lunas', tone: 'text-green-800', note: r.paidAt && `Dibayar ${fmtDate(r.paidAt)}` }
  if (!r.dueDate) return { text: 'Tanpa jatuh tempo', tone: 'text-gray-500', note: r.issueDate && `Terbit ${fmtDate(r.issueDate)}` }
  const n = dayDiff(today, ymd(r.dueDate))
  return {
    text: n < 0 ? `Lewat ${-n} hari` : n === 0 ? 'Jatuh tempo hari ini' : `${n} hari lagi`,
    tone: n < 0 ? 'text-red-700' : n <= SOON_DAYS ? 'text-amber-800' : 'text-ink',
    note: `Jatuh tempo ${fmtDate(r.dueDate)}`,
  }
}

function Row({ r, today, canManage, onPay, onChanged }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(null) // 'unpaid' | 'delete'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const due = dueStatus(r, today)
  const paid = r.status === 'PAID'
  const name = r.financeProjectName || r.project?.name
  const detailId = `piutang-${r.id}`

  async function run(url, method, body) {
    setBusy(true)
    setError('')
    try {
      await send(url, method, body)
      onChanged()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
    setConfirming(null)
  }

  const details = [
    ['Tanggal invoice', fmtDate(r.issueDate)], ['No. PO', r.poNumber], ['No. faktur pajak', r.taxInvoiceNumber],
    paid && r.paidAmount != null && ['Diterima', rupiah(r.paidAmount)], r.pphAmount > 0 && ['PPh dipotong klien', rupiah(r.pphAmount)],
    paid && r.paidWithoutKas && ['Kas', 'Dicatat terpisah, tidak dari sini'], ['Catatan', r.notes],
  ].filter(d => d && d[1])

  return (
    <li className="px-4 sm:px-6 py-4 border-t border-gray-100">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_11rem_10rem_13.5rem] items-start gap-x-6 gap-y-3">
        <div className="min-w-0 col-span-2 md:col-span-1">
          <p className="text-[15px] font-semibold text-ink break-words">{name || r.clientName}</p>
          {name && <p className="text-sm text-gray-500 break-words">{r.clientName}</p>}
          {r.invoiceNumber && <p className="text-xs text-gray-500 break-all mt-0.5">{r.invoiceNumber}</p>}
        </div>
        <div className="text-sm">
          {due && <><p className={`font-bold ${due.tone}`}>{due.text}</p>{due.note && <p className="text-gray-500">{due.note}</p>}</>}
        </div>
        <p className="text-base font-bold tabular-nums text-ink text-right">{rupiah(r.amount)}</p>
        <div className="col-span-2 md:col-span-1 flex gap-2 md:justify-end">
          {canManage && r.isVirtual && (
            <button type="button" disabled={busy} onClick={() => run('/api/receivables', 'POST', { projectId: r.projectId, clientName: r.clientName, amount: r.amount })}
              className="flex-1 md:flex-none min-h-[44px] px-4 rounded-xl bg-brand-100 hover:bg-brand-200 text-brand-800 text-sm font-bold whitespace-nowrap transition-colors disabled:opacity-60">
              {busy ? 'Menyimpan…' : 'Catat piutang'}
            </button>
          )}
          {canManage && !r.isVirtual && !paid && (
            <button type="button" onClick={onPay} aria-label={`Tandai lunas, ${name || r.clientName}`}
              className="flex-1 md:flex-none min-h-[44px] px-4 rounded-xl bg-brand-100 hover:bg-brand-200 text-brand-800 text-sm font-bold whitespace-nowrap transition-colors">
              Tandai lunas
            </button>
          )}
          {!r.isVirtual && (details.length > 0 || r.fileUrl || canManage) && (
            <button type="button" aria-expanded={open} aria-controls={detailId} aria-label={`Rincian ${name || r.clientName}`} onClick={() => setOpen(o => !o)}
              className="w-11 h-11 shrink-0 grid place-items-center rounded-xl border border-brand-200 text-brand-700 hover:bg-brand-50 transition-colors">
              <ChevronDownIcon className={`w-5 h-5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {open && (
        <div id={detailId} className="mt-4 pt-4 border-t border-gray-100 space-y-3">
          {details.length > 0 && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-sm">
              {details.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-gray-500">{k}</dt><dd className="font-medium text-ink break-words">{v}</dd></div>)}
            </dl>
          )}
          <div className="flex flex-wrap items-center gap-x-5 text-sm">
            {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="min-h-[44px] inline-flex items-center font-semibold text-brand hover:underline break-all">{r.fileName || 'Buka lampiran'}</a>}
            {canManage && !confirming && (
              <>
                {paid && <button type="button" onClick={() => setConfirming('unpaid')} className="min-h-[44px] font-semibold text-brand hover:underline">Batalkan lunas</button>}
                <button type="button" onClick={() => setConfirming('delete')} className="min-h-[44px] font-semibold text-red-700 hover:underline">Hapus piutang</button>
              </>
            )}
            {confirming && (
              <div className="flex flex-wrap items-center gap-2 py-1">
                <p className="text-ink">
                  {confirming === 'delete' ? 'Hapus piutang ini?' : 'Kembalikan ke belum lunas?'}
                  {paid && !r.paidWithoutKas && ' Catatan kasnya ikut terhapus.'}
                </p>
                <button type="button" disabled={busy}
                  onClick={() => (confirming === 'delete' ? run(`/api/receivables/${r.id}`, 'DELETE') : run(`/api/receivables/${r.id}`, 'PATCH', { action: 'mark_unpaid' }))}
                  className="min-h-[44px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white font-semibold transition-colors disabled:opacity-60">
                  {busy ? 'Memproses…' : confirming === 'delete' ? 'Hapus' : 'Batalkan lunas'}
                </button>
                <button type="button" onClick={() => setConfirming(null)} className="btn-secondary min-h-[44px]">Tidak jadi</button>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

function PayDialog({ receivable: r, onClose, onSaved }) {
  const [paidAt, setPaidAt] = useState(todayYmd())
  const [paidAmount, setPaidAmount] = useState(String(Math.round(r.amount)))
  const [pphAmount, setPphAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await send(`/api/receivables/${r.id}`, 'PATCH', { action: 'mark_paid', paidAmount, pphAmount: pphAmount || '0', paidAt })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Tandai lunas" subtitle={[r.clientName, r.invoiceNumber].filter(Boolean).join(', ')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Tanggal pembayaran" required>
          {p => <input {...p} type="date" className="input min-h-[44px]" value={paidAt} onChange={e => setPaidAt(e.target.value)} />}
        </Field>
        <MoneyField label="Nominal diterima (Rp)" required value={paidAmount} onChange={setPaidAmount} hint={`Nilai invoice ${rupiah(r.amount)}. Tercatat sebagai Kas Masuk.`} />
        <MoneyField label="PPh dipotong klien (Rp)" value={pphAmount} onChange={setPphAmount} hint="Kosongkan kalau tidak ada potongan. Tercatat sebagai Kas Keluar." />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={saving} className="btn-primary min-h-[44px] flex-1">{saving ? 'Menyimpan…' : 'Simpan dan catat ke kas'}</button>
          <button type="button" onClick={onClose} className="btn-secondary min-h-[44px]">Batal</button>
        </div>
      </form>
    </Dialog>
  )
}

function AddDialog({ onClose, onSaved }) {
  const [f, setF] = useState({ client: null, financeProjectName: '', invoiceNumber: '', poNumber: '', taxInvoiceNumber: '', amount: '', issueDate: '', dueDate: '', notes: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setF(cur => ({ ...cur, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    if (!f.client?.id) return setError('Pilih klien dari daftar.')
    setSaving(true)
    setError('')
    const { client, ...rest } = f
    try {
      await send('/api/receivables', 'POST', { ...rest, clientId: client.id, clientName: client.name })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }
  const text = (key, label, props = {}) => (
    <Field label={label} className={props.className}>
      {p => <input {...p} type={props.type || 'text'} placeholder={props.placeholder} className="input min-h-[44px]" value={f[key]} onChange={e => set(key, e.target.value)} />}
    </Field>
  )

  return (
    <Dialog title="Tambah piutang" subtitle="Untuk tagihan yang invoicenya dibuat di luar aplikasi." onClose={onClose} wide>
      <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <ClientPicker label="Klien *" value={f.client} onChange={c => set('client', { id: c.id, name: c.name })} />
        </div>
        {text('financeProjectName', 'Nama project di invoice', { className: 'sm:col-span-2' })}
        <MoneyField label="Nominal (Rp)" required value={f.amount} onChange={v => set('amount', v)} />
        {text('invoiceNumber', 'No. invoice', { placeholder: 'WTM/EVENT/INV/2026/021' })}
        {text('issueDate', 'Tanggal invoice', { type: 'date' })}
        {text('dueDate', 'Jatuh tempo', { type: 'date' })}
        {text('poNumber', 'No. PO klien')}
        {text('taxInvoiceNumber', 'No. faktur pajak')}
        {text('notes', 'Catatan', { className: 'sm:col-span-2' })}
        {error && <p role="alert" className="sm:col-span-2 text-sm text-red-700">{error}</p>}
        <div className="sm:col-span-2 flex gap-2">
          <button type="submit" disabled={saving} className="btn-primary min-h-[44px] flex-1 sm:flex-none">{saving ? 'Menyimpan…' : 'Simpan piutang'}</button>
          <button type="button" onClick={onClose} className="btn-secondary min-h-[44px]">Batal</button>
        </div>
      </form>
    </Dialog>
  )
}
