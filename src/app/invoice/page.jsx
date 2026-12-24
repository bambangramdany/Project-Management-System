'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeftIcon, ChevronDownIcon } from '@heroicons/react/24/outline'
import Navbar from '@/components/Navbar'
import InvoiceTracking from '@/components/InvoiceTracking'
import LoadError from '@/components/LoadError'
import DialogKeyboard from '@/components/DialogKeyboard'

const fmt = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('id-ID', { dateStyle: 'medium' }) : '-'

const STATUS_META = {
  DRAFT:     { label: 'Draft',      color: 'bg-gray-100 text-gray-600' },
  ISSUED:    { label: 'Issued',     color: 'bg-blue-100 text-blue-700' },
  PAID:      { label: 'Lunas ✓',   color: 'bg-green-100 text-green-700' },
  CANCELLED: { label: 'Cancelled',  color: 'bg-red-100 text-red-600' },
}

/** Bar perbandingan nilai + angkanya. Item pertama tampil paling besar. */
function InvoiceSummary({ items }) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value || 0), 0)
  return (
    <section aria-label="Ringkasan tagihan" className="space-y-4">
      <div className="flex gap-[3px] h-3.5 rounded overflow-hidden bg-brand-100" aria-hidden="true">
        {total > 0 && items.filter(i => i.value > 0).map(i => (
          <div key={i.label} className={`${i.color} min-w-[4px] basis-0`} style={{ flexGrow: i.value / total * 100 }} />
        ))}
      </div>
      <dl className={`grid grid-cols-2 gap-x-6 gap-y-5 ${items.length === 3 ? 'md:grid-cols-[2fr_1.2fr_1.2fr]' : 'md:grid-cols-[2fr_1.2fr]'}`}>
        {items.map((i, n) => (
          <div key={i.label} className={n === 0 ? 'col-span-2 md:col-span-1' : 'min-w-0'}>
            <dt className="flex items-center gap-2 text-sm font-semibold text-ink"><span className={`w-2.5 h-2.5 rounded-[3px] shrink-0 ${i.color}`} aria-hidden="true" />{i.label}</dt>
            <dd className={`tabular-nums text-ink ${n === 0 ? 'text-[clamp(1.75rem,8.5vw,2.375rem)] leading-tight font-extrabold tracking-tight' : 'text-lg sm:text-[22px] leading-8 font-bold tracking-tight'}`}>{fmt(i.value)}</dd>
            {i.note && <dd className="text-sm text-gray-500">{i.note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

function Disclosure({ title, count, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section>
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}
          className="w-full min-h-[56px] flex items-center justify-between gap-4 text-left text-[15px] font-semibold text-ink hover:text-brand">
          <span>{title}{count != null && ` (${count})`}</span>
          <ChevronDownIcon className={`w-5 h-5 shrink-0 text-brand transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      {open && <div className="pb-6">{children}</div>}
    </section>
  )
}

export default function InvoiceListPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading]   = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [filter, setFilter]     = useState('all')
  const [queue, setQueue]       = useState([])
  const [queueLoading, setQueueLoading] = useState(true)
  const [markModal, setMarkModal] = useState(null) // { quotationId, eventName, clientName, totalAmount }
  const [markForm, setMarkForm]   = useState({ issueDate: new Date().toISOString().slice(0, 10), dueDate: '' })
  const [marking, setMarking]     = useState(false)
  const [trackKey, setTrackKey]   = useState(0)   // muat ulang Tracking Invoice
  const [queueKey, setQueueKey]   = useState(0)   // muat ulang Antrian Invoice

  useEffect(() => { if (status === 'unauthenticated') router.push('/login') }, [status])

  const load = () => {
    setLoading(true)
    setLoadError(false)
    const q = filter !== 'all' ? `?status=${filter}` : ''
    fetch(`/api/invoices${q}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(d => setInvoices(d.invoices || []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }

  useEffect(() => { if (status === 'authenticated') load() }, [status, filter])

  // Ringkasan dari data piutang (sama dengan halaman Piutang) + estimasi belum ditagih
  const [sumRec, setSumRec] = useState(undefined) // undefined = memuat, null = tidak punya akses / gagal
  const [sumPending, setSumPending] = useState(null)
  useEffect(() => {
    if (status !== 'authenticated') return
    const get = (url) => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null)
    Promise.all([get('/api/receivables?summary=1'), get('/api/invoice-tracking?summary=1')]).then(([rec, track]) => {
      setSumRec(rec)
      setSumPending(track?.summary || null)
    })
  }, [status, trackKey])

  useEffect(() => {
    if (status !== 'authenticated') return
    const canSeeQueue = ['OWNER', 'FINANCE', 'FINANCE_STAFF', 'DIRECTOR'].includes(session?.user?.role)
    if (!canSeeQueue) { setQueueLoading(false); return }
    fetch('/api/invoices/queue').then(r => r.ok ? r.json() : { quotations: [] }).then(d => {
      setQueue(d.quotations || [])
      setQueueLoading(false)
    })
  }, [status, session, queueKey])

  const submitQuickIssue = async () => {
    if (!markModal) return
    setMarking(true)
    const res = await fetch('/api/invoices/quick-issue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quotationId: markModal.quotationId, issueDate: markForm.issueDate, dueDate: markForm.dueDate || null }),
    })
    setMarking(false)
    if (res.ok) {
      setMarkModal(null)
      setQueue(q => q.filter(x => x.id !== markModal.quotationId))
      load()
      setTrackKey(k => k + 1)
    }
  }

  const totalIssued = invoices.filter(i => ['ISSUED','PAID'].includes(i.status)).reduce((s,i) => s + i.totalAmount, 0)
  const totalPaid   = invoices.filter(i => i.status === 'PAID').reduce((s,i) => s + i.totalAmount, 0)

  const canTrack = ['OWNER','FINANCE','FINANCE_STAFF','DIRECTOR'].includes(session?.user?.role)

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-8 sm:py-8 space-y-6">

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1">
            <Link href="/dashboard" aria-label="Kembali ke Dashboard" className="-ml-3 w-11 h-11 grid place-items-center rounded-xl text-gray-500 hover:text-ink hover:bg-brand-50">
              <ArrowLeftIcon className="w-5 h-5" aria-hidden="true" />
            </Link>
            <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-ink">Invoice</h1>
          </div>
          {canTrack && (
            <Link href="/invoice/bulk-create" className="btn-secondary min-h-[44px] inline-flex items-center">
              Generate Invoice Massal
            </Link>
          )}
        </div>

        {/* Ringkasan dari data piutang (sama dengan halaman Piutang) */}
        {sumRec === undefined ? (
          <p className="text-sm text-gray-500 min-h-[132px]">Memuat ringkasan…</p>
        ) : sumRec ? (
          <InvoiceSummary items={[
            sumPending && {
              label: 'Belum ditagih', value: sumPending.pendingValue, color: 'bg-brand',
              note: <>Estimasi dari {sumPending.pendingCount} project selesai.{sumPending.pendingNoValue > 0 && <> <span className="font-semibold text-amber-800">{sumPending.pendingNoValue} belum ada nilainya.</span></>}</>,
            },
            { label: 'Menunggu dibayar', value: sumRec.totalUnpaid, color: 'bg-amber-600', note: `${sumRec.unpaidCount} invoice` },
            { label: 'Sudah dibayar', value: sumRec.totalPaid, color: 'bg-green-700', note: `${sumRec.paidCount} invoice` },
          ].filter(Boolean)} />
        ) : (
          <InvoiceSummary items={[
            { label: 'Belum dibayar', value: totalIssued - totalPaid, color: 'bg-amber-600', note: `Dari total ditagihkan ${fmt(totalIssued)}` },
            { label: 'Sudah dibayar', value: totalPaid, color: 'bg-green-700' },
          ]} />
        )}

        {/* Tracking Invoice: dilihat direksi, diisi Finance */}
        {canTrack && <InvoiceTracking refreshKey={trackKey} onChanged={() => { load(); setQueueKey(k => k + 1) }} />}

        <div className="border-t border-gray-300 divide-y divide-gray-300 border-b">
          {canTrack && (
            <Disclosure title="Antrian invoice dari quotation WON" count={queueLoading ? null : queue.length}>
              <p className="text-sm text-gray-500 mb-3">Quotation WON yang tanggal pelaksanaannya sudah lewat dan belum ada invoice terkirim.</p>
              <div className="card">
            {queueLoading && <p className="text-sm text-gray-400 px-5 py-4">Memuat...</p>}
            {!queueLoading && queue.length === 0 && (
              <p className="text-sm text-gray-400 px-5 py-4">Tidak ada antrian, semua sudah terkirim ✓</p>
            )}
            {!queueLoading && queue.length > 0 && (
              <div className="divide-y divide-gray-100">
                {queue.map(q => (
                  <div key={q.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-800 truncate">{q.eventName}</p>
                      <p className="text-sm text-gray-500">{q.clientName}</p>
                      <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                        <span className="text-xs text-gray-400 font-mono">{q.quotationNumber}</span>
                        {q.execDate && <span className="text-xs text-amber-600">Selesai: {fmtDate(q.execDate)}</span>}
                        {q.draftInvoiceNumber && <span className="text-xs text-blue-500">Draft: {q.draftInvoiceNumber}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <p className="text-sm font-semibold text-gray-900 text-right">{fmt(q.totalAmount)}</p>
                      <button
                        onClick={() => { setMarkModal({ quotationId: q.id, eventName: q.eventName, clientName: q.clientName, totalAmount: q.totalAmount }); setMarkForm({ issueDate: new Date().toISOString().slice(0,10), dueDate: '' }) }}
                        className="text-xs px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium whitespace-nowrap"
                      >
                        ✓ Tandai Terkirim
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
              </div>
            </Disclosure>
          )}
          {/* Tanpa akses tracking, daftar ini isi utama halaman, jadi langsung terbuka */}
          {status === 'authenticated' && (
            <Disclosure title="Semua dokumen invoice" defaultOpen={!canTrack}>
              <div className="space-y-3">
        <div className="flex gap-2 flex-wrap">
          {['all','DRAFT','ISSUED','PAID','CANCELLED'].map(s => (
            <button key={s} onClick={() => setFilter(s)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium transition-colors ${
                filter === s ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
              }`}>
              {s === 'all' ? 'Semua' : STATUS_META[s]?.label || s}
            </button>
          ))}
        </div>

        <div className="card divide-y divide-gray-100">
          {loading && <div className="py-10 text-center text-sm text-gray-400">Memuat invoice...</div>}
          {!loading && loadError && <LoadError what="daftar invoice" onRetry={load} />}
          {!loading && !loadError && invoices.length === 0 && (
            <div className="py-10 text-center text-sm text-gray-400">Belum ada invoice</div>
          )}
          {!loading && invoices.map(inv => {
            const st = STATUS_META[inv.status] || STATUS_META.DRAFT
            const rec = inv.receivables?.[0]
            return (
              <Link key={inv.id} href={`/invoice/${inv.id}`}
                className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-gray-50 transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs text-gray-400">{inv.invoiceNumber}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${st.color}`}>{st.label}</span>
                    {inv.isDP && <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700">DP</span>}
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">{inv.mode}</span>
                  </div>
                  <p className="font-medium text-gray-800 mt-0.5">{inv.financeEventName || inv.quotation?.eventName}</p>
                  <p className="text-sm text-gray-500">{inv.financeClientName || inv.quotation?.clientName}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {inv.issueDate ? new Date(inv.issueDate).toLocaleDateString('id-ID',{dateStyle:'medium'}) : 'Belum diterbitkan'}
                    {inv.dueDate && ` · Due: ${new Date(inv.dueDate).toLocaleDateString('id-ID',{dateStyle:'medium'})}`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-gray-900">{fmt(inv.totalAmount)}</p>
                  {rec?.status === 'PAID'
                    ? <p className="text-xs text-green-600 mt-0.5">✓ Lunas {fmt(rec.paidAmount)}</p>
                    : rec && <p className="text-xs text-amber-600 mt-0.5">Belum bayar</p>
                  }
                </div>
              </Link>
            )
          })}
        </div>
              </div>
            </Disclosure>
          )}
          {canTrack && (
            <Disclosure title="Cara mengisi">
              <ul className="max-w-[68ch] space-y-2 text-sm text-gray-700">
                <li>Klik tanggal di <strong>Tracking invoice</strong>, pilih tanggalnya, langsung tersimpan.</li>
                <li>Project yang belum punya invoice: klik <strong>Catat invoice</strong>, lalu project masuk ke Tracking invoice.</li>
                <li>Sudah ditagih atau dibayar di luar aplikasi: buka tombol titik tiga, pilih <strong>Sudah ditagih di luar aplikasi</strong>, lalu isi nilai dan tanggal invoicenya agar masuk piutang. Yang sudah lunas tidak dicatat ulang ke Kas Masuk, kecuali dicentang.</li>
              </ul>
            </Disclosure>
          )}
        </div>

        {markModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onClick={() => setMarkModal(null)}>
            <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full space-y-4" onClick={e => e.stopPropagation()}>
              <DialogKeyboard onClose={() => setMarkModal(null)} />
              <div>
                <p className="font-semibold text-gray-800">Tandai Invoice Terkirim</p>
                <p className="text-sm text-gray-500 mt-1">{markModal.eventName} · {markModal.clientName}</p>
                <p className="text-sm font-bold text-gray-900 mt-0.5">{fmt(markModal.totalAmount)}</p>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Tanggal Diterbitkan</label>
                  <input aria-label="Tanggal Diterbitkan" type="date" className="input w-full" value={markForm.issueDate} onChange={e => setMarkForm(f => ({ ...f, issueDate: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Jatuh Tempo (opsional)</label>
                  <input aria-label="Jatuh Tempo (opsional)" type="date" className="input w-full" value={markForm.dueDate} onChange={e => setMarkForm(f => ({ ...f, dueDate: e.target.value }))} />
                </div>
              </div>
              <p className="text-xs text-gray-400">Invoice akan dibuat otomatis dengan status <strong>Issued</strong> dan tercatat sebagai piutang.</p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setMarkModal(null)} className="text-sm px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Batal</button>
                <button onClick={submitQuickIssue} disabled={marking || !markForm.issueDate} className="text-sm px-4 py-2 rounded-lg bg-emerald-700 text-white font-medium hover:bg-emerald-800 disabled:opacity-50">
                  {marking ? 'Menyimpan...' : 'Simpan & Tandai Terkirim'}
                </button>
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  )
}
