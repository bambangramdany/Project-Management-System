'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import QuotationForm from '@/components/QuotationForm'
import CreateInvoiceModal from '@/components/CreateInvoiceModal'
import PDFPreviewModal from '@/components/PDFPreviewModal'
import DialogKeyboard from '@/components/DialogKeyboard'
import LoadError from '@/components/LoadError'
import { projectLabel } from '@/lib/projectLabel'
import { isQuotationPreviewUser } from '@/lib/quotationPreview'

const fmt = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')

const STATUS_META = {
  DRAFT:            { label: 'Draft',             color: 'bg-gray-100 text-gray-600', next: 'submit' },
  PENDING_WULAN:    { label: 'Menunggu Wulan',    color: 'bg-yellow-100 text-yellow-700' },
  PENDING_DIRECTOR: { label: 'Menunggu Direktur', color: 'bg-orange-100 text-orange-700' },
  APPROVED:         { label: 'Approved ✓',        color: 'bg-blue-100 text-blue-700' },
  WON:              { label: 'Won ✓',             color: 'bg-green-100 text-green-700' },
  LOST:             { label: 'Lost',              color: 'bg-red-100 text-red-600' },
  CANCELLED:        { label: 'Cancelled',          color: 'bg-gray-100 text-gray-400' },
}

function canManage(user) {
  return ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER'].includes(user?.role)
}
// Approve tahap Wulan: OWNER, Finance/HRGA Director, atau Wulan sendiri (Senior PM)
const WULAN_EMAIL = 'wulan@watermark.co.id'
function canApproveWulan(user) {
  return user?.role === 'OWNER'
    || (user?.role === 'DIRECTOR' && user?.divisi === 'FINANCE_HRGA')
    || user?.email === WULAN_EMAIL
}
// Approve tahap Direktur: OWNER atau semua DIRECTOR
function canApproveDirector(user) {
  return ['OWNER', 'DIRECTOR'].includes(user?.role)
}

function calcTotals(q) {
  let base = 0, agencyBase = 0, hppTotal = 0, hppFilled = 0, titipanTotal = 0, itemCount = 0
  for (const sec of q.sections || []) {
    for (const item of sec.items || []) {
      const titipan = item.titipanKlien ?? 0
      // effective subtotal = base rate subtotal + titipan (titipan lebur ke harga jual)
      const effectiveSub = (item.subtotal || 0) + titipan
      base += effectiveSub
      if (item.includeAgencyFee) agencyBase += effectiveSub
      if (item.rate !== null) {
        itemCount++
        // HPP efektif = modal + titipan (WTM keluarkan cash untuk titipan)
        if (item.hppSubtotal != null) { hppTotal += item.hppSubtotal + titipan; hppFilled++ }
        if (item.titipanKlien != null) titipanTotal += item.titipanKlien
      }
    }
  }
  const agencyFeeAmt = agencyBase * ((q.agencyFeePercent || 0) / 100)
  const ppn = q.includesPpn ? (base + agencyFeeAmt) * ((q.ppnPercent || 11) / 100) : 0
  const grand = base + agencyFeeAmt + ppn
  // margin = Grand Total - HPP efektif (titipan sudah netral di kedua sisi)
  const grossMargin = hppFilled > 0 ? grand - hppTotal : null
  const marginPct   = grossMargin != null && grand > 0 ? (grossMargin / grand) * 100 : null
  return { base, agencyFeeAmt, ppn, grand, hppTotal, hppFilled, titipanTotal, itemCount, grossMargin, marginPct }
}

export default function QuotationDetailPage() {
  const { data: session, status } = useSession()
  const { id } = useParams()
  const router = useRouter()

  const [q, setQ]         = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState(false)
  const [acting,  setActing]  = useState(false)
  const [showInvoiceModal, setShowInvoiceModal] = useState(false)
  const [showPreview,      setShowPreview]      = useState(false)
  const [editingSig,       setEditingSig]       = useState(false)
  const [sigForm,          setSigForm]          = useState({})
  const [users,            setUsers]            = useState([])
  const [uploadingPdf,     setUploadingPdf]     = useState(false)
  const [showDuplicate,    setShowDuplicate]    = useState(false)
  const [dupProjects,      setDupProjects]      = useState([])
  const [dupProjectId,     setDupProjectId]     = useState('')
  const [duplicating,      setDuplicating]      = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status])

  const load = () => {
    setLoading(true)
    setLoadError(false)
    fetch(`/api/quotations/${id}`)
      .then(r => r.json())
      .then(d => setQ(d))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }

  useEffect(() => { if (id && status === 'authenticated') load() }, [id, status])
  // Dari Tracking Invoice: /quotation/{id}?buatInvoice=1 → langsung buka form Buat Invoice
  const [autoInvoice, setAutoInvoice] = useState(false)
  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('buatInvoice') === '1') setAutoInvoice(true)
  }, [])
  useEffect(() => {
    if (autoInvoice && q?.status === 'WON') { if (!q.billedVia) setShowInvoiceModal(true); setAutoInvoice(false) }
  }, [autoInvoice, q])
  useEffect(() => {
    if (status === 'authenticated') {
      fetch('/api/team').then(r => r.json()).then(d => setUsers(Array.isArray(d) ? d : (d.users || [])))
    }
  }, [status])

  async function saveSig() {
    setActing(true)
    const res = await fetch(`/api/quotations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_sig', ...sigForm }),
    })
    setActing(false)
    if (res.ok) { setEditingSig(false); load() }
    else { const d = await res.json().catch(()=>({})); alert(d.error || 'Gagal') }
  }

  async function action(actionName, extra = {}) {
    setActing(true)
    const res = await fetch(`/api/quotations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: actionName, ...extra }),
    })
    setActing(false)
    if (res.ok) load()
    else {
      const d = await res.json().catch(() => ({}))
      alert(d.error || 'Gagal')
    }
  }

  async function openDuplicate() {
    try {
      const res = await fetch('/api/projects?light=true')
      const data = await res.json()
      setDupProjects(Array.isArray(data) ? data : [])
    } catch {
      setDupProjects([])
    }
    setDupProjectId(q?.projectId || '')
    setShowDuplicate(true)
  }

  async function doDuplicate() {
    setDuplicating(true)
    const res = await fetch(`/api/quotations/${id}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: dupProjectId || null }),
    })
    setDuplicating(false)
    if (res.ok) {
      const newQ = await res.json()
      setShowDuplicate(false)
      router.push(`/quotation/${newQ.id}`)
    } else {
      const d = await res.json().catch(() => ({}))
      alert(d.error || 'Gagal menduplikasi quotation')
    }
  }

  async function deleteQ() {
    if (!confirm('Hapus quotation ini?')) return
    const res = await fetch(`/api/quotations/${id}`, { method: 'DELETE' })
    if (res.ok) router.push(isQuotationPreviewUser(session?.user) ? '/quotation' : q?.projectId ? `/projects/${q.projectId}` : '/invoice')
    else {
      const d = await res.json().catch(() => ({}))
      alert(d.error || 'Gagal menghapus')
    }
  }

  async function uploadSignedPdf(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.type !== 'application/pdf') { alert('Hanya file PDF yang diperbolehkan'); return }
    setUploadingPdf(true)
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch(`/api/quotations/${id}/signed-pdf`, { method: 'POST', body: fd })
    setUploadingPdf(false)
    if (res.ok) load()
    else { const d = await res.json().catch(() => ({})); alert(d.error || 'Gagal upload') }
    e.target.value = ''
  }

  async function deleteSignedPdf() {
    if (!confirm('Hapus dokumen bertandatangan ini?')) return
    await fetch(`/api/quotations/${id}/signed-pdf`, { method: 'DELETE' })
    load()
  }

  if (loading || status !== 'authenticated') {
    return (
      <div className="min-h-screen bg-surface">
        <Navbar />
        <div className="flex items-center justify-center py-24 text-gray-400 text-sm">Memuat...</div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-surface">
        <Navbar />
        <div className="max-w-3xl mx-auto px-4 py-12"><div className="card"><LoadError what="quotation" onRetry={load} /></div></div>
      </div>
    )
  }

  if (!q || q.error) {
    return (
      <div className="min-h-screen bg-surface">
        <Navbar />
        <div className="max-w-3xl mx-auto px-4 py-12 text-center text-gray-500">
          Quotation tidak ditemukan. <Link href={isQuotationPreviewUser(session?.user) ? '/quotation' : '/invoice'} className="text-brand underline">Kembali</Link>
        </div>
      </div>
    )
  }

  if (editing && q.status === 'DRAFT' && isQuotationPreviewUser(session?.user)) {
    return (
      <QuotationForm
        initial={q}
        onSaved={() => { setEditing(false); load() }}
        onCancel={() => setEditing(false)}
      />
    )
  }

  const st = STATUS_META[q.status] || STATUS_META.DRAFT
  const totals = calcTotals(q)
  const user = session?.user
  const preview = isQuotationPreviewUser(user)
  const canSeeHpp = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'FINANCE', 'FINANCE_STAFF'].includes(user?.role)

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Link href={preview ? '/quotation' : q.projectId ? `/projects/${q.projectId}` : '/invoice'} aria-label="Kembali" className="text-gray-400 hover:text-gray-600 mt-1">←</Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-sm text-gray-500">{q.quotationNumber}</span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${st.color}`}>{st.label}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">{q.division === 'PH' ? 'PH' : 'EO'}</span>
                {q.company === 'AKB' && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold" title="Diterbitkan atas nama PT Aliansi Kreatif Berinovasi">AKB</span>}
              </div>
              <h1 className="text-xl font-bold text-gray-900 mt-0.5">{q.eventName}</h1>
              <p className="text-sm text-gray-600">{q.clientName}</p>

              {q.parent && (
                <Link href={`/quotation/${q.parent.id}`}
                  className="inline-flex items-center gap-1 mt-1 text-xs text-brand-600 hover:underline">
                  ↑ Sub dari: <span className="font-mono">{q.parent.quotationNumber}</span> · {q.parent.eventName}
                </Link>
              )}
              {q.subQuotations?.length > 0 && (
                <div className="mt-1 space-y-0.5">
                  {q.subQuotations.map(sub => (
                    <Link key={sub.id} href={`/quotation/${sub.id}`}
                      className="flex items-center gap-1 text-xs text-brand-600 hover:underline">
                      ↳ <span className="font-mono">{sub.quotationNumber}</span>
                      {sub.location && ` · ${sub.location}`}
                      {sub.eventDate && ` · ${sub.eventDate}`}
                      <span className={`ml-1 px-1.5 py-0 rounded-full text-xs font-medium ${(STATUS_META[sub.status] || STATUS_META.DRAFT).color}`}>
                        {(STATUS_META[sub.status] || STATUS_META.DRAFT).label}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            {/* PDF actions — always visible */}
            <button
              onClick={() => setShowPreview(true)}
              className="btn-secondary text-sm flex items-center gap-1.5"
            >
              Preview PDF
            </button>
            <a
              href={`/api/quotations/${q.id}/pdf`}
              download
              className="btn-secondary text-sm flex items-center gap-1.5"
            >
              ⬇ Download PDF
            </a>
            {/* Draft internal PDF — hanya untuk role yang bisa lihat HPP */}
            {canSeeHpp && (
              <a
                href={`/api/quotations/${q.id}/pdf?draft=1`}
                download
                title="Download PDF versi draft untuk review internal (berisi HPP & titipan)"
                className="text-sm flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
              >
                Draft Internal
              </a>
            )}

            {/* Duplikasi — selalu tersedia untuk semua status */}
            {preview && canManage(user) && (
              <button onClick={openDuplicate} className="btn-secondary text-sm flex items-center gap-1.5">
                Duplikasi
              </button>
            )}

            {q.status === 'DRAFT' && canManage(user) && (
              <>
                {preview && <button onClick={() => setEditing(true)} className="btn-secondary text-sm">Edit</button>}
                <button onClick={() => action('submit')} disabled={acting} className="btn-primary text-sm">
                  {q.division === 'PH' ? 'Ajukan ke Guna' : 'Ajukan ke Wulan'}
                </button>
              </>
            )}
            {/* Tombol revisi — semua PM/Producer bisa kembalikan ke Draft dari status apapun (kecuali terminal) */}
            {['PENDING_WULAN', 'PENDING_DIRECTOR', 'APPROVED'].includes(q.status) && canManage(user) && (
              <button onClick={() => {
                if (!confirm(preview
                  ? 'Kembalikan quotation ini ke Draft untuk direvisi? Notifikasi akan dikirim ke Senior PM dan Direktur.'
                  : 'Kembalikan quotation ini ke Draft? Isinya tidak bisa diedit lagi di aplikasi. Notifikasi akan dikirim ke Senior PM dan Direktur.')) return
                action('revert_to_draft')
              }} disabled={acting} className="btn-secondary text-sm">{preview ? '↩ Revisi' : '↩ Kembalikan ke Draft'}</button>
            )}
            {preview && q.status === 'WON' && canManage(user) && (
              <button onClick={() => {
                if (!confirm('Kembalikan quotation WON ke Draft? Forecast Budget tidak berubah. Notifikasi akan dikirim ke Senior PM dan Direktur.')) return
                action('revert_to_draft')
              }} disabled={acting} className="btn-secondary text-sm">↩ Revisi</button>
            )}
            {q.status === 'PENDING_WULAN' && canApproveWulan(user) && (
              <button onClick={() => action('approve_wulan')} disabled={acting} className="btn-primary text-sm">
                ✓ Checked · Wulan
              </button>
            )}
            {q.status === 'PENDING_DIRECTOR' && canApproveDirector(user) && (
              <button onClick={() => action('approve_director')} disabled={acting} className="btn-primary text-sm">
                ✓ Approved · {q.division === 'PH' ? 'Guna' : 'David'}
              </button>
            )}
            {q.status === 'APPROVED' && canApproveDirector(user) && (
              <>
                <button onClick={() => action('mark_lost')} disabled={acting} className="text-sm px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
                  ✗ Lost
                </button>
                <button onClick={() => action('mark_won')} disabled={acting} className="btn-primary text-sm bg-green-600 hover:bg-green-700">
                  Won
                </button>
              </>
            )}
            {q.status === 'WON' && q.billedVia && (
              <span className="text-xs px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-100">
                {q.billedVia.kind === 'invoice'
                  ? `Sudah digabung ke invoice ${q.billedVia.invoiceNumber}${q.billedVia.status === 'DRAFT' ? ' (draft)' : ''}`
                  : `Sudah ditagih di luar aplikasi${q.billedVia.invoiceNumber ? ` (${q.billedVia.invoiceNumber})` : ''}`}
              </span>
            )}
            {q.status === 'WON' && !q.billedVia && (canManage(user) || ['FINANCE','FINANCE_STAFF'].includes(user?.role)) && (
              <button onClick={() => setShowInvoiceModal(true)}
                className="btn-primary text-sm bg-emerald-600 hover:bg-emerald-700">
                Buat Invoice
              </button>
            )}
            {['DRAFT', 'LOST', 'CANCELLED'].includes(q.status) && canManage(user) && (
              <button onClick={deleteQ} className="text-xs text-red-600 hover:text-red-600 ml-2">Hapus</button>
            )}
            {/* Upload Dokumen Bertandatangan — hanya setelah APPROVED atau WON */}
            {['APPROVED', 'WON'].includes(q.status) && canManage(user) && (
              <div className="flex items-center gap-2">
                {q.signedPdfUrl ? (
                  <>
                    <a href={q.signedPdfUrl} target="_blank" rel="noreferrer"
                      className="text-xs text-brand-600 hover:underline max-w-[9rem] truncate" title={q.signedPdfName}>
                      {q.signedPdfName || 'Dok. Bertandatangan'}
                    </a>
                    <label className="cursor-pointer text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50">
                      {uploadingPdf ? 'Upload...' : 'Ganti'}
                      <input type="file" accept="application/pdf" className="hidden" onChange={uploadSignedPdf} />
                    </label>
                    <button aria-label="Hapus" onClick={deleteSignedPdf} className="text-xs text-red-600 hover:text-red-600">✕</button>
                  </>
                ) : (
                  <label className="cursor-pointer text-sm px-3 py-1.5 rounded-lg border border-brand-300 text-brand-600 hover:bg-brand-50 flex items-center gap-1.5">
                    {uploadingPdf ? 'Mengunggah...' : 'Upload Dok. TTD'}
                    <input type="file" accept="application/pdf" className="hidden" onChange={uploadSignedPdf} />
                  </label>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="card p-4 space-y-2">
            <p className="text-xs text-gray-400 font-medium">Info Event</p>
            {q.eventDate && <div className="text-sm"><span className="text-gray-500">Tanggal:</span> <span className="font-medium">{q.eventDate}</span></div>}
            {q.venue     && <div className="text-sm"><span className="text-gray-500">Venue:</span> <span className="font-medium">{q.venue}</span></div>}
            {q.location  && <div className="text-sm"><span className="text-gray-500">Lokasi:</span> <span className="font-medium">{q.location}</span></div>}
          </div>
          <div className="card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs text-gray-400 font-medium">Tanda Tangan Dokumen</p>
              {canManage(user) && !editingSig && (
                <button onClick={() => {
                  setSigForm({
                    picQuotationId: q.picQuotationId || '',
                    approver1Id:    q.approver1Id    || '',
                  })
                  setEditingSig(true)
                }} className="text-xs text-brand hover:underline">Edit</button>
              )}
              {editingSig && (
                <div className="flex gap-2">
                  <button onClick={saveSig} disabled={acting} className="text-xs text-white bg-brand px-2 py-0.5 rounded hover:opacity-90">Simpan</button>
                  <button onClick={() => setEditingSig(false)} className="text-xs text-gray-400 hover:text-gray-600">Batal</button>
                </div>
              )}
            </div>

            {editingSig ? (
              <div className="space-y-2 pt-1">
                {[
                  { label: 'Prepared by', key: 'picQuotationId' },
                  { label: 'Approved by', key: 'approver1Id' },
                ].map(({ label, key }) => (
                  <div key={key} className="flex items-center gap-2">
                    <span className="text-xs text-gray-500 w-28 shrink-0">{label}:</span>
                    <select
                      className="select text-xs py-1 flex-1"
                      value={sigForm[key] || ''}
                      onChange={e => setSigForm(f => ({ ...f, [key]: e.target.value }))}
                    >
                      <option value="">tidak diisi</option>
                      {users.filter(u => ['OWNER','DIRECTOR','PROJECT_MANAGER','PRODUCER','FINANCE','FINANCE_STAFF'].includes(u.role)).map(u => (
                        <option key={u.id} value={u.id}>{u.name} ({u.jobTitle || u.role})</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {q.picQuotation && <div className="text-sm"><span className="text-gray-500">Prepared by:</span> <span className="font-medium">{q.picQuotation.name}</span></div>}
                {q.approver1    && <div className="text-sm"><span className="text-gray-500">Approved by:</span> <span className="font-medium">{q.approver1.name}</span></div>}
                {!q.picQuotation && !q.approver1 && (
                  <p className="text-xs text-amber-500">Belum diisi, klik Edit untuk menentukan siapa yang prepared dan approve.</p>
                )}
              </>
            )}
            <div className="text-xs text-gray-400 pt-1">Dibuat oleh {q.createdBy?.name}</div>
          </div>
        </div>

        <div className="card divide-y divide-gray-100">
          <div className="px-5 py-3 bg-gray-50">
            <p className="text-sm font-semibold text-gray-700">Rincian Budget</p>
          </div>
          {(q.sections || []).map(sec => (
            <div key={sec.id}>
              <div className="px-5 py-2.5 bg-brand-50/50">
                <span className="text-sm font-bold text-brand-700">{sec.letter}. {sec.name}</span>
              </div>
              <div className="overflow-x-auto">
                <div className={canSeeHpp ? 'min-w-[880px]' : 'min-w-[640px]'}>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-gray-400 border-b border-gray-100">
                        <th className="px-5 py-2 text-left w-6">#</th>
                        <th className="px-2 py-2 text-left">Item</th>
                        <th className="px-2 py-2 text-right w-28 hidden md:table-cell">Rate</th>
                        <th className="px-2 py-2 text-center w-20">Unit</th>
                        <th className="px-2 py-2 text-center w-14">Qty</th>
                        <th className="px-2 py-2 text-center w-14 hidden md:table-cell">Days</th>
                        <th className="px-5 py-2 text-right w-36">Subtotal</th>
                        {canSeeHpp && <th className="px-2 py-2 text-right w-28 text-rose-600">HPP </th>}
                        {canSeeHpp && <th className="px-2 py-2 text-right w-28 text-amber-500">Titipan </th>}
                      </tr>
                    </thead>
                    <tbody>
                      {(sec.items || []).map(item => (
                        <tr key={item.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                          <td className="px-5 py-2 text-gray-400 align-top">{item.no}</td>
                          <td className="px-2 py-2 align-top">
                            <p className="font-medium text-gray-800">{item.description}</p>
                            {item.detailText && (
                              <p className="text-xs text-gray-400 whitespace-pre-line mt-0.5">{item.detailText}</p>
                            )}
                            <div className="flex gap-2 mt-0.5">
                              {item.includeAgencyFee && q.agencyFeePercent > 0 && (
                                <span className="text-xs text-brand-500">AF</span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-gray-700 align-top hidden md:table-cell">
                            {item.rate == null ? <span className="text-amber-600 font-medium text-xs">by client</span> : fmt(item.rate)}
                          </td>
                          <td className="px-2 py-2 text-center text-gray-500 align-top">{item.unitType}</td>
                          <td className="px-2 py-2 text-center text-gray-700 align-top">{item.qty}</td>
                          <td className="px-2 py-2 text-center text-gray-700 align-top hidden md:table-cell">{item.days}</td>
                          <td className="px-5 py-2 text-right font-medium text-gray-800 align-top">
                            {item.rate == null ? '-' : fmt((item.subtotal || 0) + (item.titipanKlien ?? 0))}
                            {item.titipanKlien != null && canSeeHpp && (
                              <div className="text-xs text-amber-500 font-normal">incl. titipan {fmt(item.titipanKlien)}</div>
                            )}
                          </td>
                          {canSeeHpp && (
                            <td className="px-2 py-2 text-right align-top text-rose-500 text-xs">
                              {item.hppSubtotal != null
                                ? <>{fmt(item.hppSubtotal + (item.titipanKlien ?? 0))}{item.titipanKlien != null && <div className="text-xs text-amber-700">+titipan {fmt(item.titipanKlien)}</div>}</>
                                : <span className="text-gray-300">-</span>}
                            </td>
                          )}
                          {canSeeHpp && (
                            <td className="px-2 py-2 text-right align-top text-amber-500 text-xs">
                              {item.titipanKlien != null ? fmt(item.titipanKlien) : <span className="text-gray-300">-</span>}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ))}

          <div className="px-5 py-4 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Sub Total</span>
              <span className="font-medium">{fmt(totals.base)}</span>
            </div>
            {q.agencyFeePercent > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Agency Fee ({q.agencyFeePercent}%)</span>
                <span>{fmt(totals.agencyFeeAmt)}</span>
              </div>
            )}
            {q.includesPpn && (
              <>
                <div className="flex justify-between text-sm pt-1.5 border-t border-gray-100">
                  <span className="text-gray-700 font-medium">Total (excl. PPN)</span>
                  <span className="font-medium">{fmt(totals.base + totals.agencyFeeAmt)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">PPN {q.ppnPercent}%</span>
                  <span>{fmt(totals.ppn)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between font-bold text-base pt-2 border-t border-gray-200">
              <span>Grand Total</span>
              <span className="text-brand">{fmt(totals.grand)}</span>
            </div>
          </div>

          {/* Breakdown internal — OWNER & DIRECTOR only, never shown on PDF */}
          {canSeeHpp && (totals.hppFilled > 0 || totals.titipanTotal > 0) && (
            <div className="mx-3 sm:mx-5 mb-4 rounded-lg border border-dashed border-rose-200 bg-rose-50/40 p-3 sm:p-4 space-y-1.5">
              <p className="text-xs font-semibold text-rose-500">Breakdown Internal</p>
              {totals.hppFilled > 0 && (
                <div className="flex justify-between text-sm gap-2">
                  <span className="text-gray-500 min-w-0">Total HPP/Modal ({totals.hppFilled}/{totals.itemCount} item diisi, incl. titipan)</span>
                  <span className="font-medium text-red-600 shrink-0">{fmt(totals.hppTotal)}</span>
                </div>
              )}
              {totals.titipanTotal > 0 && (
                <div className="flex justify-between text-sm gap-2">
                  <span className="text-amber-600 min-w-0">Total Titipan Klien <span className="text-xs font-normal text-gray-400">(sudah lebur ke harga jual)</span></span>
                  <span className="font-medium text-amber-600 shrink-0">{fmt(totals.titipanTotal)}</span>
                </div>
              )}
              {totals.hppFilled > 0 && (
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-rose-200 gap-2">
                  <span className="text-gray-700">Gross Margin WTM</span>
                  <span className={`shrink-0 ${totals.grossMargin >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {fmt(totals.grossMargin)}
                    <span className="font-normal text-xs ml-1">({totals.marginPct?.toFixed(1)}%)</span>
                  </span>
                </div>
              )}
              {totals.hppFilled < totals.itemCount && (
                <p className="text-xs text-amber-600">⚠ {totals.itemCount - totals.hppFilled} item belum diisi HPP</p>
              )}
            </div>
          )}
        </div>

        {q.notes && (
          <div className="card p-4">
            <p className="text-xs text-gray-400 font-medium mb-1">Catatan Internal</p>
            <p className="text-sm text-gray-700 whitespace-pre-line">{q.notes}</p>
          </div>
        )}

        {q.termsConditions && (
          <div className="card p-4">
            <p className="text-xs font-semibold text-gray-500 mb-2">Terms &amp; Conditions (PDF)</p>
            <pre className="text-xs text-gray-600 whitespace-pre-wrap font-mono leading-relaxed">{q.termsConditions}</pre>
          </div>
        )}

        {/* Invoices (if any) */}
        {q.invoices?.length > 0 && (
          <div className="card divide-y divide-gray-100">
            <p className="px-5 py-3 text-sm font-semibold text-gray-700">Invoice</p>
            {q.invoices.map(inv => (
              <Link key={inv.id} href={`/invoice/${inv.id}`}
                className="px-5 py-3 flex items-center justify-between text-sm hover:bg-gray-50 transition-colors">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-gray-400">{inv.invoiceNumber}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                    inv.status === 'PAID' ? 'bg-green-100 text-green-700' :
                    inv.status === 'ISSUED' ? 'bg-blue-100 text-blue-700' :
                    'bg-gray-100 text-gray-500'}`}>{inv.status}</span>
                  {inv.isDP && <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700">DP</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-medium">{fmt(inv.totalAmount)}</span>
                  <span className="text-gray-400 text-xs">→</span>
                </div>
              </Link>
            ))}
          </div>
        )}

      </main>

      {showInvoiceModal && q && (
        <CreateInvoiceModal
          quotation={q}
          onClose={() => setShowInvoiceModal(false)}
          onCreated={() => { setShowInvoiceModal(false); load() }}
        />
      )}

      {showPreview && q && (
        <PDFPreviewModal
          url={`/api/quotations/${q.id}/pdf`}
          title={q.quotationNumber}
          onClose={() => setShowPreview(false)}
        />
      )}

      {showDuplicate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <DialogKeyboard onClose={() => setShowDuplicate(false)} />
            <h3 className="font-bold text-lg">Duplikasi Quotation</h3>
            <p className="text-sm text-gray-500">Semua section dan item akan di-copy sebagai Draft baru.</p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Project Tujuan <span className="text-gray-400 font-normal">(opsional)</span>
              </label>
              <select
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={dupProjectId}
                onChange={e => setDupProjectId(e.target.value)}
              >
                <option value="">Tanpa project (standalone)</option>
                {dupProjects.map(p => (
                  <option key={p.id} value={p.id}>{projectLabel(p)}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={() => setShowDuplicate(false)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                onClick={doDuplicate}
                disabled={duplicating}
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {duplicating ? 'Menduplikasi...' : 'Buat Duplikasi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
