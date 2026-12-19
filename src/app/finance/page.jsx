'use client'
import { useEffect, useState, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import clsx from 'clsx'
import Link from 'next/link'
import {
  EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL,
  PAYMENT_STATUS_LABEL, PAYMENT_STATUS_COLOR, PAYMENT_TERM_LABEL, PAYMENT_STAGES, PAYMENT_STAGES_DIRECTOR, PAYMENT_STAGES_WITH_OWNER,
  DIVISION_LABEL, CATEGORY_LABEL,
} from '@/lib/constants'
import { isFinanceDirector } from '@/lib/rbac'
import BackButton from '@/components/BackButton'
import ClientPicker from '@/components/ClientPicker'
import DialogKeyboard from '@/components/DialogKeyboard'

const FINANCE_ROLES = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER', 'DIRECTOR', 'FINANCE']

const BUDGET_ITEM_STATUS_LABEL = {
  BELUM_DIAJUKAN: 'Belum Diajukan',
  DIAJUKAN: 'Diajukan',
  DISETUJUI: 'Disetujui Direktur',
  SEBAGIAN: 'Dibayar Sebagian',
  LUNAS: 'Lunas',
}
const BUDGET_ITEM_STATUS_COLOR = {
  BELUM_DIAJUKAN: 'bg-gray-100 text-gray-500',
  DIAJUKAN: 'bg-yellow-100 text-yellow-700',
  DISETUJUI: 'bg-blue-100 text-blue-700',
  SEBAGIAN: 'bg-amber-100 text-amber-700',
  LUNAS: 'bg-emerald-100 text-emerald-700',
}

function formatRupiah(n) {
  if (n === null || n === undefined) return '-'
  return 'Rp ' + Number(n).toLocaleString('id-ID')
}

// Plain number string -> "1.000.000" for display, strips non-digits on input
function formatThousands(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  return Number(digits).toLocaleString('id-ID')
}

// Numeric input that displays thousand separators (titik) but reports a plain
// digit string to onChange, so values stay submit-ready (e.g. "5000000").
function ThousandsInput({ value, onChange, className, placeholder, disabled }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      className={className}
      value={formatThousands(value)}
      onChange={e => onChange(e.target.value.replace(/\D/g, ''))}
      placeholder={placeholder}
      disabled={disabled}
    />
  )
}

// Build and trigger a CSV download from an array of row objects
function exportCsv(filename, rows) {
  if (!rows || rows.length === 0) return
  const headers = Object.keys(rows[0])
  const escape = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [headers.join(','), ...rows.map(r => headers.map(h => escape(r[h])).join(','))].join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function FinancePage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [projects, setProjects] = useState([])
  const [payments, setPayments] = useState([])
  const [filterStatus, setFilterStatus] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ projectId: '', budgetItemLabel: '', amount: '', vendor: '', recipientName: '', recipientAccount: '', paymentTerm: 'FULL', description: '', neededDate: '' })
  const [formBudgetItems, setFormBudgetItems] = useState([])
  const [formBudgetEmpty, setFormBudgetEmpty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [budgetProjectId, setBudgetProjectId] = useState('')
  const [budgetItems, setBudgetItems] = useState({})
  const [budgetLoading, setBudgetLoading] = useState(false)
  const [linkedQuotation, setLinkedQuotation] = useState(null)   // Quotation WON linked to selected project
  const [importingQuotation, setImportingQuotation] = useState(false)
  // Direct expenses panel (inside budget section)
  const [budgetActiveTab, setBudgetActiveTab] = useState('forecast') // 'forecast' | 'expenses'
  const [directExpenses, setDirectExpenses] = useState([])
  const [expenseLoading, setExpenseLoading] = useState(false)
  const [expenseForm, setExpenseForm] = useState({ description: '', category: 'OPERATIONAL_OTHER', amount: '', date: '', vendor: '', notes: '' })
  const [savingExpense, setSavingExpense] = useState(false)
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState(null)
  const [expenseImportFile, setExpenseImportFile] = useState(null)
  const [importingExpenses, setImportingExpenses] = useState(false)
  const [savingBudget, setSavingBudget] = useState(false)
  const [projectValue, setProjectValue] = useState('')
  const [estimasiBudgetProject, setEstimasiBudgetProject] = useState(null)
  const [includesPpn, setIncludesPpn] = useState(false)
  const [quotationFileUrl, setQuotationFileUrl] = useState(null)
  const [quotationFileName, setQuotationFileName] = useState(null)
  const [uploadingQuotation, setUploadingQuotation] = useState(false)
  const [quotationNumber, setQuotationNumber] = useState('')
  const [budgetSaved, setBudgetSaved] = useState(false)
  const [budgetEditing, setBudgetEditing] = useState(false)
  const [budgetConfirming, setBudgetConfirming] = useState(false)
  const [budgetMeta, setBudgetMeta] = useState({ canViewMargin: false, canEditProjectValue: false })
  const [cashflow, setCashflow] = useState(null)
  const [marginReport, setMarginReport] = useState(null)
  const [profitability, setProfitability] = useState(null)
  const [receivables, setReceivables] = useState(null)
  const [pendingSummary, setPendingSummary] = useState(null) // ringkasan "belum ditagih" (Tracking Invoice)
  const [receivableSearch, setReceivableSearch] = useState('')
  const [receivableFilter, setReceivableFilter] = useState('ALL') // ALL | UNPAID | PAID | OVERDUE
  const [showReceivableForm, setShowReceivableForm] = useState(false)
  const EMPTY_REC_FORM = { projectId: '', clientId: '', clientName: '', financeProjectName: '', invoiceNumber: '', poNumber: '', taxInvoiceNumber: '', amount: '', issueDate: '', dueDate: '', notes: '' }
  const [receivableForm, setReceivableForm] = useState(EMPTY_REC_FORM)
  const [savingReceivable, setSavingReceivable] = useState(false)
  const [confirmDeleteReceivableId, setConfirmDeleteReceivableId] = useState(null)
  // Modal bayar: { receivable, paidAmount, pphAmount, paidAt }
  const [payModal, setPayModal] = useState(null)
  const [confirmDeleteQuotation, setConfirmDeleteQuotation] = useState(false)
  const [confirmLockBudget, setConfirmLockBudget] = useState(false)
  const [confirmDeleteBudgetIdx, setConfirmDeleteBudgetIdx] = useState(null)
  const [paymentTab, setPaymentTab] = useState('urgent') // 'urgent' | 'all'
  // Modal konfirmasi pembayaran: { id, amount, vendor, project, paidAmount, paidAt, note }
  const [markPaidModal, setMarkPaidModal] = useState(null)

  // Tab utama Finance — diset setelah session loaded (session null saat init)
  const [activeTab, setActiveTab] = useState('laporan')
  useEffect(() => {
    if (status !== 'authenticated') return
    const role = session?.user?.role
    if (['PROJECT_MANAGER', 'PRODUCER'].includes(role)) setActiveTab('pm')
    else if (['FINANCE', 'FINANCE_STAFF'].includes(role)) setActiveTab('finance')
    else setActiveTab('laporan')
  }, [status, session])

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && !FINANCE_ROLES.includes(session.user.role)) router.push('/dashboard')
  }, [status, session, router])

  const fetchPayments = useCallback(() => {
    const params = new URLSearchParams()
    if (filterStatus && filterStatus !== 'NO_INVOICE') params.set('status', filterStatus)
    fetch(`/api/payments?${params}`).then(r => r.json()).then(data => {
      setPayments(Array.isArray(data) ? data : [])
      setLoading(false)
    })
  }, [filterStatus])

  useEffect(() => {
    if (status === 'authenticated' && FINANCE_ROLES.includes(session.user.role)) {
      fetch('/api/projects?light=1').then(r => r.json()).then(data => setProjects(Array.isArray(data) ? data : []))
      fetchPayments()
    }
    // FINANCE_STAFF (Bima) hanya perlu proses PR/invoice/quotation — tidak perlu analytics
    if (status === 'authenticated' && ['OWNER', 'FINANCE', 'DIRECTOR'].includes(session.user.role)) {
      fetch('/api/finance/summary').then(r => r.ok ? r.json() : null).then(data => {
        if (!data) return
        setCashflow(data.cashflow)
        setMarginReport(data.marginReport)
        setProfitability(data.profitability)
        setReceivables(data.receivables)
      })
      fetch('/api/invoice-tracking?summary=1').then(r => r.ok ? r.json() : null).then(d => setPendingSummary(d?.summary || null)).catch(() => {})
    }
  }, [status, session, fetchPayments])

  const fetchReceivables = useCallback(() => {
    fetch('/api/receivables').then(r => r.ok ? r.json() : null).then(setReceivables)
    fetch('/api/invoice-tracking?summary=1').then(r => r.ok ? r.json() : null).then(d => setPendingSummary(d?.summary || null)).catch(() => {})
  }, [])

  async function submitReceivable(e) {
    e.preventDefault()
    if (!receivableForm.clientId) { alert('Pilih klien dari daftar'); return }
    setSavingReceivable(true)
    const res = await fetch('/api/receivables', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(receivableForm),
    })
    setSavingReceivable(false)
    if (res.ok) {
      setReceivableForm(EMPTY_REC_FORM)
      setShowReceivableForm(false)
      fetchReceivables()
    } else {
      const err = await res.json()
      alert(err.error || 'Gagal menyimpan')
    }
  }

  // Konfirmasi draft dari project — simpan ke DB lalu buka form edit
  async function confirmDraft(r) {
    const res = await fetch('/api/receivables', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: r.projectId,
        clientName: r.clientName,
        financeProjectName: r.financeProjectName || '',
        amount: r.amount,
        isDraft: false,
      }),
    })
    if (res.ok) fetchReceivables()
  }

  // Buka modal pembayaran
  function openPayModal(r) {
    setPayModal({ receivable: r, paidAmount: String(r.amount), pphAmount: '0', paidAt: new Date().toISOString().slice(0, 10) })
  }

  async function submitPay() {
    const { receivable, paidAmount, pphAmount, paidAt } = payModal
    const res = await fetch(`/api/receivables/${receivable.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_paid', paidAmount, pphAmount, paidAt }),
    })
    if (res.ok) { setPayModal(null); fetchReceivables() }
    else { const err = await res.json(); alert(err.error || 'Gagal menyimpan') }
  }

  async function markUnpaid(r) {
    const res = await fetch(`/api/receivables/${r.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_unpaid' }),
    })
    if (res.ok) fetchReceivables()
    else { const err = await res.json(); alert(err.error || 'Gagal menyimpan') }
  }

  async function removeReceivable(id) {
    const res = await fetch(`/api/receivables/${id}`, { method: 'DELETE' })
    setConfirmDeleteReceivableId(null)
    if (res.ok) fetchReceivables()
    else {
      const err = await res.json()
      alert(err.error || 'Gagal menghapus')
    }
  }

  async function submitRequest(e) {
    e.preventDefault()
    const res = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (res.ok) {
      setForm({ projectId: '', budgetItemLabel: '', amount: '', vendor: '', recipientName: '', recipientAccount: '', paymentTerm: 'FULL', description: '', neededDate: '' })
      setFormBudgetItems([])
      setShowForm(false)
      fetchPayments()
      if (budgetProjectId) loadBudget(budgetProjectId)
    } else {
      const err = await res.json()
      alert(err.error || 'Gagal mengajukan')
    }
  }

  // Load this project's existing forecast components, so the requester can pick
  // an existing component (or type a new one which becomes a new forecast line).
  async function onFormProjectChange(projectId) {
    setForm(f => ({ ...f, projectId, budgetItemLabel: '' }))
    setFormBudgetItems([])
    setFormBudgetEmpty(false)
    if (!projectId) return
    const res = await fetch(`/api/projects/${projectId}/budget`)
    if (res.ok) {
      const data = await res.json()
      const items = data.budgetItems || []
      // Simpan full data item termasuk vendor info untuk auto-fill
      setFormBudgetItems(items.filter(b => b.label).map(b => ({
        label: b.label,
        category: b.category,
        vendorId: b.vendorId || null,
        vendorName: b.vendorName || null,
        vendor: b.vendor || null, // full vendor object jika di-include
      })))
      setFormBudgetEmpty(items.length === 0)
    }
  }

  async function doAction(id, action) {
    const note = (action === 'reject') ? prompt('Catatan penolakan (opsional):') || '' : ''
    const res = await fetch(`/api/payments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, note }),
    })
    if (res.ok) fetchPayments()
    else {
      const err = await res.json()
      alert(err.error || 'Gagal')
    }
  }

  async function submitMarkPaid() {
    if (!markPaidModal) return
    const { id, paidAmount, paidAt, note } = markPaidModal
    const res = await fetch(`/api/payments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_paid', paidAmount, paidAt, note }),
    })
    if (res.ok) { setMarkPaidModal(null); fetchPayments() }
    else { const err = await res.json(); alert(err.error || 'Gagal') }
  }

  async function loadBudget(projectId) {
    setBudgetProjectId(projectId)
    setBudgetItems([])
    setProjectValue('')
    setEstimasiBudgetProject(null)
    setQuotationNumber('')
    setBudgetEditing(false)
    setBudgetConfirming(false)
    setBudgetActiveTab('forecast')
    setDirectExpenses([])
    if (!projectId) return
    setBudgetLoading(true)
    loadDirectExpenses(projectId)
    const res = await fetch(`/api/projects/${projectId}/budget`)
    if (res.ok) {
      const data = await res.json()
      const items = data.budgetItems || []
      setBudgetItems(items.map(b => ({ ...b, neededDate: b.neededDate ? b.neededDate.slice(0, 10) : '', titipanEntries: b.titipanEntries || [] })))
      setProjectValue(data.projectValue ?? '')
      setEstimasiBudgetProject(data.estimasiBudget ?? null)
      setIncludesPpn(!!data.includesPpn)
      setQuotationFileUrl(data.quotationFileUrl || null)
      setQuotationFileName(data.quotationFileName || null)
      setQuotationNumber(data.quotationNumber ?? '')
      setBudgetSaved(items.length > 0)
      setBudgetMeta({
        canViewMargin: !!data.canViewMargin,
        canEditProjectValue: !!data.canEditProjectValue,
        canEditBudget: !!data.canEditBudget,
        canNote: !!data.canNote,
        canLockBudget: !!data.canLockBudget,
        canSeeTitipan: !!data.canSeeTitipan,
        budgetLockedAt: data.budgetLockedAt || null,
        budgetLockedBy: data.budgetLockedBy || null,
      })

      // Fetch linked WON quotation(s) for this project
      const qRes = await fetch(`/api/quotations?projectId=${projectId}`)
      if (qRes.ok) {
        const qData = await qRes.json()
        const wonQ = (qData.quotations || []).find(q => q.status === 'WON')
        setLinkedQuotation(wonQ || null)
        // Auto-fill quotation number if not yet set
        if (wonQ && !data.quotationNumber) {
          setQuotationNumber(wonQ.quotationNumber)
        }
      }
    }
    setBudgetLoading(false)
  }

  async function importFromQuotation() {
    if (!linkedQuotation) return
    setImportingQuotation(true)
    // Fetch full quotation with sections+items
    const res = await fetch(`/api/quotations/${linkedQuotation.id}`)
    if (res.ok) {
      const q = await res.json()
      const newItems = []
      for (const sec of (q.sections || [])) {
        for (const item of (sec.items || [])) {
          newItems.push({
            label: item.description,
            qty: item.qty ?? 1,
            unitPrice: item.rate ?? item.subtotal ?? '',
            quotedAmount: item.subtotal || 0,
            category: sec.category || 'OPERATIONAL_OTHER',
            actualAmount: '',
            neededDate: '',
            note: '',
            needsUpfrontFunding: false,
            isTitipan: false,
            titipanNote: '',
            titipanEntries: [],
          })
        }
      }
      // Merge: keep existing items that were already saved (have id), append new ones
      const existing = budgetItems.filter(b => b.id)
      const existingLabels = new Set(existing.map(b => b.label.toLowerCase()))
      const fresh = newItems.filter(n => !existingLabels.has(n.label.toLowerCase()))
      setBudgetItems([...existing, ...fresh])
      setQuotationNumber(q.quotationNumber)
      // Also auto-set project value from quotation total if not yet set
      if (!projectValue && q.totalAmount) {
        setProjectValue(String(Math.round(q.totalAmount)))
      }
    }
    setImportingQuotation(false)
  }

  async function loadDirectExpenses(projectId) {
    if (!projectId) { setDirectExpenses([]); return }
    setExpenseLoading(true)
    const res = await fetch(`/api/projects/${projectId}/expenses`)
    if (res.ok) {
      const data = await res.json()
      setDirectExpenses(data.expenses || [])
    }
    setExpenseLoading(false)
  }

  async function saveExpense(e) {
    e.preventDefault()
    if (!budgetProjectId) return
    setSavingExpense(true)
    const res = await fetch(`/api/projects/${budgetProjectId}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...expenseForm, amount: parseFloat(String(expenseForm.amount).replace(/\./g, '').replace(',', '.')) }),
    })
    if (res.ok) {
      setExpenseForm({ description: '', category: 'OPERATIONAL_OTHER', amount: '', date: '', vendor: '', notes: '' })
      setShowExpenseForm(false)
      await loadDirectExpenses(budgetProjectId)
    }
    setSavingExpense(false)
  }

  async function deleteExpense(id) {
    await fetch(`/api/projects/${budgetProjectId}/expenses?expenseId=${id}`, { method: 'DELETE' })
    setConfirmDeleteExpenseId(null)
    await loadDirectExpenses(budgetProjectId)
  }

  async function downloadExpenseTemplate() {
    const XLSX = await import('xlsx')
    const headers = ['Deskripsi *', 'Nominal (Rp) *', 'Kategori', 'Tanggal (YYYY-MM-DD)', 'Vendor / Penerima', 'Catatan']
    const categories = [
      'Tiket & Transport', 'Akomodasi', 'DP Venue', 'Pelunasan Venue',
      'DP Vendor', 'Pelunasan Vendor', 'Talent / Honor', 'Operasional Lain',
    ]
    const examples = [
      ['Sewa mobil operasional H-1 s/d H+1', 3500000, 'Tiket & Transport', '2025-03-14', 'Rental Mobil ABC', 'Termasuk driver'],
      ['Catering tim (50 orang)', 8750000, 'Operasional Lain', '2025-03-15', 'RM Padang Jaya', 'Makan siang + malam'],
      ['DP Venue GBK Hall A', 50000000, 'DP Venue', '2025-02-20', 'GBK Arena', 'Invoice No. GBK/2025/021'],
      ['Pelunasan Venue GBK Hall A', 50000000, 'Pelunasan Venue', '2025-03-10', 'GBK Arena', 'Sisa pembayaran'],
      ['Honor Talent MC', 5000000, 'Talent / Honor', '2025-03-15', 'Budi Santoso', ''],
      ['Hotel tim 2 malam x 5 kamar', 12000000, 'Akomodasi', '2025-03-14', 'Hotel Mulia', 'Check-in 14, Check-out 16 Maret'],
    ]

    // Sheet 1: Template utama
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([headers, ...examples])
    ws['!cols'] = [36, 18, 20, 22, 24, 30].map(w => ({ wch: w }))

    // Freeze header row
    ws['!freeze'] = { xSplit: 0, ySplit: 1 }

    XLSX.utils.book_append_sheet(wb, ws, 'Pengeluaran')

    // Sheet 2: Referensi kategori
    const catHeaders = ['Kode (isi persis seperti ini)', 'Label yang tampil di sistem']
    const catRows = [
      ['Tiket & Transport', 'Tiket & Transport — tiket pesawat, kereta, sewa kendaraan, bensin, dll'],
      ['Akomodasi', 'Akomodasi — hotel, penginapan tim'],
      ['DP Venue', 'DP Venue — uang muka sewa venue / lokasi acara'],
      ['Pelunasan Venue', 'Pelunasan Venue — sisa pembayaran venue'],
      ['DP Vendor', 'DP Vendor — uang muka ke vendor (catering, dekor, sound system, dll)'],
      ['Pelunasan Vendor', 'Pelunasan Vendor — sisa pembayaran ke vendor'],
      ['Talent / Honor', 'Talent / Honor — MC, talent, performer, narasumber'],
      ['Operasional Lain', 'Operasional Lain — pengeluaran lain yang tidak masuk kategori di atas'],
    ]
    const wsCat = XLSX.utils.aoa_to_sheet([catHeaders, ...catRows])
    wsCat['!cols'] = [24, 60].map(w => ({ wch: w }))
    XLSX.utils.book_append_sheet(wb, wsCat, 'Referensi Kategori')

    XLSX.writeFile(wb, 'template-pengeluaran-project.xlsx')
  }

  async function importExpensesFromExcel(file) {
    if (!file || !budgetProjectId) return
    setImportingExpenses(true)
    // Parse client-side with xlsx
    const XLSX = await import('xlsx')
    const buf = await file.arrayBuffer()
    // raw: true → angka tetap sebagai JS number (bukan teks terformat)
    // cellDates: true → sel tanggal jadi JS Date object
    const wb = XLSX.read(buf, { type: 'array', raw: true, cellDates: true })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    if (rows.length < 2) { alert('File kosong atau tidak terbaca'); setImportingExpenses(false); return }

    // Cari baris header: file bisa punya metadata di atas sebelum baris header kolom.
    // Scan sampai baris ke-10 untuk temukan baris yang mengandung "deskripsi" atau "nominal".
    let headerRowIdx = 0
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const rowStr = rows[i].map(c => String(c).toLowerCase()).join('|')
      if (rowStr.includes('deskripsi') || rowStr.includes('description') || rowStr.includes('nominal')) {
        headerRowIdx = i
        break
      }
    }

    const header = rows[headerRowIdx].map(c => String(c).toLowerCase().trim())
    const ci = k => header.findIndex(h => h.includes(k))
    const colDesc   = ci('deskripsi') !== -1 ? ci('deskripsi') : ci('description') !== -1 ? ci('description') : ci('item')
    const colAmt    = ci('nominal') !== -1 ? ci('nominal') : ci('amount') !== -1 ? ci('amount') : ci('jumlah') !== -1 ? ci('jumlah') : ci('total')
    const colCat    = ci('kategori') !== -1 ? ci('kategori') : ci('category')
    const colDate   = ci('tanggal') !== -1 ? ci('tanggal') : ci('date')
    const colVendor = ci('vendor') !== -1 ? ci('vendor') : ci('penerima') !== -1 ? ci('penerima') : ci('nama vendor')
    const colNotes  = ci('catatan') !== -1 ? ci('catatan') : ci('notes')

    const CAT_MAP = { 'tiket': 'TICKET_TRANSPORT', 'transport': 'TICKET_TRANSPORT', 'akomodasi': 'ACCOMMODATION', 'venue dp': 'VENUE_DP', 'venue final': 'VENUE_FINAL', 'vendor dp': 'VENDOR_DP', 'vendor final': 'VENDOR_FINAL', 'talent': 'TALENT_HONOR', 'honor': 'TALENT_HONOR', 'vendor': 'VENDOR_DP', 'operasional': 'OPERATIONAL_OTHER' }

    function parseAmt(v) {
      if (typeof v === 'number') return v
      if (!v) return 0
      // Hapus semua karakter non-numerik kecuali titik dan koma
      const s = String(v).replace(/[Rp\s]/gi, '').replace(/\./g, '').replace(',', '.')
      return parseFloat(s) || 0
    }

    function parseDateVal(v) {
      if (!v) return null
      if (v instanceof Date) return v.toISOString().slice(0, 10)
      const s = String(v).trim()
      // Format "2026-01-28 00:00:00" atau "2026-01-28"
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
      // Format "28/01/2026" atau "1/28/2026"
      const parts = s.split(/[\/\-]/)
      if (parts.length === 3) {
        const [a, b, c] = parts
        if (c.length === 4) return `${c}-${b.padStart(2,'0')}-${a.padStart(2,'0')}`
      }
      return s || null
    }

    const expenses = rows.slice(headerRowIdx + 1).map(row => {
      const get = idx => {
        if (idx < 0 || idx >= row.length) return ''
        const v = row[idx]
        return v === null || v === undefined ? '' : String(v).trim()
      }
      const desc = get(colDesc)
      const amt = parseAmt(colAmt >= 0 ? row[colAmt] : null)
      if (!desc || amt <= 0) return null
      // Skip baris total/summary (Jumlah Biaya, Total, Grand Total, dll)
      const descLower = desc.toLowerCase()
      if (['jumlah', 'total', 'subtotal', 'grand total', 'sub total'].some(kw => descLower.startsWith(kw))) return null
      const catRaw = get(colCat).toLowerCase()
      const category = Object.entries(CAT_MAP).find(([k]) => catRaw.includes(k))?.[1] || 'OPERATIONAL_OTHER'
      const dateVal = parseDateVal(colDate >= 0 ? row[colDate] : null)
      return { description: desc, amount: amt, category, date: dateVal, vendor: get(colVendor) || null, notes: get(colNotes) || null, source: 'import' }
    }).filter(Boolean)

    if (expenses.length === 0) { alert('Tidak ada baris valid yang ditemukan'); setImportingExpenses(false); return }
    const res = await fetch(`/api/projects/${budgetProjectId}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(expenses),
    })
    if (res.ok) {
      const d = await res.json()
      alert(`${d.created} pengeluaran berhasil diimport`)
      await loadDirectExpenses(budgetProjectId)
    }
    setImportingExpenses(false)
  }

  function addBudgetRow() {
    setBudgetItems(items => [...items, { label: '', qty: '', unitPrice: '', quotedAmount: 0, needsUpfrontFunding: false, actualAmount: '', neededDate: '', note: '', isTitipan: false, titipanNote: '', titipanEntries: [] }])
  }

  // Parse a CSV exported from the legacy quotation template (label, kategori, forecast,
  // tgl dibutuhkan, catatan) and append rows to the current forecast budget.
  function parseBudgetCsv(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    if (lines.length < 2) return []
    const labelToCategory = Object.fromEntries(
      Object.entries(EXPENSE_CATEGORY_LABEL).map(([key, label]) => [label.toLowerCase(), key])
    )
    return lines.slice(1).map(line => {
      const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''))
      const [label, categoryRaw, quotedAmountRaw, neededDate, note] = cols
      const category = EXPENSE_CATEGORIES.includes(categoryRaw)
        ? categoryRaw
        : (labelToCategory[(categoryRaw || '').toLowerCase()] || 'OPERATIONAL_OTHER')
      const quotedAmount = parseFloat((quotedAmountRaw || '').replace(/[^\d.-]/g, '')) || 0
      return { label: label || '', category, quotedAmount, actualAmount: '', neededDate: neededDate || '', note: note || '' }
    }).filter(r => r.label)
  }

  function handleBudgetCsvImport(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const rows = parseBudgetCsv(String(reader.result || ''))
      if (rows.length === 0) {
        alert('Tidak ada baris valid yang bisa diimpor dari file ini.')
      } else {
        setBudgetItems(items => [...items, ...rows])
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  function downloadBudgetCsvTemplate() {
    const header = 'Komponen,Kategori,Forecast/Quotation (Rp),Tgl Dibutuhkan (YYYY-MM-DD),Catatan'
    const example = [
      ['LED Screen P3.9 6x2M (12m, 2 hari)', 'Operasional Lain', '18000000', '', 'Sewa LED screen utama'],
      ['Stage Riser under LED Screen 80x60cm', 'Operasional Lain', '5000000', '', ''],
      ['Lighting Set (Beam, Par, White Beam)', 'Operasional Lain', '19000000', '', ''],
      ['Sound System 5000 Watt', 'DP Vendor', '9000000', '', 'DP ke vendor sound'],
      ['Event Coordinator (2 hari)', 'Operasional Lain', '4000000', '', ''],
      ['Crew Runner/Helper (Loading + Event Day)', 'Operasional Lain', '6000000', '', ''],
      ['Photographer (2 pax x 2 hari)', 'Talent / Honor', '8000000', '', ''],
      ['Videographer (2 pax x 2 hari)', 'Talent / Honor', '10000000', '', ''],
      ['Meals & Drinks for Crew', 'Operasional Lain', '4050000', '', ''],
      ['Transportation (Car Rental, Parkir, dll)', 'Tiket & Transport', '3000000', '', ''],
    ]
    const csv = [header, ...example.map(r => r.map(v => `"${v}"`).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'template-forecast-budget.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  function updateBudgetRow(idx, patch) {
    setBudgetItems(items => items.map((it, i) => {
      if (i !== idx) return it
      const next = { ...it, ...patch }
      // Auto-calculate forecast amount from Qty x Harga Satuan when both are filled
      if (('qty' in patch || 'unitPrice' in patch) && next.qty !== '' && next.unitPrice !== '' && next.qty != null && next.unitPrice != null) {
        const qty = parseFloat(next.qty) || 0
        const unitPrice = parseFloat(next.unitPrice) || 0
        next.quotedAmount = qty * unitPrice
      }
      return next
    }))
  }

  async function handleQuotationFileUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingQuotation(true)
    const formData = new FormData()
    formData.append('file', file)
    const res = await fetch(`/api/projects/${budgetProjectId}/quotation`, { method: 'POST', body: formData })
    setUploadingQuotation(false)
    if (res.ok) {
      const data = await res.json()
      setQuotationFileUrl(data.quotationFileUrl)
      setQuotationFileName(data.quotationFileName)
    } else {
      const err = await res.json()
      alert(err.error || 'Gagal mengunggah file quotation')
    }
    e.target.value = ''
  }

  async function saveQuotationLink() {
    const url = window.prompt('Tempel link Google Drive dokumen quotation (pastikan akses link dibuka untuk tim):')
    if (!url || !url.trim()) return
    const res = await fetch(`/api/projects/${budgetProjectId}/quotation-file`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) { setQuotationFileUrl(data.quotationFileUrl); setQuotationFileName(data.quotationFileName) }
    else alert(data.error || 'Gagal menyimpan link')
  }

  async function removeQuotationFile() {
    const res = await fetch(`/api/projects/${budgetProjectId}/quotation`, { method: 'DELETE' })
    setConfirmDeleteQuotation(false)
    if (res.ok) {
      setQuotationFileUrl(null)
      setQuotationFileName(null)
    }
  }

  function removeBudgetRow(idx) {
    setBudgetItems(items => items.filter((_, i) => i !== idx))
  }

  async function saveBudget() {
    setSavingBudget(true)
    const res = await fetch(`/api/projects/${budgetProjectId}/budget`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: budgetItems,
        projectValue: budgetMeta.canEditProjectValue ? (projectValue === '' ? null : projectValue) : undefined,
        includesPpn: budgetMeta.canEditProjectValue ? includesPpn : undefined,
        quotationNumber: budgetMeta.canEditProjectValue ? quotationNumber : undefined,
      }),
    })
    setSavingBudget(false)
    if (res.ok) {
      const data = await res.json()
      await loadBudget(budgetProjectId)
      setBudgetSaved(true)
      setBudgetEditing(false)
      setBudgetConfirming(false)
    } else {
      const err = await res.json()
      alert(err.error || 'Gagal menyimpan')
    }
  }

  async function toggleLockBudget(lock) {
    if (lock) { setConfirmLockBudget(true); return }
    await doLockBudget('unlock')
  }

  async function doLockBudget(lockAction) {
    setConfirmLockBudget(false)
    setSavingBudget(true)
    const res = await fetch(`/api/projects/${budgetProjectId}/budget`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: budgetItems, lockAction }),
    })
    setSavingBudget(false)
    if (res.ok) {
      await loadBudget(budgetProjectId)
    } else {
      const err = await res.json()
      alert(err.error || 'Gagal')
    }
  }

  if (status !== 'authenticated' || !FINANCE_ROLES.includes(session?.user.role)) return <LoadingScreen />

  const role = session.user.role
  const canCreate = role === 'OWNER' || role === 'PROJECT_MANAGER' || role === 'DIRECTOR' || role === 'PRODUCER'
  const canSeeBudgetEdit = role !== 'PROJECT_MANAGER' || true // PM can view own; edit gated server-side

  const forecastLocked = budgetMeta.canEditBudget && budgetSaved && !budgetEditing && !budgetMeta.budgetLockedAt

  const WON_STATUSES = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']

  // Untuk dropdown forecast: hanya project yang statusnya menang (atau sudah selesai)
  // dan/atau project yang memiliki quotation terkait
  const forecastProjects = projects.filter(p =>
    WON_STATUSES.includes(p.status) || p.pitchResult === 'WIN'
  )

  const myProjects = (role === 'PROJECT_MANAGER')
    ? forecastProjects.filter(p => p.pic?.id === session.user.id || p.picId === session.user.id || p.members?.some(m => (m.user?.id || m.userId) === session.user.id))
    : forecastProjects

  // ── Computed values for alert strip ────────────────────────────────────────
  const urgentPayments = payments.filter(p => {
    if (p.status === 'PENDING_OWNER')          return role === 'OWNER'
    if (p.status === 'PENDING_DIRECTOR')       return role === 'OWNER' || (role === 'DIRECTOR' && session.user.divisi === p.project?.division)
    if (p.status === 'PENDING_FINANCE_DIRECTOR') return role === 'OWNER' || (role === 'DIRECTOR' && session.user.divisi === 'FINANCE_HRGA')
    if (p.status === 'APPROVED_BY_DIRECTOR')   return role === 'FINANCE' || role === 'OWNER' || (role === 'DIRECTOR' && session.user.divisi === 'FINANCE_HRGA')
    return false
  })
  const overdueReceivables = (receivables?.receivables || []).filter(
    r => r.status === 'UNPAID' && !r.isVirtual && r.dueDate && new Date(r.dueDate) < new Date()
  )

  // Sort receivables: overdue first, then by dueDate asc, then unpaid, then paid
  const sortedReceivables = [...(receivables?.receivables || [])].sort((a, b) => {
    const aOverdue = a.status === 'UNPAID' && !a.isVirtual && a.dueDate && new Date(a.dueDate) < new Date()
    const bOverdue = b.status === 'UNPAID' && !b.isVirtual && b.dueDate && new Date(b.dueDate) < new Date()
    if (aOverdue && !bOverdue) return -1
    if (!aOverdue && bOverdue) return 1
    if (a.status === 'PAID' && b.status !== 'PAID') return 1
    if (a.status !== 'PAID' && b.status === 'PAID') return -1
    if (a.dueDate && b.dueDate) return new Date(a.dueDate) - new Date(b.dueDate)
    return 0
  })

  // Filter + search receivables
  const filteredReceivables = sortedReceivables.filter(r => {
    const isOverdue = r.status === 'UNPAID' && !r.isVirtual && r.dueDate && new Date(r.dueDate) < new Date()
    if (receivableFilter === 'UNPAID' && (r.status !== 'UNPAID' || r.isVirtual)) return false
    if (receivableFilter === 'PAID' && r.status !== 'PAID') return false
    if (receivableFilter === 'OVERDUE' && !isOverdue) return false
    if (receivableFilter === 'DRAFT' && !r.isVirtual) return false
    if (!receivableSearch.trim()) return true
    const q = receivableSearch.toLowerCase()
    return (
      r.clientName?.toLowerCase().includes(q) ||
      r.financeProjectName?.toLowerCase().includes(q) ||
      r.project?.name?.toLowerCase().includes(q) ||
      r.project?.code?.toLowerCase().includes(q) ||
      r.invoiceNumber?.toLowerCase().includes(q) ||
      r.poNumber?.toLowerCase().includes(q) ||
      r.taxInvoiceNumber?.toLowerCase().includes(q) ||
      r.notes?.toLowerCase().includes(q)
    )
  })

  // Payments filtered by tab — NO_INVOICE is a client-side pseudo-filter
  const displayedPayments = paymentTab === 'urgent'
    ? urgentPayments
    : filterStatus === 'NO_INVOICE'
      ? payments.filter(p => ['APPROVED_BY_DIRECTOR','PAID'].includes(p.status) && !p.invoiceNumber)
      : payments

  // Tab definitions per role
  const isAnalyticsRole = role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)
  const tabs = [
    { key: 'pm',      label: '📋 Forecast & Pengajuan', show: true },
    { key: 'finance', label: '💳 Pembayaran & Piutang',  show: true },
    { key: 'laporan', label: '📊 Laporan & Analitik',    show: isAnalyticsRole },
  ].filter(t => t.show)

  return (
    <div className="min-h-screen bg-brand-50">
      <Navbar />
      <main className="max-w-5xl mx-auto px-2 sm:px-6 lg:px-8 py-6 space-y-5 overflow-x-hidden">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
          <BackButton />
            <h1 className="text-xl font-bold text-gray-900">Finance</h1>
            {isAnalyticsRole && (
              <Link href="/finance/pnl" className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                📊 Lihat Laporan P&L →
              </Link>
            )}
          </div>
          {canCreate && (
            <button onClick={() => { setShowForm(v => !v); setActiveTab('pm') }} className="btn-primary self-start sm:self-auto">
              {showForm ? 'Tutup Form' : '+ Ajukan Pembayaran'}
            </button>
          )}
        </div>

        {/* ── Alert Strip (selalu tampil di semua tab) ── */}
        {(urgentPayments.length > 0 || overdueReceivables.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {urgentPayments.length > 0 && (
              <button
                onClick={() => { setPaymentTab('urgent'); document.getElementById('payment-section')?.scrollIntoView({ behavior: 'smooth' }) }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-colors text-left"
              >
                <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-amber-500 text-white text-xs font-bold shrink-0">{urgentPayments.length}</span>
                <div>
                  <p className="text-xs font-semibold text-amber-800">Pengajuan menunggu tindakan</p>
                  <p className="text-[10px] text-amber-600">Klik untuk langsung ke daftar →</p>
                </div>
              </button>
            )}
            {overdueReceivables.length > 0 && (
              <button
                onClick={() => document.getElementById('receivable-section')?.scrollIntoView({ behavior: 'smooth' })}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 transition-colors text-left"
              >
                <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-red-500 text-white text-xs font-bold shrink-0">{overdueReceivables.length}</span>
                <div>
                  <p className="text-xs font-semibold text-red-800">Piutang lewat jatuh tempo</p>
                  <p className="text-[10px] text-red-600">Total: {formatRupiah(overdueReceivables.reduce((s, r) => s + r.amount, 0))} →</p>
                </div>
              </button>
            )}
          </div>
        )}

        {/* ── Tab Navigation ── */}
        <div className="flex gap-1 bg-white rounded-xl p-1 shadow-sm border border-gray-100">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex-1 text-xs sm:text-sm px-3 py-2.5 rounded-lg font-medium transition-all ${
                activeTab === t.key
                  ? 'bg-brand text-white shadow-sm'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
              }`}
            >
              {t.label}
              {t.key === 'finance' && urgentPayments.length > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold">{urgentPayments.length}</span>
              )}
              {t.key === 'finance' && overdueReceivables.length > 0 && (
                <span className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full bg-orange-500 text-white text-[10px] font-bold">{overdueReceivables.length}</span>
              )}
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════════
            TAB: FORECAST & PENGAJUAN (PM / Produser)
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'pm' && <>

        {/* ── 1. Form Ajukan Pembayaran ── */}
        {showForm && canCreate && (
          <form onSubmit={submitRequest} className="card p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Project *</label>
                <select aria-label="Project" className="select" value={form.projectId} onChange={e => onFormProjectChange(e.target.value)} required>
                  <option value="">Pilih project</option>
                  {myProjects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label">Komponen Forecast (sesuai quotation) *</label>
                <select aria-label="Komponen Forecast (sesuai quotation)"
                  className="select"
                  value={form.budgetItemLabel}
                  onChange={e => {
                    const label = e.target.value
                    const budgetItem = formBudgetItems.find(b => b.label === label)
                    // Auto-fill vendor & rekening jika budget item punya vendor dengan data bank
                    const v = budgetItem?.vendor
                    setForm(f => ({
                      ...f,
                      budgetItemLabel: label,
                      // Auto-fill hanya jika field masih kosong atau sebelumnya auto-filled
                      vendor:         (budgetItem?.vendorName && !f.vendor)        ? budgetItem.vendorName : f.vendor,
                      recipientName:  (v?.accountHolder    && !f.recipientName)    ? v.accountHolder       : f.recipientName,
                      recipientAccount: (v?.bankAccountNumber && !f.recipientAccount)
                        ? `${v.bankName ? v.bankName + ' - ' : ''}${v.bankAccountNumber}`
                        : f.recipientAccount,
                    }))
                  }}
                  required
                  disabled={!form.projectId}
                >
                  <option value="">Pilih komponen forecast...</option>
                  {formBudgetItems.map(b => (
                    <option key={b.label} value={b.label}>
                      {b.label} ({EXPENSE_CATEGORY_LABEL[b.category] || b.category}){b.vendorName ? ` · ${b.vendorName}` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 mt-1">Kategori pengajuan otomatis mengikuti kategori komponen forecast yang dipilih. Jika vendor sudah diisi di quotation, data rekening akan auto-fill.</p>
              </div>
              <div>
                <label className="label">Nominal (Rp) *</label>
                <ThousandsInput className="input" value={form.amount} onChange={v => setForm(f => ({ ...f, amount: v }))} placeholder="0" />
              </div>
              <div>
                <label className="label">Vendor / Tujuan</label>
                <input aria-label="Vendor / Tujuan" className="input" value={form.vendor} onChange={e => setForm(f => ({ ...f, vendor: e.target.value }))} placeholder="Nama vendor / penerima" />
              </div>
              <div>
                <label className="label">Termin Pembayaran</label>
                <select aria-label="Termin Pembayaran" className="select" value={form.paymentTerm} onChange={e => setForm(f => ({ ...f, paymentTerm: e.target.value }))}>
                  {Object.entries(PAYMENT_TERM_LABEL).map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Nama Penerima</label>
                <input aria-label="Nama Penerima" className="input" value={form.recipientName} onChange={e => setForm(f => ({ ...f, recipientName: e.target.value }))} placeholder="Nama pemilik rekening" />
              </div>
              <div>
                <label className="label">No. Rekening Penerima</label>
                <input aria-label="No. Rekening Penerima" className="input" value={form.recipientAccount} onChange={e => setForm(f => ({ ...f, recipientAccount: e.target.value }))} placeholder="Bank & nomor rekening" />
              </div>
              <div>
                <label className="label">Tanggal Dibutuhkan</label>
                <input aria-label="Tanggal Dibutuhkan" type="date" className="input" value={form.neededDate} onChange={e => setForm(f => ({ ...f, neededDate: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="label">Keterangan</label>
              <textarea aria-label="Keterangan" className="input" rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Detail kebutuhan pembayaran..." />
            </div>
            {formBudgetEmpty && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                Forecast budget project ini belum diisi oleh PM/PIC. Lengkapi forecast budget terlebih dahulu di bagian "Forecast Budget per Project" sebelum mengajukan pembayaran.
              </p>
            )}
            <div className="flex gap-2">
              <button type="submit" className="btn-primary" disabled={formBudgetEmpty}>Ajukan</button>
              <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Batal</button>
            </div>
          </form>
        )}

        </> /* end TAB PM */}

        {/* ══════════════════════════════════════════════════════════════
            TAB: PEMBAYARAN & PIUTANG (Finance)
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'finance' && <>

        {/* ── 2. PENGAJUAN PEMBAYARAN ── */}
        <div id="payment-section" className="card p-4 space-y-3 border-t-4 border-purple-400">
          <div className="flex items-center justify-between gap-3 flex-wrap pb-2 border-b border-gray-100">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center text-xs">🧾</span>
              Pengajuan Pembayaran
            </h2>
            <div className="flex items-center gap-3">
              {payments.length > 0 && (
                <button
                  onClick={() => exportCsv('riwayat-pembayaran.csv', payments.map(p => ({
                    Project: `${p.project?.code} - ${p.project?.name}`,
                    Kategori: EXPENSE_CATEGORY_LABEL[p.category],
                    Vendor: p.vendor || '',
                    Nominal: p.amount,
                    Status: PAYMENT_STATUS_LABEL[p.status],
                    Diajukan: `${p.requestedBy?.name || ''} (${p.createdAt ? new Date(p.createdAt).toLocaleString('id-ID') : ''})`,
                    DirekturUtama: p.owner ? `${p.owner.name} (${p.ownerApprovedAt ? new Date(p.ownerApprovedAt).toLocaleString('id-ID') : ''})` : '',
                    DirekturDivisi: p.director ? `${p.director.name} (${p.approvedAt ? new Date(p.approvedAt).toLocaleString('id-ID') : ''})` : '',
                    DirekturFinance: p.financeDirector ? `${p.financeDirector.name} (${p.financeApprovedAt ? new Date(p.financeApprovedAt).toLocaleString('id-ID') : ''})` : '',
                    Dibayar: p.financeBy ? `${p.financeBy.name} (${p.paidAt ? new Date(p.paidAt).toLocaleString('id-ID') : ''})` : '',
                    CatatanDirekturDivisi: p.directorNote || '',
                    CatatanDirekturFinance: p.financeDirectorNote || '',
                    CatatanFinance: p.financeNote || '',
                  })))}
                  className="text-xs text-brand-600 hover:text-brand-700 font-medium underline-offset-2 hover:underline"
                >Export CSV</button>
              )}
            </div>
          </div>

          {/* Tabs: Perlu Ditindaki / Semua */}
          <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
            <button
              onClick={() => setPaymentTab('urgent')}
              className={`text-xs px-3 py-1.5 rounded-md font-medium transition-all ${paymentTab === 'urgent' ? 'bg-white text-purple-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              🔴 Perlu Ditindaki
              {urgentPayments.length > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold">{urgentPayments.length}</span>
              )}
            </button>
            <button
              onClick={() => { setPaymentTab('all'); setFilterStatus('') }}
              className={`text-xs px-3 py-1.5 rounded-md font-medium transition-all ${paymentTab === 'all' ? 'bg-white text-gray-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              Semua Riwayat
            </button>
          </div>

          {/* Invoice aging alert */}
          {(() => {
            const noInvoice = payments.filter(p => ['APPROVED_BY_DIRECTOR','PAID'].includes(p.status) && !p.invoiceNumber)
            const overdue = noInvoice.filter(p => {
              const ref = p.financeApprovedAt || p.approvedAt || p.createdAt
              return ref && Math.floor((Date.now() - new Date(ref)) / 86400000) > 7
            })
            if (noInvoice.length === 0) return null
            return (
              <button onClick={() => { setPaymentTab('all'); setFilterStatus('NO_INVOICE') }}
                className="w-full flex items-center gap-3 bg-orange-50 border border-orange-200 rounded-xl px-4 py-2.5 text-xs text-left hover:bg-orange-100 transition-colors">
                <span className="text-xl">🧾</span>
                <div>
                  <span className="font-semibold text-orange-700">{noInvoice.length} payment belum dilampirkan invoice vendor</span>
                  {overdue.length > 0 && <span className="ml-2 text-red-600 font-bold">· {overdue.length} sudah &gt;7 hari</span>}
                </div>
                <span className="ml-auto text-orange-500 font-semibold">Lihat →</span>
              </button>
            )
          })()}

          {/* Filter status — hanya di tab Semua */}
          {paymentTab === 'all' && (
            <select className="select w-56" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">Semua Status</option>
              {Object.entries(PAYMENT_STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
              <option value="NO_INVOICE">⚠ Belum Ada Invoice</option>
            </select>
          )}

          {loading && <p className="text-sm text-gray-400 text-center py-8">Memuat...</p>}
          {!loading && displayedPayments.length === 0 && (
            <div className="text-center py-10">
              {paymentTab === 'urgent'
                ? <p className="text-sm text-gray-400">✓ Tidak ada pengajuan yang perlu ditindaki saat ini</p>
                : <p className="text-sm text-gray-400">Belum ada pengajuan</p>
              }
            </div>
          )}

          <div className="space-y-2">
            {displayedPayments.map(p => {
              const canActOwner = p.status === 'PENDING_OWNER' && role === 'OWNER'
              const canActDivision = p.status === 'PENDING_DIRECTOR' &&
                (role === 'OWNER' || (role === 'DIRECTOR' && session.user.divisi === p.project?.division))
              const canActFinanceDirector = p.status === 'PENDING_FINANCE_DIRECTOR' &&
                (role === 'OWNER' || (role === 'DIRECTOR' && session.user.divisi === 'FINANCE_HRGA'))
              const canActPay = p.status === 'APPROVED_BY_DIRECTOR' &&
                (role === 'FINANCE' || role === 'OWNER' || (role === 'DIRECTOR' && session.user.divisi === 'FINANCE_HRGA'))
              const isUrgentForMe = canActOwner || canActDivision || canActFinanceDirector || canActPay

              return (
                <div key={p.id} className={`border rounded-lg p-3 space-y-2 hover:shadow-sm transition-all ${isUrgentForMe ? 'border-amber-200 bg-amber-50/30 hover:border-amber-300' : 'border-gray-100 hover:border-brand-200'}`}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{p.project?.code} — {p.project?.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{EXPENSE_CATEGORY_LABEL[p.category]} · {p.vendor || '—'}</p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-full font-medium shrink-0 ${PAYMENT_STATUS_COLOR[p.status]}`}>
                      {PAYMENT_STATUS_LABEL[p.status]}
                    </span>
                  </div>

                  <ApprovalTimeline payment={p} />

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                    <span>Nominal: <strong className="text-gray-800">{formatRupiah(p.amount)}</strong></span>
                    <span>Termin: {PAYMENT_TERM_LABEL[p.paymentTerm] || PAYMENT_TERM_LABEL.FULL}</span>
                    <span>Diajukan oleh: <strong className="text-gray-700">{p.requestedBy?.name}</strong> · {new Date(p.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    {p.neededDate && <span className={new Date(p.neededDate) < new Date() && !['PAID','REJECTED'].includes(p.status) ? 'text-red-500 font-semibold' : ''}>Dibutuhkan: {new Date(p.neededDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                  </div>
                  {(p.recipientName || p.recipientAccount) && (
                    <p className="text-xs text-gray-500">Penerima: {p.recipientName || '—'}{p.recipientAccount ? ` · ${p.recipientAccount}` : ''}</p>
                  )}
                  {p.description && <p className="text-xs text-gray-600">{p.description}</p>}

                  {(canActOwner || canActDivision || canActFinanceDirector) && (
                    <div className="flex gap-2 pt-1">
                      <button onClick={() => doAction(p.id, 'approve')} className="text-xs px-3 py-1 rounded-full bg-green-50 text-green-600 hover:bg-green-100 active:scale-95 font-medium transition-all">✓ Setujui</button>
                      <button onClick={() => doAction(p.id, 'reject')} className="text-xs px-3 py-1 rounded-full bg-red-50 text-red-500 hover:bg-red-100 active:scale-95 font-medium transition-all">✕ Tolak</button>
                    </div>
                  )}
                  {canActPay && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => setMarkPaidModal({
                          id: p.id,
                          amount: p.amount,
                          vendor: p.vendor,
                          projectName: p.project?.name,
                          paidAmount: String(Math.round(p.amount)),
                          paidAt: new Date().toISOString().slice(0, 10),
                          note: '',
                        })}
                        className="text-xs px-3 py-1 rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 active:scale-95 font-medium transition-all"
                      >
                        💳 Tandai Sudah Dibayar
                      </button>
                    </div>
                  )}
                  <InvoicePanel payment={p} onUpdated={(updated) => setPayments(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x))} canEdit={['OWNER','FINANCE','FINANCE_STAFF','DIRECTOR'].includes(session?.user?.role)} />
                </div>
              )
            })}
          </div>
        </div>

        {/* ── 3. PIUTANG / INVOICE KLIEN ── */}
        {receivables && (
          <div id="receivable-section" className="card p-4 space-y-3 border-t-4 border-cyan-400">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-cyan-100 text-cyan-600 flex items-center justify-center text-xs">📄</span>
                Piutang / Invoice Klien
                {overdueReceivables.length > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-semibold animate-pulse">{overdueReceivables.length} lewat jatuh tempo</span>
                )}
              </h2>
              {(role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)) && (
                <button onClick={() => setShowReceivableForm(v => !v)} className="btn-secondary text-xs">
                  {showReceivableForm ? 'Tutup' : '+ Tambah Piutang'}
                </button>
              )}
            </div>

            {pendingSummary && pendingSummary.pendingCount > 0 && (
              <Link href="/invoice" className="block p-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-100">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-gray-500">Belum ditagih (estimasi) — project selesai {pendingSummary.windowDays} hari terakhir, belum ada invoice</p>
                    <p className="text-lg font-bold text-indigo-700">{formatRupiah(pendingSummary.pendingValue)}</p>
                    <p className="text-xs text-gray-400">
                      {pendingSummary.pendingCount} project{pendingSummary.pendingNoValue > 0 && ` · ${pendingSummary.pendingNoValue} belum ada nilainya`} · belum termasuk piutang di bawah
                    </p>
                  </div>
                  <span className="text-xs font-medium text-indigo-700 shrink-0">Buka Invoice →</span>
                </div>
              </Link>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-orange-50">
                <p className="text-xs text-gray-500">Belum Dibayar</p>
                <p className="text-lg font-bold text-orange-600">{formatRupiah(receivables.totalUnpaid)}</p>
                <p className="text-xs text-gray-400">{receivables.receivables.filter(r => r.status === 'UNPAID' && !r.isVirtual).length} invoice</p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50">
                <p className="text-xs text-gray-500">Sudah Dibayar</p>
                <p className="text-lg font-bold text-emerald-600">{formatRupiah(receivables.totalPaid)}</p>
                <p className="text-xs text-gray-400">{receivables.receivables.filter(r => r.status === 'PAID').length} invoice</p>
              </div>
            </div>

            {/* Search & Filter */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
                <input
                  className="input pl-8 text-sm"
                  placeholder="Cari klien, project, no. invoice, PO..."
                  value={receivableSearch}
                  onChange={e => setReceivableSearch(e.target.value)}
                />
                {receivableSearch && (
                  <button aria-label="Kosongkan pencarian" onClick={() => setReceivableSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">✕</button>
                )}
              </div>
              <div className="flex gap-1 flex-wrap">
                {[
                  { key: 'ALL', label: 'Semua' },
                  { key: 'UNPAID', label: 'Belum Lunas' },
                  { key: 'OVERDUE', label: '⚠ Lewat Tenggat' },
                  { key: 'PAID', label: 'Lunas' },
                  { key: 'DRAFT', label: 'Draft' },
                ].map(f => (
                  <button
                    key={f.key}
                    onClick={() => setReceivableFilter(f.key)}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${receivableFilter === f.key ? 'bg-cyan-700 text-white border-cyan-600' : 'bg-white text-gray-600 border-gray-200 hover:border-cyan-300'}`}
                  >{f.label}</button>
                ))}
              </div>
            </div>
            {filteredReceivables.length !== sortedReceivables.length && (
              <p className="text-xs text-gray-400">Menampilkan {filteredReceivables.length} dari {sortedReceivables.length} piutang</p>
            )}

            {showReceivableForm && (role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)) && (
              <form onSubmit={submitReceivable} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-gray-50 border border-gray-100">
                <div className="sm:col-span-2">
                  <ClientPicker label="Klien *"
                    value={receivableForm.clientId ? { id: receivableForm.clientId, name: receivableForm.clientName } : null}
                    onChange={c => setReceivableForm(f => ({ ...f, clientId: c.id, clientName: c.name }))} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Nama Project (versi finance)</label>
                  <input aria-label="Nama Project (versi finance)" className="input" value={receivableForm.financeProjectName} onChange={e => setReceivableForm(f => ({ ...f, financeProjectName: e.target.value }))} placeholder="Nama project seperti di invoice klien (opsional)" />
                </div>
                <div>
                  <label className="label">No. Invoice</label>
                  <input aria-label="No. Invoice" className="input" value={receivableForm.invoiceNumber} onChange={e => setReceivableForm(f => ({ ...f, invoiceNumber: e.target.value }))} placeholder="cth. WTM/EVENT/INV/2026/021/25" />
                </div>
                <div>
                  <label className="label">No. PO Klien</label>
                  <input aria-label="No. PO Klien" className="input" value={receivableForm.poNumber} onChange={e => setReceivableForm(f => ({ ...f, poNumber: e.target.value }))} placeholder="opsional" />
                </div>
                <div>
                  <label className="label">No. Faktur Pajak</label>
                  <input aria-label="No. Faktur Pajak" className="input" value={receivableForm.taxInvoiceNumber} onChange={e => setReceivableForm(f => ({ ...f, taxInvoiceNumber: e.target.value }))} placeholder="opsional" />
                </div>
                <div>
                  <label className="label">Nominal (Rp) *</label>
                  <ThousandsInput className="input" value={receivableForm.amount} onChange={v => setReceivableForm(f => ({ ...f, amount: v }))} placeholder="0" />
                </div>
                <div>
                  <label className="label">Tanggal Invoice</label>
                  <input aria-label="Tanggal Invoice" type="date" className="input" value={receivableForm.issueDate} onChange={e => setReceivableForm(f => ({ ...f, issueDate: e.target.value }))} />
                </div>
                <div>
                  <label className="label">Jatuh Tempo</label>
                  <input aria-label="Jatuh Tempo" type="date" className="input" value={receivableForm.dueDate} onChange={e => setReceivableForm(f => ({ ...f, dueDate: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Catatan</label>
                  <input aria-label="Catatan" className="input" value={receivableForm.notes} onChange={e => setReceivableForm(f => ({ ...f, notes: e.target.value }))} placeholder="opsional" />
                </div>
                <div className="sm:col-span-2 flex gap-2">
                  <button type="submit" className="btn-primary text-sm" disabled={savingReceivable}>{savingReceivable ? 'Menyimpan...' : 'Simpan'}</button>
                  <button type="button" onClick={() => setShowReceivableForm(false)} className="btn-secondary text-sm">Batal</button>
                </div>
              </form>
            )}

            {filteredReceivables.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-4">
                {receivableSearch || receivableFilter !== 'ALL' ? 'Tidak ada hasil yang sesuai' : 'Belum ada catatan piutang'}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredReceivables.map(r => {
                  const overdue = r.status === 'UNPAID' && !r.isVirtual && r.dueDate && new Date(r.dueDate) < new Date()
                  const canAct = role === 'OWNER' || role === 'FINANCE' || isFinanceDirector(session.user)
                  return (
                    <div key={r.id} className={`rounded-xl border p-3 transition-colors ${r.isVirtual ? 'border-dashed border-cyan-300 bg-cyan-50/60' : overdue ? 'border-red-200 bg-red-50/40' : r.status === 'PAID' ? 'border-emerald-100 bg-emerald-50/40' : 'border-gray-100 hover:bg-gray-50'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {r.isVirtual && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-100 text-cyan-700 font-semibold border border-cyan-200">Draft</span>}
                            {r.status === 'PAID' && !r.isVirtual && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">Lunas ✓</span>}
                            {r.status === 'PAID' && r.paidWithoutKas && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600" title="Lunas dicatat tanpa membuat Kas Masuk — pembayarannya sudah tercatat di kas secara terpisah">kas dicatat terpisah</span>}
                            {overdue && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-medium animate-pulse">⚠ Lewat Tenggat</span>}
                            <p className="text-sm font-semibold text-gray-800">{r.clientName}</p>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {r.financeProjectName || r.project?.name}
                            {r.project && <span className="text-gray-400"> · {r.project.code}</span>}
                          </p>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                            {r.invoiceNumber && <span className="text-[11px] text-gray-500">Invoice: <span className="font-medium">{r.invoiceNumber}</span></span>}
                            {r.poNumber && <span className="text-[11px] text-gray-500">PO: <span className="font-medium">{r.poNumber}</span></span>}
                            {r.taxInvoiceNumber && <span className="text-[11px] text-gray-500">Faktur Pajak: <span className="font-medium">{r.taxInvoiceNumber}</span></span>}
                            {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-indigo-600 hover:underline">📎 {r.fileName || 'Lampiran'}</a>}
                          </div>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            {r.dueDate ? `Jatuh tempo ${new Date(r.dueDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })}` : ''}
                            {r.status === 'PAID' && r.paidAt ? `${r.dueDate ? ' · ' : ''}Dibayar ${new Date(r.paidAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}` : ''}
                            {r.notes ? ` · ${r.notes}` : ''}
                            {r.pphAmount > 0 && <span className="text-orange-500"> · PPh {formatRupiah(r.pphAmount)}</span>}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-gray-800">{formatRupiah(r.amount)}</p>
                          {r.status === 'PAID' && r.paidAmount && r.paidAmount !== r.amount && (
                            <p className="text-[11px] text-emerald-600">Diterima {formatRupiah(r.paidAmount)}</p>
                          )}
                        </div>
                      </div>
                      {canAct && (
                        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-gray-100/80">
                          {r.isVirtual ? (
                            <button onClick={() => confirmDraft(r)} className="text-xs px-2.5 py-1 rounded-md bg-cyan-100 text-cyan-700 hover:bg-cyan-200 font-medium">+ Buat Invoice</button>
                          ) : r.status === 'PAID' ? (
                            <button onClick={() => markUnpaid(r)} className="text-xs text-gray-400 hover:text-orange-500">Batalkan Lunas</button>
                          ) : (
                            <button onClick={() => openPayModal(r)} className="text-xs px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-700 hover:bg-emerald-200 font-medium">✓ Tandai Lunas</button>
                          )}
                          {!r.isVirtual && (
                            confirmDeleteReceivableId === r.id ? (
                              <span className="inline-flex items-center gap-1 ml-auto">
                                <button onClick={() => removeReceivable(r.id)} className="text-xs px-1.5 py-0.5 rounded bg-red-500 text-white">Hapus</button>
                                <button onClick={() => setConfirmDeleteReceivableId(null)} className="text-xs text-gray-400 hover:underline">Batal</button>
                              </span>
                            ) : (
                              <button onClick={() => setConfirmDeleteReceivableId(r.id)} className="text-xs text-gray-400 hover:text-red-500 ml-auto">Hapus</button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        </> /* end TAB FINANCE */}

        {/* ══════════════════════════════════════════════════════════════
            TAB: LAPORAN (Owner / Director)
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'laporan' && <>

        {/* ── 4. FORECAST KEBUTUHAN DANA VENDOR ── */}
        {cashflow && (
          <div className="card p-4 space-y-3 border-t-4 border-orange-400">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center text-xs">💸</span>
                Forecast Kebutuhan Dana Vendor
              </h2>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-gray-900">Total: {formatRupiah(cashflow.grandTotal)}</span>
                <button
                  onClick={() => exportCsv('cashflow-forecast.csv', cashflow.months.flatMap(m => m.items.map(it => ({
                    Bulan: m.month, Tanggal: it.neededDate?.slice(0, 10), Project: it.project.code,
                    Komponen: it.label, Jumlah: it.amount, Status: it.isActual ? 'Aktual' : 'Forecast',
                  }))))}
                  className="text-xs text-brand-600 hover:text-brand-700 font-medium underline-offset-2 hover:underline"
                >Export CSV</button>
              </div>
            </div>
            {cashflow.months.length === 0 && <p className="text-sm text-gray-400">Belum ada jadwal kebutuhan dana.</p>}
            {cashflow.months.map(m => (
              <div key={m.month} className="border border-gray-100 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-700">
                    {new Date(m.month + '-01').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
                  </span>
                  <span className="text-sm font-bold text-brand-700">{formatRupiah(m.total)}</span>
                </div>
                <div className="space-y-1">
                  {m.items.map(it => (
                    <div key={it.id} className="flex items-center justify-between text-xs text-gray-600">
                      <span>
                        {new Date(it.neededDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })} · {it.project.code} — {it.project.name} — {it.label}
                        {it.isActual && <span className="ml-1 text-emerald-600">(aktual)</span>}
                      </span>
                      <span className="font-medium text-gray-800">{formatRupiah(it.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── 5. ANALYTICS: Revenue, Margin, Profitabilitas ── */}
        {/* Hanya OWNER, FINANCE (Antoni), dan DIRECTOR (termasuk Direktur Finance) */}
        {(role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)) && profitability && profitability.byClient.length > 0 && (
          <RevenuePerClientCard rows={profitability.byClient} rowsByDivision={profitability.byClientDivision} />
        )}
        {(role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)) && marginReport && marginReport.divisions.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-200">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center text-xs">📊</span>
                Laporan Margin per Divisi
              </h2>
              <button
                onClick={() => exportCsv('laporan-margin.csv', marginReport.divisions.flatMap(d => d.projects.map(p => ({
                  Divisi: DIVISION_LABEL[d.division] || d.division, Kode: p.code, Project: p.name, Status: p.status,
                  NilaiProject: p.projectValue, ForecastBiaya: p.forecastCost, AktualBiaya: p.actualCost,
                  MarginForecast: p.marginForecast, MarginAktual: p.marginActual,
                }))))}
                className="text-xs text-brand-600 hover:text-brand-700 font-medium underline-offset-2 hover:underline"
              >Export CSV</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {marginReport.divisions.map(d => (
                <div key={d.division} className="rounded-2xl bg-gradient-to-br from-brand-50 to-orange-50 border border-brand-100 p-4 space-y-3 shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900">{DIVISION_LABEL[d.division] || d.division}</h3>
                    <span className="text-xs text-gray-500">{d.projects.length} project</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><p className="text-xs text-gray-500">Total Nilai Project</p><p className="font-bold text-gray-900">{formatRupiah(d.totalValue)}</p></div>
                    <div><p className="text-xs text-gray-500">Total Biaya (Aktual)</p><p className="font-bold text-gray-900">{formatRupiah(d.totalActualCost)}</p></div>
                    <div><p className="text-xs text-gray-500">Margin (Forecast)</p><p className={clsx('font-bold', d.totalMarginForecast >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatRupiah(d.totalMarginForecast)}</p></div>
                    <div><p className="text-xs text-gray-500">Margin (Aktual)</p><p className={clsx('font-bold', d.totalMarginActual >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatRupiah(d.totalMarginActual)}</p></div>
                  </div>
                  <details className="text-xs">
                    <summary className="cursor-pointer text-brand-700 font-medium hover:text-brand-800 select-none">Detail per project</summary>
                    <div className="mt-2 space-y-1.5">
                      {d.projects.map(p => (
                        <div key={p.id} className="flex items-center justify-between bg-white/60 rounded-lg px-2 py-1.5">
                          <span className="text-gray-700">{p.code} — {p.name}</span>
                          <span className={clsx('font-semibold', p.marginActual >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatRupiah(p.marginActual)}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              ))}
            </div>
          </div>
        )}
        {(role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)) && profitability && (profitability.byClient.length > 0 || profitability.byCategory.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ProfitabilityCard title="Profitabilitas per Klien" rows={profitability.byClient} labelMap={null} />
            <ProfitabilityCard title="Profitabilitas per Kategori" rows={profitability.byCategory} labelMap={CATEGORY_LABEL} />
          </div>
        )}
        {(role === 'OWNER' || role === 'FINANCE' || role === 'DIRECTOR' || isFinanceDirector(session.user)) && profitability && profitability.byProject?.length > 0 && (
          <ProfitabilityByProjectCard rows={profitability.byProject} />
        )}

        </> /* end TAB LAPORAN */}

        {/* ══════════════════════════════════════════════════════════════
            TAB: PM — Section 6: Forecast Budget (tool kerja PM)
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'pm' && <>

        {/* ── 6. FORECAST BUDGET per PROJECT ── */}
        <div className="card p-4 space-y-3 border-t-4 border-blue-400">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center text-xs">📋</span>
              Forecast Budget per Project
            </h2>
            {budgetProjectId && budgetItems.length > 0 && (
              <button
                onClick={() => exportCsv(`budget-${budgetProjectId}.csv`, budgetItems.map(b => ({
                  Komponen: b.label,
                  Forecast: b.quotedAmount,
                  Aktual: b.actualAmount ?? '',
                  TanggalDibutuhkan: b.neededDate || '',
                  Status: BUDGET_ITEM_STATUS_LABEL[b.paymentStatus] || b.paymentStatus,
                  Diajukan: b.requestedTotal,
                  Dibayar: b.paidTotal,
                  Sisa: b.remaining,
                  Catatan: b.note || '',
                })))}
                className="text-xs text-brand-600 hover:text-brand-700 font-medium underline-offset-2 hover:underline"
              >Export CSV</button>
            )}
          </div>
          <select className="select" value={budgetProjectId} onChange={e => loadBudget(e.target.value)}>
            <option value="">Pilih project...</option>
            {myProjects.map(p => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>

          {budgetProjectId && budgetLoading && <p className="text-sm text-gray-400">Memuat...</p>}

          {/* ── Tab selector: Forecast | Pengeluaran Aktual ── */}
          {budgetProjectId && !budgetLoading && (
            <div className="flex rounded-xl overflow-hidden border border-gray-200 w-fit">
              {[['forecast','📋 Forecast Budget'], ['expenses','💸 Pengeluaran Aktual']].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setBudgetActiveTab(key)}
                  className={`px-4 py-2 text-xs font-semibold transition-colors ${budgetActiveTab === key ? 'bg-violet-600 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}
                >
                  {label}
                  {key === 'expenses' && directExpenses.length > 0 && (
                    <span className="ml-1.5 bg-violet-100 text-violet-700 rounded-full px-1.5 py-0.5 text-[10px]">{directExpenses.length}</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* ── PANEL: Pengeluaran Aktual (Direct Expenses) ── */}
          {budgetProjectId && !budgetLoading && budgetActiveTab === 'expenses' && (
            <div className="space-y-3">
              {/* Summary: total pengeluaran vs forecast */}
              {(() => {
                const totalDE   = directExpenses.reduce((s, e) => s + e.amount, 0)
                const totalFore = budgetItems.filter(b => !b.isTitipan).reduce((s, b) => s + (b.quotedAmount || 0), 0)
                const totalPaid = budgetItems.reduce((s, b) => s + (b.paidTotal || 0), 0)
                const totalAll  = totalDE + totalPaid
                return (
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-blue-50 border border-blue-100 p-3">
                      <p className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Forecast Budget</p>
                      <p className="text-lg font-bold text-blue-700 mt-0.5">{formatRupiah(totalFore)}</p>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
                      <p className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Dibayar via PR</p>
                      <p className="text-lg font-bold text-amber-700 mt-0.5">{formatRupiah(totalPaid)}</p>
                    </div>
                    <div className="rounded-xl bg-purple-50 border border-purple-100 p-3">
                      <p className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Input Manual / Import</p>
                      <p className="text-lg font-bold text-purple-700 mt-0.5">{formatRupiah(totalDE)}</p>
                    </div>
                  </div>
                )
              })()}

              {/* Action bar */}
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setShowExpenseForm(v => !v)} className="btn-secondary text-xs">
                  {showExpenseForm ? 'Tutup Form' : '+ Tambah Pengeluaran'}
                </button>
                <button onClick={downloadExpenseTemplate} className="text-xs text-brand-600 hover:underline font-medium">
                  ⬇ Unduh Template Excel
                </button>
                <label className="text-xs text-brand-600 hover:underline cursor-pointer font-medium">
                  {importingExpenses ? 'Mengimport...' : '⬆ Import dari Excel'}
                  <input type="file" accept=".xlsx,.xls,.csv" className="hidden"
                    onChange={e => { if (e.target.files[0]) importExpensesFromExcel(e.target.files[0]); e.target.value = '' }}
                    disabled={importingExpenses}
                  />
                </label>
                {directExpenses.length > 0 && (
                  <button
                    onClick={() => exportCsv(`pengeluaran-${budgetProjectId}.csv`, directExpenses.map(e => ({
                      Tanggal: e.date ? new Date(e.date).toLocaleDateString('id-ID') : '',
                      Deskripsi: e.description, Kategori: EXPENSE_CATEGORY_LABEL[e.category] || e.category,
                      Nominal: e.amount, Vendor: e.vendor || '', Catatan: e.notes || '',
                      Sumber: e.source, Dicatat: e.createdBy?.name || '',
                    })))}
                    className="text-xs text-gray-400 hover:text-brand-600 hover:underline ml-auto"
                  >Export CSV</button>
                )}
              </div>

              {/* Form tambah pengeluaran */}
              {showExpenseForm && (
                <form onSubmit={saveExpense} className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-gray-50 border border-gray-200 p-4">
                  <div className="sm:col-span-2">
                    <label className="label">Deskripsi *</label>
                    <input aria-label="Deskripsi" className="input" value={expenseForm.description} onChange={e => setExpenseForm(f => ({...f, description: e.target.value}))} placeholder="cth. Sewa mobil operasional, catering tim, dll" required />
                  </div>
                  <div>
                    <label className="label">Nominal (Rp) *</label>
                    <ThousandsInput className="input" value={expenseForm.amount} onChange={v => setExpenseForm(f => ({...f, amount: v}))} placeholder="0" />
                  </div>
                  <div>
                    <label className="label">Kategori</label>
                    <select aria-label="Kategori" className="select" value={expenseForm.category} onChange={e => setExpenseForm(f => ({...f, category: e.target.value}))}>
                      {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{EXPENSE_CATEGORY_LABEL[c]}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Tanggal Pengeluaran</label>
                    <input aria-label="Tanggal Pengeluaran" type="date" className="input" value={expenseForm.date} onChange={e => setExpenseForm(f => ({...f, date: e.target.value}))} />
                  </div>
                  <div>
                    <label className="label">Vendor / Penerima</label>
                    <input aria-label="Vendor / Penerima" className="input" value={expenseForm.vendor} onChange={e => setExpenseForm(f => ({...f, vendor: e.target.value}))} placeholder="opsional" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Catatan</label>
                    <input aria-label="Catatan" className="input" value={expenseForm.notes} onChange={e => setExpenseForm(f => ({...f, notes: e.target.value}))} placeholder="opsional" />
                  </div>
                  <div className="sm:col-span-2 flex gap-2">
                    <button type="submit" className="btn-primary text-sm" disabled={savingExpense}>{savingExpense ? 'Menyimpan...' : 'Simpan'}</button>
                    <button type="button" onClick={() => setShowExpenseForm(false)} className="btn-secondary text-sm">Batal</button>
                  </div>
                </form>
              )}

              {/* List pengeluaran */}
              {expenseLoading && <p className="text-sm text-gray-400">Memuat...</p>}
              {!expenseLoading && directExpenses.length === 0 && !showExpenseForm && (
                <div className="rounded-xl border-2 border-dashed border-gray-200 p-8 text-center">
                  <p className="text-sm text-gray-400">Belum ada pengeluaran dicatat</p>
                  <p className="text-xs text-gray-300 mt-1">Tambah manual atau import dari Excel</p>
                </div>
              )}
              {directExpenses.length > 0 && (
                <div className="space-y-1.5">
                  {/* Group by category */}
                  {Object.entries(
                    directExpenses.reduce((acc, e) => {
                      const cat = e.category || 'OPERATIONAL_OTHER'
                      if (!acc[cat]) acc[cat] = []
                      acc[cat].push(e)
                      return acc
                    }, {})
                  ).map(([cat, items]) => (
                    <div key={cat}>
                      <div className="flex items-center justify-between px-2 py-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{EXPENSE_CATEGORY_LABEL[cat] || cat}</span>
                        <span className="text-xs font-semibold text-gray-600">{formatRupiah(items.reduce((s,e) => s + e.amount, 0))}</span>
                      </div>
                      {items.map(e => (
                        <div key={e.id} className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${e.source === 'import' ? 'border-blue-100 bg-blue-50/40' : e.source === 'historical' ? 'border-amber-100 bg-amber-50/40' : 'border-gray-100'}`}>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-gray-800">{e.description}</span>
                              {e.source !== 'manual' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600 font-medium">{e.source}</span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-x-3 text-gray-400 mt-0.5">
                              {e.date && <span>{new Date(e.date).toLocaleDateString('id-ID', { dateStyle: 'medium' })}</span>}
                              {e.vendor && <span>· {e.vendor}</span>}
                              {e.notes && <span>· {e.notes}</span>}
                              <span className="text-gray-300">· {e.createdBy?.name}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-bold text-gray-900">{formatRupiah(e.amount)}</p>
                            {confirmDeleteExpenseId === e.id ? (
                              <span className="inline-flex gap-1 mt-0.5">
                                <button onClick={() => deleteExpense(e.id)} className="text-[10px] px-1.5 py-0.5 rounded bg-red-500 text-white">Hapus</button>
                                <button onClick={() => setConfirmDeleteExpenseId(null)} className="text-[10px] text-gray-400 hover:underline">Batal</button>
                              </span>
                            ) : (
                              <button onClick={() => setConfirmDeleteExpenseId(e.id)} className="text-[10px] text-gray-300 hover:text-red-400 mt-0.5">hapus</button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                  <div className="flex justify-between items-center pt-2 border-t border-gray-200 font-bold text-sm">
                    <span className="text-gray-700">Total Pengeluaran Manual/Import</span>
                    <span className="text-purple-700">{formatRupiah(directExpenses.reduce((s,e) => s + e.amount, 0))}</span>
                  </div>
                </div>
              )}

              {/* Tip: import Excel */}
              <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 space-y-1.5">
                <p className="text-xs font-bold text-blue-800">💡 Cara import pengeluaran dari Excel</p>
                <ol className="text-xs text-blue-700 space-y-0.5 list-decimal list-inside">
                  <li>Klik <strong>"⬇ Unduh Template Excel"</strong> di atas untuk mendapatkan file template</li>
                  <li>Isi pengeluaran di sheet <strong>"Pengeluaran"</strong> — satu baris = satu item pengeluaran</li>
                  <li>Lihat sheet <strong>"Referensi Kategori"</strong> untuk daftar kategori yang valid</li>
                  <li>Klik <strong>"⬆ Import dari Excel"</strong> dan pilih file yang sudah diisi</li>
                </ol>
                <p className="text-[11px] text-blue-500">Kolom wajib: Deskripsi dan Nominal. Kolom lain opsional.</p>
              </div>
            </div>
          )}

          {/* Banner: Quotation WON ditemukan → tawarkan auto-import */}
          {budgetProjectId && !budgetLoading && budgetActiveTab === 'forecast' && linkedQuotation && budgetMeta.canEditBudget && !budgetMeta.budgetLockedAt && !forecastLocked && (

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-violet-50 border border-violet-200 px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg shrink-0">📄</span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-violet-900">Quotation terhubung ditemukan</p>
                  <p className="text-xs text-violet-600 truncate">
                    {linkedQuotation.quotationNumber} · {linkedQuotation.clientName} · {linkedQuotation.eventName}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link href={`/quotation/${linkedQuotation.id}`} target="_blank" className="text-xs text-violet-600 hover:text-violet-800 underline">Buka Quotation ↗</Link>
                <button
                  onClick={importFromQuotation}
                  disabled={importingQuotation}
                  className="text-xs px-3 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 font-semibold disabled:opacity-60"
                >
                  {importingQuotation ? 'Mengimpor...' : '📥 Import Item dari Quotation'}
                </button>
              </div>
            </div>
          )}

          {budgetProjectId && !budgetLoading && budgetActiveTab === 'forecast' && (
            <div className="space-y-2">
              {budgetMeta.budgetLockedAt ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                  <span>
                    🔒 Forecast dikunci oleh <strong>{budgetMeta.budgetLockedBy?.name || '-'}</strong> pada{' '}
                    {new Date(budgetMeta.budgetLockedAt).toLocaleDateString('id-ID')}. Hanya nilai aktual & catatan yang bisa diubah.
                  </span>
                  {budgetMeta.canLockBudget && (
                    <button onClick={() => toggleLockBudget(false)} className="btn-secondary text-xs shrink-0">Buka Kunci</button>
                  )}
                </div>
              ) : (
                budgetMeta.canLockBudget && budgetItems.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-xs text-gray-600">
                    <span>Forecast belum dikunci — masih bisa diubah bebas.</span>
                    {confirmLockBudget ? (
                      <span className="inline-flex items-center gap-2 shrink-0">
                        <span className="text-amber-700">Yakin kunci?</span>
                        <button onClick={() => doLockBudget('lock')} className="px-2 py-1 rounded bg-amber-500 text-white text-xs">Ya, Kunci</button>
                        <button onClick={() => setConfirmLockBudget(false)} className="px-2 py-1 rounded bg-gray-100 text-gray-600 text-xs">Batal</button>
                      </span>
                    ) : (
                      <button onClick={() => toggleLockBudget(true)} className="btn-secondary text-xs shrink-0">🔒 Kunci Forecast</button>
                    )}
                  </div>
                )
              )}
              {forecastLocked && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700">
                  <span>✓ Forecast budget tersimpan dan terkunci. Klik "Edit" untuk mengubah.</span>
                  <button onClick={() => setBudgetEditing(true)} className="btn-secondary text-xs shrink-0">Edit</button>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-gray-100">
                <div className="flex-1">
                  <label className="text-sm font-semibold text-gray-700">No. Quotation</label>
                  <p className="text-xs text-gray-400 mt-0.5">Format: WTM/[DIVISI]/QUOT/[TAHUN]/[NO. URUT] — sesuai penomoran quotation tim Event, agar mudah disandingkan oleh Finance.</p>
                </div>
                <input
                  type="text"
                  className="input w-56"
                  value={quotationNumber}
                  onChange={e => setQuotationNumber(e.target.value)}
                  disabled={!budgetMeta.canEditProjectValue || forecastLocked}
                  placeholder="cth. WTM/EVENT/QUOT/2026/059"
                />
              </div>
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-gray-100">
                <div className="flex-1">
                  <label className="text-sm font-semibold text-gray-700">File Quotation</label>
                  <p className="text-xs text-gray-400 mt-0.5">Unggah dokumen quotation (PDF/gambar) sebagai lampiran resmi, lalu lengkapi rincian item di tabel forecast di bawah.</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {quotationFileUrl && (
                    <a href={quotationFileUrl} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline max-w-[10rem] truncate">
                      {quotationFileName || 'Lihat file'}
                    </a>
                  )}
                  {budgetMeta.canEditProjectValue && !forecastLocked && (
                    <>
                      <label className="btn-secondary text-xs cursor-pointer">
                        {uploadingQuotation ? 'Mengunggah...' : quotationFileUrl ? 'Ganti File' : 'Unggah File'}
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={handleQuotationFileUpload} disabled={uploadingQuotation} />
                      </label>
                      <button type="button" onClick={saveQuotationLink} className="btn-secondary text-xs" title="Untuk file besar: simpan link Google Drive">
                        🔗 {quotationFileUrl ? 'Ganti dgn link' : 'Pakai link Drive'}
                      </button>
                      {quotationFileUrl && (
                        confirmDeleteQuotation ? (
                          <span className="inline-flex items-center gap-1">
                            <button type="button" onClick={removeQuotationFile} className="text-xs px-1.5 py-0.5 rounded bg-red-500 text-white">Hapus</button>
                            <button type="button" onClick={() => setConfirmDeleteQuotation(false)} className="text-xs text-gray-400 hover:underline">Batal</button>
                          </span>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteQuotation(true)} className="text-xs text-red-500 hover:underline">Hapus</button>
                        )
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-gray-100">
                <label className="text-sm font-semibold text-gray-700 flex-1">Nilai Project (Rp)</label>
                <ThousandsInput
                  className="input w-40"
                  value={projectValue}
                  onChange={v => setProjectValue(v)}
                  disabled={!budgetMeta.canEditProjectValue || forecastLocked}
                  placeholder="0"
                />
              </div>
              {estimasiBudgetProject != null && (
                <div className="flex items-center justify-between gap-3 pb-2 border-b border-gray-100">
                  <div>
                    <p className="text-sm font-semibold text-gray-700">Estimasi Total Budget</p>
                    <p className="text-xs text-gray-400">Plafon kebutuhan belanja (diisi PM)</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-gray-800">{formatRupiah(estimasiBudgetProject)}</p>
                    {projectValue && (() => {
                      const rev = parseFloat(projectValue) || 0
                      const margin = rev - estimasiBudgetProject
                      const pct = rev > 0 ? Math.round((margin / rev) * 100) : 0
                      return (
                        <p className={`text-xs font-semibold ${margin >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          Est. margin: {margin >= 0 ? '+' : ''}{pct}%
                        </p>
                      )
                    })()}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-gray-100">
                <label className="text-sm text-gray-600 flex items-center gap-2 flex-1">
                  <input
                    type="checkbox"
                    checked={includesPpn}
                    onChange={e => setIncludesPpn(e.target.checked)}
                    disabled={!budgetMeta.canEditProjectValue || forecastLocked}
                  />
                  Nilai di atas belum termasuk PPN 11%
                </label>
                {includesPpn && (
                  <div className="text-right">
                    <p className="text-xs text-gray-400">PPN 11%: {formatRupiah((parseFloat(projectValue) || 0) * 0.11)}</p>
                    <p className="text-sm font-semibold text-gray-700">
                      Total termasuk PPN: {formatRupiah((parseFloat(projectValue) || 0) * 1.11)}
                    </p>
                  </div>
                )}
              </div>
              <div className="overflow-x-auto -mx-1">
              <div className="min-w-[1000px]">
              <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-2 text-xs font-semibold text-gray-500 px-1">
                <span className="col-span-2">Komponen (sesuai quotation)</span>
                <span className="col-span-1">Qty</span>
                <span className="col-span-2">Harga Satuan</span>
                <span className="col-span-2">Kategori</span>
                <span className="col-span-2">Forecast (Rp)</span>
                <span className="col-span-2">Aktual Modal (Rp)</span>
                <span className="col-span-1">Tgl Butuh</span>
                <span className="col-span-1 text-center">Modal Awal</span>
                <span className="col-span-2">Catatan</span>
                <span className="col-span-1"></span>
              </div>
              {budgetItems.map((item, idx) => (
                <div key={item.id || idx} className="border-b border-gray-50 py-1 last:border-0">
                  {/* ── Baris input utama ── */}
                  <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-2 items-center">
                    <input
                      className="input col-span-2"
                      value={item.label}
                      onChange={e => updateBudgetRow(idx, { label: e.target.value })}
                      placeholder="cth. Sewa Venue"
                      disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                    />
                    <input
                      type="number"
                      className="input col-span-1"
                      value={item.qty ?? ''}
                      onChange={e => updateBudgetRow(idx, { qty: e.target.value })}
                      placeholder="1"
                      disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                    />
                    <ThousandsInput
                      className="input col-span-2"
                      value={item.unitPrice ?? ''}
                      onChange={v => updateBudgetRow(idx, { unitPrice: v })}
                      placeholder="0"
                      disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                    />
                    <select
                      className="select col-span-2"
                      value={item.category || 'OPERATIONAL_OTHER'}
                      onChange={e => updateBudgetRow(idx, { category: e.target.value })}
                      disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                    >
                      {EXPENSE_CATEGORIES.map(c => (
                        <option key={c} value={c}>{EXPENSE_CATEGORY_LABEL[c]}</option>
                      ))}
                    </select>
                    <ThousandsInput
                      className="input col-span-2"
                      value={item.quotedAmount || ''}
                      onChange={v => updateBudgetRow(idx, { quotedAmount: v })}
                      placeholder="0"
                      disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                    />
                    <ThousandsInput
                      className="input col-span-2"
                      value={item.actualAmount ?? ''}
                      onChange={v => updateBudgetRow(idx, { actualAmount: v })}
                      placeholder="0"
                      disabled={!budgetMeta.canEditBudget}
                    />
                    <input
                      type="date"
                      className="input col-span-1"
                      value={item.neededDate || ''}
                      onChange={e => updateBudgetRow(idx, { neededDate: e.target.value })}
                      disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                    />
                    <div className="col-span-1 flex items-center justify-center">
                      <input
                        type="checkbox"
                        title="Tandai jika komponen ini butuh dana awal/modal kerja sebelum project berjalan"
                        checked={!!item.needsUpfrontFunding}
                        onChange={e => updateBudgetRow(idx, { needsUpfrontFunding: e.target.checked })}
                        disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                      />
                    </div>
                    <input
                      className="input col-span-2"
                      value={item.note || ''}
                      onChange={e => updateBudgetRow(idx, { note: e.target.value })}
                      placeholder="cth. selisih melebihi forecast"
                      disabled={!budgetMeta.canNote}
                    />
                    {/* Kolom Hapus — selalu 1 slot agar grid selalu 16 kolom */}
                    <div className="col-span-1 flex items-center">
                      {budgetMeta.canEditBudget && !budgetMeta.budgetLockedAt && !forecastLocked && (
                        confirmDeleteBudgetIdx === idx ? (
                          <span className="inline-flex items-center gap-1">
                            <button onClick={() => { removeBudgetRow(idx); setConfirmDeleteBudgetIdx(null) }} className="text-xs px-1.5 py-0.5 rounded bg-red-500 text-white">Ya</button>
                            <button onClick={() => setConfirmDeleteBudgetIdx(null)} className="text-xs text-gray-400 hover:underline">Batal</button>
                          </span>
                        ) : (
                          <button onClick={() => setConfirmDeleteBudgetIdx(idx)} className="text-red-500 text-xs hover:underline">Hapus</button>
                        )
                      )}
                    </div>
                  </div>

                  {/* ── Status pembayaran (di bawah baris input, full width) ── */}
                  {item.id && (
                    <div className="flex items-center gap-2 flex-wrap text-xs text-gray-500 mt-1 px-0.5">
                      <span className={clsx('px-2 py-0.5 rounded-full font-medium', BUDGET_ITEM_STATUS_COLOR[item.paymentStatus] || 'bg-gray-100 text-gray-600')}>
                        {BUDGET_ITEM_STATUS_LABEL[item.paymentStatus] || item.paymentStatus}
                      </span>
                      <span>Diajukan: {formatRupiah(item.requestedTotal || 0)}</span>
                      <span>Dibayar: {formatRupiah(item.paidTotal || 0)}</span>
                      <span>Sisa: {formatRupiah(item.remaining)}</span>
                      {budgetMeta.canSeeTitipan && item.isTitipan && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">⚠ Titipan Klien</span>
                      )}
                    </div>
                  )}

                  {/* ── Panel titipan — hanya visible untuk role yang berhak ── */}
                  {budgetMeta.canSeeTitipan && (
                    <div className="mt-1 px-0.5">
                      <label className="inline-flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={!!item.isTitipan}
                          onChange={e => updateBudgetRow(idx, { isTitipan: e.target.checked, titipanEntries: item.titipanEntries || [] })}
                          disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                        />
                        <span className="text-amber-700 font-medium">Titipan Klien</span>
                        <span className="text-gray-400">(tidak masuk margin Watermark)</span>
                      </label>
                      {item.isTitipan && (
                        <div className="mt-1.5 ml-4 space-y-2">
                          <input
                            className="input text-xs w-full"
                            value={item.titipanNote || ''}
                            onChange={e => updateBudgetRow(idx, { titipanNote: e.target.value })}
                            placeholder="Catatan umum titipan (mis: hutang klien ke vendor lama)"
                            disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                          />
                          {/* Daftar vendor titipan */}
                          <div className="space-y-1">
                            {(item.titipanEntries || []).map((te, tIdx) => (
                              <div key={te.id || tIdx} className="flex gap-2 items-center flex-wrap">
                                <input
                                  className="input text-xs flex-1 min-w-[120px]"
                                  value={te.vendorName || ''}
                                  onChange={e => {
                                    const entries = [...(item.titipanEntries || [])]
                                    entries[tIdx] = { ...entries[tIdx], vendorName: e.target.value }
                                    updateBudgetRow(idx, { titipanEntries: entries })
                                  }}
                                  placeholder="Nama vendor"
                                  disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                                />
                                <ThousandsInput
                                  className="input text-xs w-32"
                                  value={te.amount || ''}
                                  onChange={v => {
                                    const entries = [...(item.titipanEntries || [])]
                                    entries[tIdx] = { ...entries[tIdx], amount: v }
                                    updateBudgetRow(idx, { titipanEntries: entries })
                                  }}
                                  placeholder="Nominal"
                                  disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                                />
                                <input
                                  className="input text-xs flex-1 min-w-[120px]"
                                  value={te.note || ''}
                                  onChange={e => {
                                    const entries = [...(item.titipanEntries || [])]
                                    entries[tIdx] = { ...entries[tIdx], note: e.target.value }
                                    updateBudgetRow(idx, { titipanEntries: entries })
                                  }}
                                  placeholder="Keterangan (mis: hutang dari project Agustus 2025)"
                                  disabled={!budgetMeta.canEditBudget || !!budgetMeta.budgetLockedAt || forecastLocked}
                                />
                                <label className="inline-flex items-center gap-1 text-xs text-gray-500">
                                  <input
                                    type="checkbox"
                                    checked={!!te.isPaid}
                                    onChange={e => {
                                      const entries = [...(item.titipanEntries || [])]
                                      entries[tIdx] = { ...entries[tIdx], isPaid: e.target.checked }
                                      updateBudgetRow(idx, { titipanEntries: entries })
                                    }}
                                    disabled={!budgetMeta.canEditBudget}
                                  />
                                  Lunas
                                </label>
                                {budgetMeta.canEditBudget && !budgetMeta.budgetLockedAt && !forecastLocked && (
                                  <button aria-label="Hapus"
                                    onClick={() => {
                                      const entries = (item.titipanEntries || []).filter((_, i) => i !== tIdx)
                                      updateBudgetRow(idx, { titipanEntries: entries })
                                    }}
                                    className="text-red-400 text-xs hover:text-red-600"
                                  >✕</button>
                                )}
                              </div>
                            ))}
                            {budgetMeta.canEditBudget && !budgetMeta.budgetLockedAt && !forecastLocked && (
                              <button
                                onClick={() => {
                                  const entries = [...(item.titipanEntries || []), { vendorName: '', amount: '', note: '', isPaid: false }]
                                  updateBudgetRow(idx, { titipanEntries: entries })
                                }}
                                className="text-xs text-amber-600 hover:underline"
                              >+ Tambah Vendor Titipan</button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {budgetMeta.canEditBudget && !budgetMeta.budgetLockedAt && !forecastLocked && (
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={addBudgetRow} className="btn-secondary text-xs">+ Tambah Komponen</button>
                  <button type="button" onClick={downloadBudgetCsvTemplate} className="text-xs text-brand-600 hover:underline">Unduh Template CSV</button>
                  <label className="text-xs text-brand-600 hover:underline cursor-pointer">
                    Import dari CSV (quotation lama)
                    <input type="file" accept=".csv" className="hidden" onChange={handleBudgetCsvImport} />
                  </label>
                </div>
              )}

              </div>{/* min-w */}
              </div>{/* overflow-x-auto */}

              {(() => {
                const murni = budgetItems.filter(b => !b.isTitipan)
                const titipanTotal = budgetItems.filter(b => b.isTitipan).reduce((sum, b) => sum + (parseFloat(b.quotedAmount) || 0), 0)
                const forecastMurni = murni.reduce((sum, b) => sum + (parseFloat(b.quotedAmount) || 0), 0)
                const aktualMurni = murni.reduce((sum, b) => sum + (parseFloat(b.actualAmount) || 0), 0)
                return (
                  <div className="pt-2 border-t border-gray-100 grid grid-cols-2 gap-y-1 text-sm">
                    <span className="font-semibold text-gray-900">Total Forecast (Quotation)</span>
                    <span className="font-bold text-gray-900 text-right">
                      {formatRupiah(budgetItems.reduce((sum, b) => sum + (parseFloat(b.quotedAmount) || 0), 0))}
                    </span>
                    {budgetMeta.canSeeTitipan && titipanTotal > 0 && (<>
                      <span className="text-amber-700 pl-3 text-xs">↳ Budget Murni Watermark</span>
                      <span className="text-amber-700 text-right text-xs">{formatRupiah(forecastMurni)}</span>
                      <span className="text-amber-700 pl-3 text-xs">↳ Pass-through Titipan Klien</span>
                      <span className="text-amber-700 text-right text-xs">{formatRupiah(titipanTotal)}</span>
                    </>)}
                    <span className="font-semibold text-gray-900">Total Aktual Modal</span>
                    <span className="font-bold text-gray-900 text-right">
                      {formatRupiah(budgetItems.reduce((sum, b) => sum + (parseFloat(b.actualAmount) || 0), 0))}
                    </span>
                    <span className="font-semibold text-amber-700">Selisih Forecast vs Aktual</span>
                    <span className="font-bold text-amber-700 text-right">
                      {formatRupiah(forecastMurni - aktualMurni)}
                    </span>
                    <span className="font-semibold text-sky-700">Total Kebutuhan Modal Awal</span>
                    <span className="font-bold text-sky-700 text-right">
                      {formatRupiah(
                        budgetItems.filter(b => b.needsUpfrontFunding).reduce((sum, b) => sum + (parseFloat(b.quotedAmount) || 0), 0)
                      )}
                    </span>
                  </div>
                )
              })()}

              {budgetMeta.canViewMargin && (() => {
                const murni = budgetItems.filter(b => !b.isTitipan)
                const titipanTotal = budgetItems.filter(b => b.isTitipan).reduce((sum, b) => sum + (parseFloat(b.quotedAmount) || 0), 0)
                const forecastMurni = murni.reduce((sum, b) => sum + (parseFloat(b.quotedAmount) || 0), 0)
                const aktualMurni = murni.reduce((sum, b) => sum + (parseFloat(b.actualAmount) || 0), 0)
                const pv = parseFloat(projectValue) || 0
                const revenueRiil = pv - titipanTotal
                return (
                  <div className="pt-2 border-t border-gray-100 grid grid-cols-2 gap-y-1 text-sm">
                    {titipanTotal > 0 && budgetMeta.canSeeTitipan && (
                      <><span className="text-xs text-gray-400 col-span-2">Revenue riil = Nilai Project − Titipan Klien ({formatRupiah(pv)} − {formatRupiah(titipanTotal)})</span></>
                    )}
                    <span className="font-semibold text-emerald-700">Estimasi Margin (vs Forecast)</span>
                    <span className="font-bold text-emerald-700 text-right">
                      {formatRupiah(revenueRiil - forecastMurni)}
                    </span>
                    <span className="font-semibold text-emerald-700">Estimasi Margin (vs Aktual)</span>
                    <span className="font-bold text-emerald-700 text-right">
                      {formatRupiah(revenueRiil - aktualMurni)}
                    </span>
                  </div>
                )
              })()}

              {(budgetMeta.canEditBudget || budgetMeta.canNote) && !forecastLocked && (
                budgetEditing && budgetSaved ? (
                  <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                    {budgetConfirming ? (
                      <>
                        <span className="text-xs text-gray-500">Simpan perubahan forecast budget?</span>
                        <button onClick={saveBudget} disabled={savingBudget} className="btn-primary text-xs">
                          {savingBudget ? 'Menyimpan...' : 'Ya, Simpan'}
                        </button>
                        <button onClick={() => setBudgetConfirming(false)} className="btn-secondary text-xs">Batal</button>
                      </>
                    ) : (
                      <button onClick={() => setBudgetConfirming(true)} className="btn-primary text-xs">Konfirmasi & Simpan</button>
                    )}
                  </div>
                ) : (
                  <button onClick={saveBudget} disabled={savingBudget} className="btn-primary">
                    {savingBudget ? 'Menyimpan...' : 'Simpan'}
                  </button>
                )
              )}
            </div>
          )}
        </div>

        </> /* end TAB PM — Section 6 */}

        {/* ── Modals (selalu di-render, tidak di dalam tab) ── */}
        {/* Modal Pembayaran */}
        {payModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
              <DialogKeyboard onClose={() => setPayModal(null)} />
              <h3 className="text-base font-bold text-gray-900">Konfirmasi Pembayaran</h3>
              <p className="text-sm text-gray-500">
                <span className="font-medium text-gray-800">{payModal.receivable.clientName}</span>
                {payModal.receivable.invoiceNumber && <span className="text-gray-400"> — {payModal.receivable.invoiceNumber}</span>}
              </p>
              <div className="space-y-3">
                <div>
                  <label className="label">Tanggal Pembayaran *</label>
                  <input aria-label="Tanggal Pembayaran" type="date" className="input" value={payModal.paidAt} onChange={e => setPayModal(m => ({ ...m, paidAt: e.target.value }))} />
                </div>
                <div>
                  <label className="label">Nominal Diterima (Rp) *</label>
                  <ThousandsInput className="input" value={payModal.paidAmount} onChange={v => setPayModal(m => ({ ...m, paidAmount: v }))} />
                  <p className="text-[11px] text-gray-400 mt-0.5">Nilai invoice: {formatRupiah(payModal.receivable.amount)}</p>
                </div>
                <div>
                  <label className="label">PPh Dipotong Klien (Rp)</label>
                  <ThousandsInput className="input" value={payModal.pphAmount} onChange={v => setPayModal(m => ({ ...m, pphAmount: v }))} placeholder="0 jika tidak ada pemotongan" />
                  <p className="text-[11px] text-gray-400 mt-0.5">Akan dicatat sebagai Kas Keluar (beban pajak)</p>
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={submitPay} className="btn-primary text-sm flex-1">Konfirmasi Lunas → Catat ke Kas</button>
                <button onClick={() => setPayModal(null)} className="btn-secondary text-sm">Batal</button>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* ── Modal Konfirmasi Pembayaran ── */}
      {markPaidModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setMarkPaidModal(null)}>
          <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <DialogKeyboard onClose={() => setMarkPaidModal(null)} />
            <div>
              <h3 className="font-bold text-gray-900 text-base">Konfirmasi Pembayaran</h3>
              <p className="text-xs text-gray-500 mt-0.5">{markPaidModal.projectName} · {markPaidModal.vendor || '-'}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3 text-xs text-gray-600">
              Nominal diajukan: <span className="font-semibold text-gray-900">{formatRupiah(markPaidModal.amount)}</span>
            </div>
            <div className="space-y-3">
              <div>
                <label className="label">Nominal Aktual Dibayar (Rp) *</label>
                <ThousandsInput
                  className="input"
                  value={markPaidModal.paidAmount}
                  onChange={v => setMarkPaidModal(m => ({ ...m, paidAmount: v }))}
                  placeholder="0"
                />
                <p className="text-xs text-gray-400 mt-1">Isi jika berbeda dari nominal yang diajukan (misal setelah PPh atau diskon)</p>
              </div>
              <div>
                <label className="label">Tanggal Transfer</label>
                <input aria-label="Tanggal Transfer"
                  type="date"
                  className="input"
                  value={markPaidModal.paidAt}
                  onChange={e => setMarkPaidModal(m => ({ ...m, paidAt: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Catatan (opsional)</label>
                <input aria-label="Catatan (opsional)"
                  className="input"
                  value={markPaidModal.note}
                  onChange={e => setMarkPaidModal(m => ({ ...m, note: e.target.value }))}
                  placeholder="No. referensi transfer, dll."
                />
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={submitMarkPaid}
                disabled={!markPaidModal.paidAmount}
                className="btn-primary flex-1 disabled:opacity-50"
              >
                💳 Tandai Lunas
              </button>
              <button onClick={() => setMarkPaidModal(null)} className="btn-secondary">Batal</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function InvoicePanel({ payment: p, onUpdated, canEdit }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ invoiceNumber: p.invoiceNumber || '', invoiceDate: p.invoiceDate ? p.invoiceDate.slice(0, 10) : '', invoiceUrl: p.invoiceUrl || '' })
  const [saving, setSaving] = useState(false)

  // Only show for APPROVED_BY_DIRECTOR or PAID
  if (!['APPROVED_BY_DIRECTOR', 'PAID'].includes(p.status)) return null

  const hasInvoice = !!p.invoiceNumber
  const approvedAt = p.financeApprovedAt || p.approvedAt || p.createdAt
  const agingDays = approvedAt ? Math.floor((Date.now() - new Date(approvedAt)) / 86400000) : null

  async function save() {
    setSaving(true)
    try {
      const res = await fetch(`/api/payments/${p.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_invoice', ...form, invoiceDate: form.invoiceDate || null }),
      })
      if (res.ok) { const updated = await res.json(); onUpdated(updated); setEditing(false) }
    } finally { setSaving(false) }
  }

  return (
    <div className={`rounded-xl border px-3 py-2.5 text-xs ${hasInvoice ? 'border-emerald-200 bg-emerald-50/40' : 'border-orange-200 bg-orange-50/40'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`font-bold ${hasInvoice ? 'text-emerald-700' : 'text-orange-600'}`}>
            {hasInvoice ? '🧾 Invoice Vendor' : '⚠ Invoice Belum Dilampirkan'}
          </span>
          {!hasInvoice && agingDays !== null && (
            <span className={`px-1.5 py-0.5 rounded-full font-semibold ${agingDays > 14 ? 'bg-red-100 text-red-600' : agingDays > 7 ? 'bg-orange-100 text-orange-600' : 'bg-yellow-100 text-yellow-600'}`}>
              {agingDays} hari sejak disetujui
            </span>
          )}
          {hasInvoice && (
            <span className="text-emerald-600">
              {p.invoiceNumber}
              {p.invoiceDate && <span className="text-gray-400 ml-2">{new Date(p.invoiceDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
            </span>
          )}
          {p.invoiceUrl && (
            <a href={p.invoiceUrl} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">Lihat Invoice ↗</a>
          )}
        </div>
        {canEdit && !editing && (
          <button onClick={() => { setForm({ invoiceNumber: p.invoiceNumber || '', invoiceDate: p.invoiceDate ? p.invoiceDate.slice(0, 10) : '', invoiceUrl: p.invoiceUrl || '' }); setEditing(true) }}
            className="text-[11px] px-2 py-1 rounded-lg border border-gray-200 text-gray-500 hover:bg-white">
            {hasInvoice ? 'Edit' : '+ Lampirkan'}
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div>
            <label className="label">No. Invoice Vendor</label>
            <input aria-label="No. Invoice Vendor" className="input text-xs py-1" value={form.invoiceNumber} onChange={e => setForm(f => ({ ...f, invoiceNumber: e.target.value }))} placeholder="INV-001" />
          </div>
          <div>
            <label className="label">Tgl Invoice</label>
            <input aria-label="Tgl Invoice" type="date" className="input text-xs py-1" value={form.invoiceDate} onChange={e => setForm(f => ({ ...f, invoiceDate: e.target.value }))} />
          </div>
          <div>
            <label className="label">URL / Link Scan</label>
            <input aria-label="URL / Link Scan" className="input text-xs py-1" value={form.invoiceUrl} onChange={e => setForm(f => ({ ...f, invoiceUrl: e.target.value }))} placeholder="https://..." />
          </div>
          <div className="col-span-3 flex gap-2">
            <button onClick={() => setEditing(false)} className="btn-secondary text-xs py-1 px-3">Batal</button>
            <button onClick={save} disabled={saving} className="btn-primary text-xs py-1 px-3">{saving ? 'Menyimpan…' : 'Simpan'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

function ApprovalTimeline({ payment: p }) {
  const fmtDt = d => d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null
  const isRejected = p.status === 'REJECTED'

  // Build timeline steps from payment data
  const steps = []

  // Step 0: Submission
  steps.push({
    role: 'Pengajuan',
    person: p.requestedBy?.name,
    at: fmtDt(p.createdAt),
    note: null,
    state: 'done',
    icon: '📝',
  })

  // Step 1: Owner (legacy)
  if (p.owner || p.status === 'PENDING_OWNER') {
    steps.push({
      role: 'Direktur Utama',
      person: p.owner?.name,
      at: fmtDt(p.ownerApprovedAt),
      note: p.ownerNote,
      state: p.owner ? 'done' : isRejected ? 'rejected' : 'pending',
      icon: '👤',
    })
  }

  // Step 2: Division director (if applicable)
  if (p.director || p.status === 'PENDING_DIRECTOR') {
    steps.push({
      role: 'Direktur Divisi',
      person: p.director?.name,
      at: fmtDt(p.approvedAt),
      note: p.directorNote,
      state: p.director ? 'done' : isRejected ? 'rejected' : p.status === 'PENDING_DIRECTOR' ? 'active' : 'pending',
      icon: '🏢',
    })
  }

  // Step 3: Finance Director
  steps.push({
    role: 'Direktur Finance',
    person: p.financeDirector?.name,
    at: fmtDt(p.financeApprovedAt),
    note: p.financeDirectorNote,
    state: p.financeDirector ? 'done' : isRejected ? 'rejected' : p.status === 'PENDING_FINANCE_DIRECTOR' ? 'active' : ['APPROVED_BY_DIRECTOR','PAID'].includes(p.status) ? 'done' : 'pending',
    icon: '💼',
  })

  // Step 4: Payment execution
  steps.push({
    role: 'Pembayaran',
    person: p.financeBy?.name,
    at: fmtDt(p.paidAt),
    note: p.financeNote,
    state: p.financeBy ? 'done' : isRejected ? 'rejected' : p.status === 'APPROVED_BY_DIRECTOR' ? 'active' : 'pending',
    icon: '💳',
  })

  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-3 space-y-0">
      {isRejected && (
        <div className="mb-2 text-xs font-semibold text-red-600 bg-red-50 rounded-lg px-2 py-1.5">
          ✕ Pengajuan ditolak
        </div>
      )}
      <div className="flex items-start gap-0">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1
          const isDone = step.state === 'done'
          const isActive = step.state === 'active'
          const isPending = step.state === 'pending'
          const isRej = step.state === 'rejected'
          return (
            <div key={idx} className="flex flex-col items-center flex-1 last:flex-none min-w-0 group">
              {/* Connector + node row */}
              <div className="flex items-center w-full">
                {idx > 0 && (
                  <div className={`h-0.5 flex-1 transition-colors ${isDone || (isActive && idx > 0) ? 'bg-emerald-400' : 'bg-gray-200'}`} />
                )}
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-sm shrink-0 ring-2 transition-all ${
                  isDone ? 'bg-emerald-700 ring-emerald-200 text-white' :
                  isActive ? 'bg-violet-600 ring-violet-200 text-white animate-pulse' :
                  isRej ? 'bg-red-600 ring-red-200 text-white' :
                  'bg-white ring-gray-200 text-gray-300'
                }`}>
                  {isDone ? '✓' : isRej ? '✕' : isActive ? step.icon : <span className="text-gray-300 text-xs">{idx + 1}</span>}
                </div>
                {!isLast && (
                  <div className={`h-0.5 flex-1 transition-colors ${isDone ? 'bg-emerald-400' : 'bg-gray-200'}`} />
                )}
              </div>
              {/* Labels below node */}
              <div className="text-center mt-1.5 px-0.5 min-w-0 w-full">
                <p className={`text-[10px] font-semibold leading-tight truncate ${isActive ? 'text-violet-700' : isDone ? 'text-emerald-700' : 'text-gray-400'}`}>
                  {step.role}
                </p>
                {step.person && (
                  <p className="text-[10px] text-gray-600 leading-tight truncate font-medium">{step.person}</p>
                )}
                {step.at && (
                  <p className="text-[9px] text-gray-400 leading-tight">{step.at}</p>
                )}
                {step.note && (
                  <p className="text-[10px] text-amber-600 leading-tight mt-0.5 italic">"{step.note}"</p>
                )}
                {isActive && !step.person && (
                  <p className="text-[10px] text-violet-500 font-medium">Menunggu…</p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function PaymentStepper({ status, hasOwnerStage, hasDivisionStage }) {
  // Pilih stages yang sesuai dengan alur PR ini:
  // - hasOwnerStage: PR lama dengan PENDING_OWNER (legacy)
  // - hasDivisionStage: PR dari PM → Direktur Divisi dulu (alur standar baru)
  // - default: PR dari Direktur Divisi → langsung Finance Director
  const stages = hasOwnerStage
    ? PAYMENT_STAGES_WITH_OWNER
    : hasDivisionStage
      ? PAYMENT_STAGES
      : PAYMENT_STAGES_DIRECTOR
  const currentIdx = status === 'PAID'
    ? stages.length - 1
    : stages.findIndex(s => s.key === status)

  return (
    <div className="flex items-center gap-1 py-1">
      {stages.map((stage, idx) => {
        const done = idx < currentIdx || status === 'PAID'
        const active = idx === currentIdx && status !== 'PAID'
        return (
          <div key={stage.key} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1 shrink-0">
              <div className={clsx(
                'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold transition-colors',
                done ? 'bg-emerald-500 text-white' : active ? 'bg-brand-500 text-white animate-pulse' : 'bg-gray-200 text-gray-400'
              )}>
                {done ? '✓' : idx + 1}
              </div>
              <span className={clsx('text-[10px] whitespace-nowrap', active ? 'text-brand-700 font-semibold' : 'text-gray-400')}>
                {stage.label}
              </span>
            </div>
            {idx < stages.length - 1 && (
              <div className={clsx('h-0.5 flex-1 mx-1 rounded transition-colors', done ? 'bg-emerald-400' : 'bg-gray-200')} />
            )}
          </div>
        )
      })}
    </div>
  )
}

function ProfitabilityCard({ title, rows, labelMap }) {
  const top = rows.slice(0, 5)
  return (
    <div className="card p-5">
      <h3 className="text-base font-bold text-gray-900 tracking-tight mb-4">{title}</h3>
      {top.length === 0 ? (
        <p className="text-sm text-gray-400">Belum ada data project menang.</p>
      ) : (
        <div className="space-y-2">
          {top.map((r, i) => (
            <div key={r.id} className="flex items-center gap-3 px-3 py-3 rounded-xl border border-gray-100 hover:border-violet-200 hover:bg-violet-50/30 transition-all group">
              <span className="w-7 h-7 rounded-lg bg-gray-100 text-gray-400 text-xs font-black flex items-center justify-center shrink-0 group-hover:bg-violet-100 group-hover:text-violet-600 transition-colors">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-gray-900 truncate">{labelMap ? (labelMap[r.label] || r.label) : r.label}</p>
                <p className="text-xs text-gray-400 mt-0.5">{r.count} project · {formatRupiah(r.totalValue)}</p>
              </div>
              <div className="text-right shrink-0">
                <p className={clsx('text-sm font-black whitespace-nowrap', r.totalMargin >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatRupiah(r.totalMargin)}</p>
                <span className="inline-block text-[10px] font-semibold bg-emerald-50 text-emerald-600 rounded-full px-2 py-0.5 mt-0.5">{r.marginPct.toFixed(1)}% margin</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function RevenueClientTable({ rows, accentColor = 'violet' }) {
  const sorted = [...rows].sort((a, b) => b.totalValue - a.totalValue)
  const grandTotal = sorted.reduce((s, r) => s + r.totalValue, 0)
  const totalProjects = sorted.reduce((s, r) => s + r.count, 0)
  const hoverRow = accentColor === 'blue' ? 'hover:bg-blue-50/40' : accentColor === 'amber' ? 'hover:bg-amber-50/40' : 'hover:bg-violet-50/40'
  const rankHover = accentColor === 'blue' ? 'group-hover:bg-blue-100 group-hover:text-blue-600' : accentColor === 'amber' ? 'group-hover:bg-amber-100 group-hover:text-amber-600' : 'group-hover:bg-violet-100 group-hover:text-violet-600'
  const barColor = accentColor === 'blue' ? 'bg-blue-400' : accentColor === 'amber' ? 'bg-amber-400' : 'bg-violet-400'
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-100 mt-3">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left border-b-2 border-gray-200 bg-gray-50">
            <th className="py-2.5 px-3 text-[10px] font-bold uppercase tracking-wider text-gray-400">Klien</th>
            <th className="hidden sm:table-cell py-2.5 px-3 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right">Project</th>
            <th className="py-2.5 px-3 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right">Total Revenue</th>
            <th className="hidden sm:table-cell py-2.5 px-3 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right">Porsi</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const pct = grandTotal ? ((r.totalValue / grandTotal) * 100) : 0
            return (
              <tr key={r.id} className={clsx('border-b border-gray-100 transition-colors group', hoverRow)}>
                <td className="py-2.5 px-3">
                  <div className="flex items-center gap-2">
                    <span className={clsx('w-5 h-5 rounded-full bg-gray-100 text-gray-400 text-[10px] font-bold flex items-center justify-center shrink-0 transition-colors', rankHover)}>{i + 1}</span>
                    <span className="font-semibold text-gray-800 text-sm truncate max-w-[140px] sm:max-w-none">{r.label}</span>
                  </div>
                </td>
                <td className="hidden sm:table-cell py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gray-100 text-gray-600 text-xs font-semibold">{r.count}</span>
                </td>
                <td className="py-2.5 px-3 text-right font-bold text-gray-900 whitespace-nowrap text-sm">{formatRupiah(r.totalValue)}</td>
                <td className="hidden sm:table-cell py-2.5 px-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-16 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <div className={clsx('h-full rounded-full', barColor)} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs font-semibold text-gray-500 w-10 text-right">{pct.toFixed(1)}%</span>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-gray-200 bg-gray-50">
            <td className="py-3 px-3 font-bold text-gray-900 text-sm">
              Total <span className="ml-1 text-xs font-normal text-gray-400 bg-gray-200 rounded-full px-2 py-0.5">{sorted.length} klien</span>
            </td>
            <td className="hidden sm:table-cell py-3 px-3 text-right font-bold text-gray-900">{totalProjects}</td>
            <td className="py-3 px-3 text-right font-black text-gray-900 text-sm whitespace-nowrap">{formatRupiah(grandTotal)}</td>
            <td className="hidden sm:table-cell py-3 px-3 text-right font-bold text-gray-500">100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

const DIV_STYLE = {
  EVENT:   { gradient: 'from-blue-600 to-cyan-700',   border: 'border-blue-100',   bg: 'from-blue-50/50',   accent: 'blue',   icon: '🎪' },
  PH:      { gradient: 'from-amber-700 to-orange-700', border: 'border-amber-100',  bg: 'from-amber-50/50',  accent: 'amber',  icon: '🎬' },
  CREATIVE:{ gradient: 'from-purple-600 to-pink-700',  border: 'border-purple-100', bg: 'from-purple-50/50', accent: 'violet', icon: '🎨' },
}
const DIV_DEFAULT_STYLE = { gradient: 'from-gray-600 to-gray-700', border: 'border-gray-100', bg: 'from-gray-50/50', accent: 'violet', icon: '📁' }

function RevenuePerClientCard({ rows, rowsByDivision }) {
  const grandTotal = rows.reduce((s, r) => s + r.totalValue, 0)
  const byDivision = {}
  for (const r of (rowsByDivision || [])) {
    if (!byDivision[r.division]) byDivision[r.division] = []
    byDivision[r.division].push(r)
  }
  const divisionKeys = Object.keys(byDivision).sort((a, b) => {
    const ta = byDivision[a].reduce((s, r) => s + r.totalValue, 0)
    const tb = byDivision[b].reduce((s, r) => s + r.totalValue, 0)
    return tb - ta
  })

  return (
    <div className="card p-5 space-y-4">
      <div>
        <h3 className="text-base font-bold text-gray-900 tracking-tight">Summary Revenue per Klien</h3>
        <p className="text-xs text-gray-400 mt-0.5">Akumulasi nilai project (yang sudah/sedang berjalan) dari seluruh klien yang masuk ke Watermark.</p>
      </div>

      {/* Semua Divisi */}
      <details className="rounded-xl border border-violet-100 bg-gradient-to-r from-violet-50/50 to-white overflow-hidden shadow-sm">
        <summary className="cursor-pointer select-none flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-violet-600 to-purple-700 text-white list-none">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center text-xs">📊</span>
            <span className="text-sm font-bold tracking-tight">Semua Divisi (Total)</span>
          </div>
          <span className="text-base font-black">{formatRupiah(grandTotal)}</span>
        </summary>
        <div className="px-4 pb-4">
          <RevenueClientTable rows={rows} accentColor="violet" />
        </div>
      </details>

      {/* Per Divisi (EO / PH / dll) */}
      {divisionKeys.map(div => {
        const divRows = byDivision[div]
        const divTotal = divRows.reduce((s, r) => s + r.totalValue, 0)
        const s = DIV_STYLE[div] || DIV_DEFAULT_STYLE
        return (
          <details key={div} className={clsx('rounded-xl border overflow-hidden shadow-sm bg-gradient-to-r to-white', s.border, s.bg)}>
            <summary className={clsx('cursor-pointer select-none flex items-center justify-between gap-3 px-4 py-3 text-white list-none bg-gradient-to-r', s.gradient)}>
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center text-xs">{s.icon}</span>
                <span className="text-sm font-bold tracking-tight">{DIVISION_LABEL[div] || div}</span>
              </div>
              <span className="text-base font-black">{formatRupiah(divTotal)}</span>
            </summary>
            <div className="px-4 pb-4">
              <RevenueClientTable rows={divRows} accentColor={s.accent} />
            </div>
          </details>
        )
      })}
    </div>
  )
}

function ProfitabilityByProjectCard({ rows }) {
  const [expanded, setExpanded] = useState(false)

  // Summary totals for collapsed view
  const totalValue  = rows.reduce((s, r) => s + r.projectValue, 0)
  const totalActual = rows.reduce((s, r) => s + r.actualCost, 0)
  const totalMargin = rows.reduce((s, r) => s + r.margin, 0)
  const avgPct      = totalValue > 0 ? (totalMargin / totalValue) * 100 : 0

  return (
    <div className="card p-5">
      {/* Header — always visible */}
      <div
        className="flex items-center justify-between cursor-pointer select-none"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="flex items-center gap-3">
          <h3 className="text-base font-bold text-gray-900 tracking-tight">Profitabilitas per Project</h3>
          <span className="text-xs text-gray-400 bg-gray-100 rounded-full px-3 py-1 font-medium">{rows.length} project</span>
        </div>
        <div className="flex items-center gap-4">
          {/* Summary chips — always shown */}
          <div className="hidden sm:flex items-center gap-3 text-xs">
            <span className="text-gray-500">Nilai: <strong className="text-gray-800">{formatRupiah(totalValue)}</strong></span>
            <span className={clsx('font-semibold', totalMargin >= 0 ? 'text-emerald-600' : 'text-red-500')}>
              Margin: {formatRupiah(totalMargin)} ({avgPct.toFixed(1)}%)
            </span>
          </div>
          <span className="text-gray-400 text-sm transition-transform duration-200" style={{ display: 'inline-block', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
        </div>
      </div>

      {/* Expandable table */}
      {expanded && (
        <div className="overflow-x-auto rounded-xl border border-gray-100 mt-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b-2 border-gray-200">
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-left">Project</th>
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-left hidden sm:table-cell">Klien</th>
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right hidden md:table-cell">Nilai Project</th>
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right hidden md:table-cell">Biaya Aktual</th>
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right">Margin</th>
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.projectId} className="border-b border-gray-100 hover:bg-violet-50/30 transition-colors">
                  <td className="py-3 px-4">
                    <Link href={`/projects/${r.projectId}`} className="hover:text-violet-700 transition-colors">
                      <span className="text-[10px] font-bold text-violet-500 bg-violet-50 rounded px-1.5 py-0.5 mr-1.5 font-mono">{r.projectCode}</span>
                      <span className="text-sm font-semibold text-gray-800">{r.projectName}</span>
                    </Link>
                  </td>
                  <td className="py-3 px-4 hidden sm:table-cell">
                    <span className="inline-flex items-center text-xs font-medium text-gray-600 bg-gray-100 rounded-full px-2.5 py-1">{r.clientName}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-gray-800 text-sm whitespace-nowrap hidden md:table-cell">{formatRupiah(r.projectValue)}</td>
                  <td className="py-3 px-4 text-right text-sm hidden md:table-cell">
                    {r.actualCost === 0
                      ? <span className="text-gray-300 italic text-xs">—</span>
                      : <span className="font-semibold text-gray-800">{formatRupiah(r.actualCost)}</span>
                    }
                  </td>
                  <td className={clsx('py-3 px-4 text-right font-bold text-sm whitespace-nowrap', r.margin >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatRupiah(r.margin)}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={clsx('inline-flex items-center justify-center text-[11px] font-bold rounded-full px-2.5 py-1', r.marginPct >= 50 ? 'bg-emerald-50 text-emerald-700' : r.marginPct >= 20 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600')}>
                      {r.marginPct.toFixed(1)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            {/* Footer totals */}
            <tfoot>
              <tr className="bg-gray-50 border-t-2 border-gray-200 font-bold">
                <td className="py-2.5 px-4 text-xs text-gray-600" colSpan={2}>Total ({rows.length} project)</td>
                <td className="py-2.5 px-4 text-right text-xs text-gray-800 hidden md:table-cell">{formatRupiah(totalValue)}</td>
                <td className="py-2.5 px-4 text-right text-xs text-gray-800 hidden md:table-cell">{formatRupiah(totalActual)}</td>
                <td className={clsx('py-2.5 px-4 text-right text-sm', totalMargin >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatRupiah(totalMargin)}</td>
                <td className="py-2.5 px-4 text-right">
                  <span className={clsx('inline-flex items-center justify-center text-[11px] font-bold rounded-full px-2.5 py-1', avgPct >= 50 ? 'bg-emerald-50 text-emerald-700' : avgPct >= 20 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600')}>
                    {avgPct.toFixed(1)}%
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="fixed inset-0 bg-brand-50 flex items-center justify-center z-50">
      <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )
}
