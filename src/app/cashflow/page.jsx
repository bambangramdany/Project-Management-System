'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Link from 'next/link'
import { isFinanceDirector } from '@/lib/rbac'
import BackButton from '@/components/BackButton'
import { projectLabel } from '@/lib/projectLabel'

const formatRupiah = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')

export default function CashflowPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ type: 'IN', amount: '', description: '', date: '', pph23: '', invoiceRef: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const allowed = status === 'authenticated' &&
    (session.user.role === 'OWNER' || session.user.role === 'FINANCE' || isFinanceDirector(session.user))

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && !allowed) router.push('/dashboard')
  }, [status, session, router])

  const load = () => {
    setLoading(true)
    fetch('/api/cashflow/transactions').then(r => r.ok ? r.json() : null).then(d => {
      setData(d)
      setLoading(false)
    })
  }

  useEffect(() => {
    if (status === 'authenticated' && allowed) load()
  }, [status, session])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    const amount = parseFloat(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) { setError('Nominal tidak valid'); return }
    if (!form.description.trim()) { setError('Keterangan wajib diisi'); return }
    setSubmitting(true)
    const res = await fetch('/api/cashflow/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    setSubmitting(false)
    if (res.ok) {
      setForm({ type: 'IN', amount: '', description: '', date: '', pph23: '', invoiceRef: '' })
      load()
    } else {
      const d = await res.json().catch(() => ({}))
      setError(d.error || 'Gagal menyimpan')
    }
  }

  const remove = async (id) => {
    const res = await fetch(`/api/cashflow/transactions/${id}`, { method: 'DELETE' })
    if (res.ok) { setConfirmDeleteId(null); load() }
    else {
      const d = await res.json().catch(() => ({}))
      setConfirmDeleteId(null)
      alert(d.error || 'Gagal menghapus')
    }
  }

  if (status !== 'authenticated' || !allowed) {
    return (
      <div className="fixed inset-0 bg-surface flex items-center justify-center z-50">
        <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="text-gray-400 hover:text-gray-600">←</Link>
          <div>
          <BackButton />
            <h1 className="text-xl font-bold text-gray-900">Kas Operasional</h1>
            <p className="text-sm text-gray-500">Catat uang masuk & keluar untuk memantau saldo kas perusahaan</p>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="card p-4">
              <p className="text-xs text-gray-500">Saldo Kas</p>
              <p className={`text-2xl font-bold ${data.balance < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatRupiah(data.balance)}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-gray-500">Total Masuk</p>
              <p className="text-lg font-bold text-green-600">{formatRupiah(data.totalIn)}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-gray-500">Total Keluar</p>
              <p className="text-lg font-bold text-red-600">{formatRupiah(data.totalOut)}</p>
            </div>
          </div>
        )}

        <details className="card overflow-hidden">
          <summary className="px-5 py-3.5 flex items-center justify-between cursor-pointer select-none list-none hover:bg-gray-50 transition-colors">
            <h3 className="text-sm font-semibold text-gray-700">+ Tambah Catatan Kas</h3>
            <span className="text-xs text-gray-400">▼</span>
          </summary>
          <div className="p-5 pt-2 border-t border-gray-100">
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="label">Tipe</label>
                <select aria-label="Tipe" className="select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                  <option value="IN">Kas Masuk</option>
                  <option value="OUT">Kas Keluar</option>
                </select>
              </div>
              <div>
                <label className="label">Nominal</label>
                <input aria-label="Nominal" type="number" className="input" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0" />
              </div>
              <div>
                <label className="label">Tanggal</label>
                <input aria-label="Tanggal" type="date" className="input" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="label">Keterangan</label>
              <input aria-label="Keterangan" className="input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="contoh: Pembayaran DP klien Project X" />
            </div>
            {/* Field tambahan khusus Kas Masuk */}
            {form.type === 'IN' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-gray-100">
                <div>
                  <label className="label">
                    No. Invoice <span className="text-gray-400 font-normal">(opsional, tulis "-" jika tidak ada)</span>
                  </label>
                  <input className="input font-mono" value={form.invoiceRef}
                    onChange={e => setForm(f => ({ ...f, invoiceRef: e.target.value }))}
                    placeholder="WTM/EO/INV/2026/001 atau -" />
                </div>
                <div>
                  <label className="label">
                    PPh 23 dipotong klien <span className="text-gray-400 font-normal">(2% · opsional)</span>
                  </label>
                  <input type="number" className="input" value={form.pph23}
                    onChange={e => setForm(f => ({ ...f, pph23: e.target.value }))}
                    placeholder="0" />
                  {form.amount && form.pph23 && (
                    <p className="text-xs text-gray-400 mt-1">
                      Diterima bersih: {formatRupiah((parseFloat(form.amount)||0) - (parseFloat(form.pph23)||0))}
                    </p>
                  )}
                </div>
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button className="btn-primary text-sm" disabled={submitting}>{submitting ? 'Menyimpan...' : 'Simpan'}</button>
          </form>
          </div>
        </details>

        <div className="card divide-y divide-gray-50">
          <h3 className="text-sm font-semibold text-gray-700 px-5 py-3">Riwayat Transaksi Kas</h3>
          {loading && <div className="text-center py-12 text-gray-400 text-sm">Memuat...</div>}
          {!loading && data?.transactions.length === 0 && (
            <div className="text-center py-12 text-gray-400 text-sm">Belum ada catatan kas</div>
          )}
          {!loading && data?.transactions.map(tx => (
            <div key={tx.id} className="px-5 py-3.5 flex items-start gap-3 hover:bg-gray-50 transition-colors">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-800">
                  {tx.description}
                  {tx.paymentRequest && (
                    <span className="text-xs text-gray-400"> · {projectLabel(tx.paymentRequest.project)}</span>
                  )}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {new Date(tx.date).toLocaleDateString('id-ID', { dateStyle: 'medium' })}
                  {tx.recordedBy && ` · dicatat oleh ${tx.recordedBy.name}`}
                  {tx.invoiceRef && tx.invoiceRef !== '-' && <span className="text-blue-600"> · inv {tx.invoiceRef}</span>}
                  {tx.pph23 > 0 && <span className="text-amber-500"> · PPh23 -{formatRupiah(tx.pph23)}</span>}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className={`text-sm font-semibold ${tx.type === 'IN' ? 'text-green-600' : 'text-red-600'}`}>
                  {tx.type === 'IN' ? '+' : '-'}{formatRupiah(tx.amount)}
                </p>
                {!tx.paymentRequestId && (
                  confirmDeleteId === tx.id ? (
                    <span className="inline-flex items-center gap-1 mt-1">
                      <button onClick={() => remove(tx.id)} className="text-xs px-1.5 py-0.5 rounded bg-red-600 text-white">Hapus</button>
                      <button onClick={() => setConfirmDeleteId(null)} className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">Batal</button>
                    </span>
                  ) : (
                    <button onClick={() => setConfirmDeleteId(tx.id)} className="text-xs text-gray-400 hover:text-red-500">Hapus</button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}
