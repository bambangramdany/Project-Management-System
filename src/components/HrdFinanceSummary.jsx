'use client'
import { useState } from 'react'
import Link from 'next/link'
import DialogKeyboard from '@/components/DialogKeyboard'
import HrdQuotationInfo from '@/components/HrdQuotationInfo'

const rupiah = n => 'Rp ' + Math.round(n).toLocaleString('id-ID')
const juta = n => `Rp ${(Math.round(n / 100_000) / 10).toLocaleString('id-ID')} jt`
const persen = (n, d) => (n / d * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%'
const onlyDigits = v => String(v).replace(/\D/g, '')

/**
 * Tab Finance untuk project yang penawarannya sudah ada di HRD: nilai, HPP, pemakaian,
 * dan dokumen. Angka berasal dari HRD; yang bisa diubah di sini hanya data milik PM.
 */
export default function HrdFinanceSummary({ project, canEdit, showUsage, canRecordQuotation, fetchProject }) {
  const [open, setOpen] = useState(false)
  const link = project.hrdLink
  const value = project.projectValue ?? link.offerValue
  const hpp = project.hrd?.hpp || link.hpp || null
  const manualBudget = project.estimasiBudget != null && Math.round(project.estimasiBudget) !== Math.round(hpp ?? 0)
    ? project.estimasiBudget : null
  const margin = hpp != null ? value - hpp : null
  const hppShare = hpp != null ? Math.min(100, Math.max(0, hpp / value * 100)) : 0

  const used = project.hrd?.actual ?? 0
  const left = hpp != null ? hpp - used : null
  const over = left != null && left < 0
  const wonQuotation = (project.quotations || []).find(q => q.status === 'WON' && !q.isAddCost)

  return (
    <div className="flex flex-wrap items-start gap-5">
      <section aria-label="Keuangan project" className="card overflow-hidden flex-[999_1_32rem] min-w-0">
        <div className="px-5 sm:px-7 pt-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-gray-500">Nilai project, sebelum PPN</p>
            <p className="mt-1 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-ink">{rupiah(value)}</p>
          </div>
          {canEdit && <button type="button" onClick={() => setOpen(true)} className="btn-secondary min-h-[44px] shrink-0">Ubah</button>}
        </div>

        <div className="px-5 sm:px-7 pt-5 pb-6">
          {hpp != null ? (
            <>
              <div role="img" aria-label={`HPP ${persen(hpp, value)} dari nilai project`} className="flex gap-[3px] h-3 rounded-full overflow-hidden">
                <div className="bg-brand" style={{ width: `${hppShare}%` }} />
                <div className={`flex-1 ${margin >= 0 ? 'bg-emerald-600' : 'bg-red-600'}`} />
              </div>
              <div className="mt-3.5 flex flex-wrap justify-between gap-4">
                <Figure dot="bg-brand" label={`HPP (${persen(hpp, value)})`} value={rupiah(hpp)} />
                <Figure dot={margin >= 0 ? 'bg-emerald-600' : 'bg-red-600'} label={`Estimasi margin (${persen(margin, value)})`}
                  value={(margin < 0 ? '-' : '') + rupiah(Math.abs(margin))} tone={margin >= 0 ? 'text-emerald-800' : 'text-red-700'} />
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-500">HPP belum tersedia di HRD.</p>
          )}
          {manualBudget != null && (
            <p className="mt-3 text-[13px] text-gray-500">
              Estimasi budget belanja (diisi manual): <b className="text-ink tabular-nums">{rupiah(manualBudget)}</b>,
              margin <b className="text-ink tabular-nums">{rupiah(value - manualBudget)}</b>
            </p>
          )}
        </div>

        {showUsage && project.hrd && hpp != null && (
          <div className={`border-t border-gray-200 px-5 sm:px-7 pt-5 pb-6 ${over ? 'bg-red-50' : 'bg-gray-50'}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-bold text-ink">Pemakaian HPP</h2>
              <span className="text-[13px] text-gray-500">Disinkron dari HRD</span>
            </div>
            <div role="img" aria-label={`Terpakai ${persen(used, hpp)} dari HPP`} className="mt-3.5 h-2 rounded-full bg-brand-100 overflow-hidden">
              <div className={`h-full ${over ? 'bg-red-700' : 'bg-brand'}`} style={{ width: `${Math.min(100, used / hpp * 100)}%` }} />
            </div>
            <div className="mt-3.5 flex flex-wrap gap-4">
              <Figure label="Terpakai" value={juta(used)} note={`${persen(used, hpp)} dari HPP`} />
              <Figure label={over ? 'Melebihi HPP' : 'Sisa HPP'} value={juta(Math.abs(left))} tone={over ? 'text-red-700' : 'text-emerald-800'} />
            </div>
          </div>
        )}
      </section>

      <section aria-label="Dokumen" className="card flex-[1_1_18rem] min-w-0">
        <div className="px-6 py-5">
          <h2 className="text-[15px] font-bold text-ink">Quotation</h2>
          <p className="mt-2.5 text-sm font-semibold text-ink tabular-nums break-all">{link.quotationNumber}</p>
          {project.client?.name && <p className="text-[13px] text-gray-500">{project.client.name}</p>}
          <HrdQuotationInfo projectId={project.id} link={link} fileUrl={project.quotationFileUrl} buttonOnly />
        </div>
        <div className="border-t border-gray-200 px-6 py-5">
          <h2 className="text-[15px] font-bold text-ink">Invoice</h2>
          <p className="mt-2.5 text-sm font-semibold text-ink tabular-nums break-all">{project.invoiceNumber || 'Belum ada'}</p>
          {!project.invoiceNumber && (canRecordQuotation ? (
            <>
              <Link href={wonQuotation ? `/quotation/${wonQuotation.id}?buatInvoice=1` : `/quotation/from-file?projectId=${project.id}`}
                className="btn-primary mt-3.5 flex min-h-[44px] items-center justify-center">
                {wonQuotation ? 'Buat invoice' : 'Catat quotation dari PDF'}
              </Link>
              {!wonQuotation && <p className="mt-2 text-xs text-gray-500">Dibutuhkan sebelum invoice bisa dibuat.</p>}
            </>
          ) : (
            <p className="text-[13px] text-gray-500">Dibuat oleh Finance.</p>
          ))}
        </div>
      </section>

      {open && <EditDialog project={project} hpp={hpp} onClose={() => setOpen(false)} fetchProject={fetchProject} />}
    </div>
  )
}

function Figure({ dot, label, value, note, tone = 'text-ink' }) {
  return (
    <div className="flex-[1_1_10rem]">
      <p className="flex items-center gap-2 text-[13px] text-gray-500">
        {dot && <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-[3px] ${dot}`} />}{label}
      </p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${tone}`}>{value}</p>
      {note && <p className="text-[13px] text-gray-500">{note}</p>}
    </div>
  )
}

function EditDialog({ project, hpp, onClose, fetchProject }) {
  const initialBudget = project.estimasiBudget != null ? String(Math.round(project.estimasiBudget)) : ''
  const [budget, setBudget] = useState(initialBudget)
  const [pitchResult, setPitchResult] = useState(project.pitchResult || '')
  const [invoiceNumber, setInvoiceNumber] = useState(project.invoiceNumber || '')
  const [notes, setNotes] = useState(project.notes || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    // Hanya kirim yang diubah, supaya tidak menimpa data yang tidak disentuh
    const body = {}
    if (budget !== initialBudget) body.estimasiBudget = Number(budget) > 0 ? Number(budget) : null
    if (pitchResult !== (project.pitchResult || '')) body.pitchResult = pitchResult || null
    if (invoiceNumber !== (project.invoiceNumber || '')) body.invoiceNumber = invoiceNumber.trim() || null
    if (notes !== (project.notes || '')) body.notes = notes
    if (!Object.keys(body).length) return onClose()
    setSaving(true)
    setError('')
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }).catch(() => null)
    setSaving(false)
    if (!res?.ok) return setError('Gagal menyimpan')
    onClose()
    fetchProject()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-label="Ubah data keuangan" className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm space-y-4 max-h-[90vh] overflow-y-auto">
        <DialogKeyboard onClose={onClose} />
        <div>
          <p className="font-semibold text-gray-800">Ubah data keuangan</p>
          <p className="text-xs text-gray-500 mt-0.5">Nilai project, HPP, dan nomor quotation diubah di aplikasi HRD.</p>
        </div>
        <label className="block">
          <span className="label">Estimasi budget belanja (Rp)</span>
          <input className="input" inputMode="numeric" value={budget ? Number(budget).toLocaleString('id-ID') : ''}
            placeholder={hpp != null ? `Mengikuti HPP (${rupiah(hpp)})` : ''}
            onChange={e => setBudget(onlyDigits(e.target.value))} />
          <span className="block text-xs text-gray-500 mt-1">Kosongkan untuk mengikuti HPP dari HRD.</span>
        </label>
        <label className="block">
          <span className="label">Hasil pitch</span>
          <select className="select" value={pitchResult} onChange={e => setPitchResult(e.target.value)}>
            <option value="">Belum ada</option>
            <option value="WIN">Menang</option>
            <option value="LOSE">Kalah</option>
            <option value="NOT_FINAL">Belum final</option>
          </select>
        </label>
        <label className="block">
          <span className="label">No. invoice</span>
          <input className="input font-mono" value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
          <span className="block text-xs text-gray-500 mt-1">Isi hanya untuk invoice yang terbit di luar aplikasi.</span>
        </label>
        <label className="block">
          <span className="label">Catatan</span>
          <input className="input" value={notes} onChange={e => setNotes(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={save} disabled={saving} className="btn-primary flex-1">{saving ? 'Menyimpan...' : 'Simpan'}</button>
          <button type="button" onClick={onClose} className="btn-secondary">Batal</button>
        </div>
      </div>
    </div>
  )
}
