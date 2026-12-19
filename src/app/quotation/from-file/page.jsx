'use client'
// Catat quotation yang dibuat PM di Excel (PDF/Drive) → langsung WON, tanpa approval.
// Untuk Finance (Bima, Antoni, Anung) & Owner.
import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import FileDrop from '@/components/FileDrop'

const COMPANIES = [
  { code: 'WATERMARK', label: 'Watermark', sub: 'PT Sinematik Anak Bangsa' },
  { code: 'AKB', label: 'AKB', sub: 'PT Aliansi Kreatif Berinovasi' },
]

const rp = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
const toNum = (v) => {
  if (v === '' || v == null) return null
  let t = String(v).trim().replace(/^rp\.?\s*/i, '')
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '')   // 15.000.000 / 15,000,000
  else t = t.replace(',', '.')                                       // 2,5 → 2.5
  const n = parseFloat(t)
  return Number.isFinite(n) ? n : null
}
const blankItem = () => ({ description: '', detailText: '', rate: '', qty: '1', unitType: 'Package', days: '1', includeAgencyFee: true })

function canUse(user) {
  if (!user) return false
  return ['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role) || (user.role === 'DIRECTOR' && user.divisi === 'FINANCE_HRGA')
}

export default function QuotationFromFilePage() {
  const { data: session, status } = useSession()
  const [projects, setProjects] = useState([])
  const [projectId, setProjectId] = useState('')
  const [company, setCompany] = useState('')
  const [file, setFile] = useState(null)
  const [useProjectFile, setUseProjectFile] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parseErr, setParseErr] = useState('')
  const [parsed, setParsed] = useState(null)      // hasil baca PDF (untuk pembanding total)
  const [form, setForm] = useState(null)          // null = belum mulai
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const [openDetail, setOpenDetail] = useState({})

  useEffect(() => {
    if (typeof window === 'undefined') return
    const pid = new URLSearchParams(window.location.search).get('projectId')
    if (pid) setProjectId(pid)
  }, [])
  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/projects?light=1').then(r => r.ok ? r.json() : []).then(d => setProjects(Array.isArray(d) ? d : [])).catch(() => {})
  }, [status])

  const project = projects.find(p => p.id === projectId)
  const [wonQuots, setWonQuots] = useState([])
  useEffect(() => {
    setWonQuots([])
    if (!projectId || status !== 'authenticated') return
    fetch(`/api/quotations?projectId=${encodeURIComponent(projectId)}&status=WON`)
      .then(r => r.ok ? r.json() : []).then(d => setWonQuots(Array.isArray(d) ? d.filter(q => !q.isAddCost) : [])).catch(() => {})
  }, [projectId, status])
  useEffect(() => { if (form) setForm(f => ({ ...f, isAddCost: wonQuots.length > 0 })) }, [wonQuots]) // eslint-disable-line react-hooks/exhaustive-deps

  const startForm = (data) => {
    const p = project
    setForm({
      quotationNumber: data?.meta?.quotationNumber || '',
      clientName: data?.meta?.clientName || p?.client?.name || '',
      eventName: data?.meta?.eventName || p?.name || '',
      location: data?.meta?.location || '',
      eventDate: data?.meta?.eventDate || '',
      agencyFeePercent: String(data?.agencyFeePercent ?? 0),
      includesPpn: !!data?.includesPpn,
      ppnPercent: String(data?.ppnPercent ?? 11),
      isAddCost: wonQuots.length > 0,
      sections: data?.sections?.length
        ? data.sections.map(s => ({
            letter: s.letter, name: s.name,
            items: s.items.map(i => ({
              description: i.description || '', detailText: i.detailText || '',
              rate: i.rate == null ? '' : String(i.rate), qty: String(i.qty ?? 1), unitType: i.unitType || 'Unit',
              days: String(i.days ?? 1), includeAgencyFee: (data.agencyFeePercent || 0) > 0 && i.rate != null,
            })),
          }))
        : [{ letter: 'A', name: 'JASA', items: [blankItem()] }],
    })
    if (data?.company && !company) setCompany(data.company)
  }

  const projectPdf = project?.quotationFileUrl && project.quotationFileUrl.includes('/storage/v1/')
    && /\.pdf$/i.test(project.quotationFileName || project.quotationFileUrl)
  const projectLink = project?.quotationFileUrl && !projectPdf ? project.quotationFileUrl : null

  const readPdf = async (fromProject = false) => {
    if (!fromProject && !file) return
    setParsing(true); setParseErr('')
    try {
      const fd = new FormData()
      if (fromProject) fd.append('projectId', projectId); else fd.append('file', file)
      setUseProjectFile(fromProject)
      const res = await fetch('/api/quotations/parse-pdf', { method: 'POST', body: fd })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setParseErr(d.error || 'PDF tidak bisa dibaca'); return }
      setParsed(d)
      if (d.company) setCompany(d.company)
      startForm(d)
    } finally { setParsing(false) }
  }

  // ── Hitung total live ──
  const calc = useMemo(() => {
    if (!form) return null
    let base = 0, agencyBase = 0
    for (const s of form.sections) for (const i of s.items) {
      const r = toNum(i.rate); if (r == null) continue
      const sub = r * (toNum(i.qty) || 1) * (toNum(i.days) || 1)
      base += sub; if (i.includeAgencyFee) agencyBase += sub
    }
    const fee = agencyBase * ((toNum(form.agencyFeePercent) || 0) / 100)
    const ppn = form.includesPpn ? (base + fee) * ((toNum(form.ppnPercent) || 11) / 100) : 0
    return { base, fee, ppn, grand: base + fee + ppn }
  }, [form])

  const checks = useMemo(() => {
    if (!parsed?.totals || !calc) return []
    const t = parsed.totals, out = []
    const row = (label, expected, actual) => expected != null && out.push({ label, expected, actual, ok: Math.abs(expected - actual) <= 1 })
    row('Sub Total', t.subtotal, calc.base)
    row('Agency Fee', t.agencyFee, calc.fee)
    row('PPN', t.ppn, calc.ppn)
    row('Grand Total', t.grandTotal, calc.grand)
    return out
  }, [parsed, calc])
  const mismatch = checks.some(c => !c.ok)

  const setF = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const updItem = (si, ii, patch) => setForm(f => ({ ...f, sections: f.sections.map((s, a) => a !== si ? s : { ...s, items: s.items.map((it, b) => b !== ii ? it : { ...it, ...patch }) }) }))
  const updSec = (si, patch) => setForm(f => ({ ...f, sections: f.sections.map((s, a) => a !== si ? s : { ...s, ...patch }) }))
  const addItem = (si) => setForm(f => ({ ...f, sections: f.sections.map((s, a) => a !== si ? s : { ...s, items: [...s.items, blankItem()] }) }))
  const delItem = (si, ii) => setForm(f => ({ ...f, sections: f.sections.map((s, a) => a !== si ? s : { ...s, items: s.items.filter((_, b) => b !== ii) }).filter(s => s.items.length) }))
  const addSec = () => setForm(f => ({ ...f, sections: [...f.sections, { letter: String.fromCharCode(65 + f.sections.length), name: '', items: [blankItem()] }] }))

  const save = async (force) => {
    setSaveErr('')
    if (!projectId) return setSaveErr('Pilih project terlebih dulu.')
    if (!company) return setSaveErr('Pilih perusahaan penerbit (Watermark / AKB).')
    if (!form.quotationNumber.trim()) return setSaveErr('No. quotation wajib diisi.')
    if (mismatch && !force) return setSaveErr('Total belum cocok dengan PDF. Perbaiki item, atau klik "Simpan walau beda" bila memang PDF-nya yang salah hitung.')
    setSaving(true)
    try {
      const payload = {
        projectId, company,
        quotationNumber: form.quotationNumber, clientName: form.clientName, eventName: form.eventName,
        location: form.location, eventDate: form.eventDate,
        agencyFeePercent: toNum(form.agencyFeePercent) || 0, includesPpn: form.includesPpn, ppnPercent: toNum(form.ppnPercent) || 11,
        isAddCost: form.isAddCost,
        sections: form.sections.map(s => ({
          letter: s.letter, name: s.name,
          items: s.items.map(i => ({
            description: i.description, detailText: i.detailText, rate: toNum(i.rate), qty: toNum(i.qty) || 1,
            unitType: i.unitType, days: toNum(i.days) || 1, includeAgencyFee: i.includeAgencyFee,
          })),
        })),
      }
      const fd = new FormData()
      fd.append('data', JSON.stringify({ ...payload, useProjectFile }))
      if (file && !useProjectFile) fd.append('file', file)
      const res = await fetch('/api/quotations/from-file', { method: 'POST', body: fd })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setSaveErr(d.error || 'Gagal menyimpan'); return }
      if (d.fileWarning) alert(d.fileWarning)
      window.location.href = `/quotation/${d.id}`
    } finally { setSaving(false) }
  }

  if (status === 'loading') return <div className="p-8 text-sm text-gray-400">Memuat…</div>
  if (!canUse(session?.user)) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="text-lg font-semibold text-gray-700">Akses ditolak</p>
          <p className="text-sm text-gray-400">Halaman ini untuk tim Finance dan Owner.</p>
          <Link href="/invoice" className="text-sm text-violet-600 hover:underline">← Kembali</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3">
        <Link href={projectId ? `/projects/${projectId}` : '/invoice'} className="text-gray-400 hover:text-gray-600 text-lg" aria-label="Kembali">←</Link>
        <div>
          <h1 className="text-base font-bold text-gray-900">Catat quotation dari file PM</h1>
          <p className="text-xs text-gray-500">Quotation yang sudah dibuat PM di Excel → tercatat <strong>WON</strong> tanpa approval, siap dibuatkan invoice.</p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {/* ── Langkah 1 ── */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Project *</label>
              <select aria-label="Project" className="input w-full" value={projectId} onChange={e => setProjectId(e.target.value)}>
                <option value="">— pilih project —</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.code ? `${p.code} — ` : ''}{p.name}</option>)}
              </select>
              {wonQuots.length > 0 && (
                <p className="text-[11px] text-amber-700 mt-1">Project ini sudah punya quotation WON ({wonQuots.map(q => q.quotationNumber).join(', ')}). Quotation baru akan dicatat sebagai <strong>Add Cost</strong>.</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Diterbitkan atas nama *</label>
              <div className="grid grid-cols-2 gap-2">
                {COMPANIES.map(c => (
                  <button key={c.code} type="button" onClick={() => setCompany(c.code)}
                    className={`text-left rounded-lg border px-3 py-2 ${company === c.code ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300' : 'border-gray-200 bg-white hover:bg-gray-50'}`}>
                    <span className="block text-sm font-semibold text-gray-800">{c.label}</span>
                    <span className="block text-[11px] text-gray-500">{c.sub}</span>
                  </button>
                ))}
              </div>
              {parsed?.company && <p className="text-[11px] text-gray-500 mt-1">Terdeteksi dari PDF: {parsed.company === 'AKB' ? 'AKB' : 'Watermark'}</p>}
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            {projectPdf && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2">
                <span className="text-xs text-emerald-900 flex-1 min-w-0">PM sudah mengunggah file quotation ke project ini: <strong>{project.quotationFileName || 'quotation.pdf'}</strong></span>
                <button type="button" onClick={() => readPdf(true)} disabled={parsing} className="btn-primary text-xs disabled:opacity-50">
                  {parsing && useProjectFile ? 'Membaca…' : '📄 Baca file ini'}
                </button>
              </div>
            )}
            {projectLink && (
              <p className="mb-3 text-xs text-gray-600">
                Link quotation dari PM: <a href={projectLink} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline">🔗 buka</a> — unduh sebagai PDF, lalu pilih di bawah.
              </p>
            )}
            <label className="block text-xs font-medium text-gray-600 mb-1">PDF quotation dari PM</label>
            <FileDrop value={file} accept="application/pdf,.pdf" types={['application/pdf']} maxBytes={4 * 1024 * 1024}
              label="Pilih file PDF" hint="PDF maks 4 MB — salah pilih? klik ✕ Hapus"
              onChange={f => { setFile(f); setUseProjectFile(false); setParseErr('') }}
              onError={m => setParseErr(m)} />
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <button type="button" onClick={() => readPdf(false)} disabled={!file || parsing} className="btn-primary text-sm disabled:opacity-50">
                {parsing ? 'Membaca…' : '📄 Baca PDF'}
              </button>
              <span className="text-xs text-gray-400">atau</span>
              <button type="button" onClick={() => { setParsed(null); setUseProjectFile(false); startForm(null) }} className="btn-secondary text-sm">Isi manual</button>
            </div>
            <p className="text-[11px] text-gray-500 mt-1.5">
              Bisa membaca PDF hasil <em>Save as PDF</em> dari Excel (format kolom NO · ITEM · RATE · UNIT · DAY · SUB TOTAL).
              Link Google Drive tidak bisa dibaca aplikasi — unduh dulu PDF-nya. PDF hasil scan/foto: pakai <em>Isi manual</em>.
            </p>
            {parseErr && <p className="text-xs text-red-600 mt-2">{parseErr}</p>}
          </div>
        </div>

        {form && (
          <>
            {/* ── Data quotation ── */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
              <h2 className="text-sm font-semibold text-gray-800">Data quotation</h2>
              <div className="grid sm:grid-cols-3 gap-3">
                <Field label="No. quotation *"><input className="input w-full font-mono" value={form.quotationNumber} onChange={setF('quotationNumber')} placeholder="AKB/EVENT/QUOT/2026/152" /></Field>
                <Field label="Klien"><input className="input w-full" value={form.clientName} onChange={setF('clientName')} /></Field>
                <Field label="Nama event / project"><input className="input w-full" value={form.eventName} onChange={setF('eventName')} /></Field>
                <Field label="Lokasi"><input className="input w-full" value={form.location} onChange={setF('location')} /></Field>
                <Field label="Tanggal event"><input className="input w-full" value={form.eventDate} onChange={setF('eventDate')} placeholder="15 Januari 2027" /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Agency fee %"><input className="input w-full" inputMode="decimal" value={form.agencyFeePercent} onChange={setF('agencyFeePercent')} /></Field>
                  <Field label="PPN">
                    <label className="flex items-center gap-1.5 text-sm h-[38px]">
                      <input type="checkbox" checked={form.includesPpn} onChange={setF('includesPpn')} />
                      <input className="input w-14 px-2" inputMode="decimal" value={form.ppnPercent} onChange={setF('ppnPercent')} disabled={!form.includesPpn} aria-label="Persen PPN" />%
                    </label>
                  </Field>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.isAddCost} onChange={setF('isAddCost')} />
                Add Cost (quotation tambahan di luar quotation utama project ini)
              </label>
            </div>

            {/* ── Item ── */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-800">Rincian item</h2>
                <p className="text-[11px] text-gray-500">Rate kosong = <strong>By Client</strong> (tanpa biaya). Klik ▸ untuk melihat/ubah rincian.</p>
              </div>
              {parsed?.warnings?.length > 0 && (
                <ul className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 list-disc pl-6 space-y-0.5">
                  {parsed.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}
              {form.sections.map((sec, si) => (
                <div key={si} className="border border-gray-200 rounded-lg overflow-hidden">
                  <div className="flex gap-2 items-center bg-gray-50 px-3 py-2">
                    <input className="input w-12 text-center px-1 font-semibold" value={sec.letter} onChange={e => updSec(si, { letter: e.target.value })} aria-label="Huruf bagian" />
                    <input className="input flex-1 font-semibold" value={sec.name} onChange={e => updSec(si, { name: e.target.value })} placeholder="Nama bagian, mis. EQUIPMENT" aria-label="Nama bagian" />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[760px]">
                      <thead>
                        <tr className="text-[11px] text-gray-500 border-b border-gray-100">
                          <th className="w-8"></th>
                          <th className="text-left px-2 py-1.5 font-medium">Item</th>
                          <th className="text-right px-2 font-medium w-32">Rate</th>
                          <th className="text-right px-2 font-medium w-16">Qty</th>
                          <th className="text-left px-2 font-medium w-28">Unit</th>
                          <th className="text-right px-2 font-medium w-14">Day</th>
                          <th className="text-right px-2 font-medium w-32">Sub total</th>
                          <th className="px-2 font-medium w-12">ASF</th>
                          <th className="w-8"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {sec.items.map((it, ii) => {
                          const r = toNum(it.rate)
                          const sub = r == null ? null : r * (toNum(it.qty) || 1) * (toNum(it.days) || 1)
                          const key = `${si}-${ii}`
                          return (
                            <FragmentRow key={key}>
                              <tr className="border-b border-gray-50 align-top">
                                <td className="pl-2 pt-2">
                                  <button type="button" onClick={() => setOpenDetail(o => ({ ...o, [key]: !o[key] }))} className="text-gray-400 hover:text-gray-700 text-xs" aria-label="Rincian item">
                                    {openDetail[key] ? '▾' : '▸'}
                                  </button>
                                </td>
                                <td className="px-2 py-1">
                                  <input className="input w-full py-1" value={it.description} onChange={e => updItem(si, ii, { description: e.target.value })} aria-label="Nama item" />
                                  {!openDetail[key] && it.detailText && <p className="text-[11px] text-gray-400 truncate max-w-[340px] mt-0.5">{it.detailText.split('\n').join(' · ')}</p>}
                                </td>
                                <td className="px-2 py-1"><input className="input w-full py-1 text-right" inputMode="numeric" value={it.rate} placeholder="By Client" onChange={e => updItem(si, ii, { rate: e.target.value })} aria-label="Rate" /></td>
                                <td className="px-2 py-1"><input className="input w-full py-1 text-right" inputMode="decimal" value={it.qty} onChange={e => updItem(si, ii, { qty: e.target.value })} aria-label="Qty" /></td>
                                <td className="px-2 py-1"><input className="input w-full py-1" value={it.unitType} onChange={e => updItem(si, ii, { unitType: e.target.value })} aria-label="Unit" /></td>
                                <td className="px-2 py-1"><input className="input w-full py-1 text-right" inputMode="decimal" value={it.days} onChange={e => updItem(si, ii, { days: e.target.value })} aria-label="Day" /></td>
                                <td className="px-2 py-2 text-right whitespace-nowrap">{sub == null ? <span className="text-xs text-gray-400">By Client</span> : rp(sub)}</td>
                                <td className="px-2 py-2 text-center"><input type="checkbox" checked={it.includeAgencyFee} disabled={r == null} onChange={e => updItem(si, ii, { includeAgencyFee: e.target.checked })} aria-label="Kena agency fee" /></td>
                                <td className="pr-2 pt-2"><button type="button" onClick={() => delItem(si, ii)} className="text-gray-300 hover:text-red-500 text-xs" aria-label="Hapus item">✕</button></td>
                              </tr>
                              {openDetail[key] && (
                                <tr className="border-b border-gray-50">
                                  <td></td>
                                  <td colSpan={8} className="px-2 pb-2">
                                    <textarea className="input w-full text-xs" rows={Math.min(8, Math.max(2, (it.detailText || '').split('\n').length))}
                                      value={it.detailText} onChange={e => updItem(si, ii, { detailText: e.target.value })} placeholder="Rincian (satu baris per poin)" aria-label="Rincian item" />
                                  </td>
                                </tr>
                              )}
                            </FragmentRow>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-3 py-1.5 bg-white">
                    <button type="button" onClick={() => addItem(si)} className="text-xs text-indigo-600 hover:underline">+ Tambah item</button>
                  </div>
                </div>
              ))}
              <button type="button" onClick={addSec} className="text-xs text-indigo-600 hover:underline">+ Tambah bagian</button>
            </div>

            {/* ── Total & cek ── */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 grid sm:grid-cols-2 gap-4">
              <div className="space-y-1 text-sm">
                <Row l="Sub Total" v={rp(calc.base)} />
                <Row l={`Agency Fee ${toNum(form.agencyFeePercent) || 0}%`} v={rp(calc.fee)} />
                {form.includesPpn && <Row l={`PPN ${toNum(form.ppnPercent) || 11}%`} v={rp(calc.ppn)} />}
                <Row l="Grand Total" v={rp(calc.grand)} bold />
              </div>
              <div>
                {checks.length > 0 ? (
                  <div className={`rounded-lg border px-3 py-2 text-xs ${mismatch ? 'border-red-200 bg-red-50' : 'border-emerald-200 bg-emerald-50'}`}>
                    <p className={`font-semibold mb-1 ${mismatch ? 'text-red-700' : 'text-emerald-700'}`}>
                      {mismatch ? '⚠ Total belum cocok dengan PDF' : '✓ Total cocok dengan PDF'}
                    </p>
                    {checks.map(c => (
                      <p key={c.label} className={c.ok ? 'text-emerald-800' : 'text-red-700'}>
                        {c.ok ? '✓' : '✕'} {c.label}: PDF {rp(c.expected)}{c.ok ? '' : ` · terhitung ${rp(c.actual)}`}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500">Isi manual — cocokkan Grand Total dengan dokumen dari PM sebelum menyimpan.</p>
                )}
              </div>
            </div>

            {saveErr && <p className="text-sm text-red-600">{saveErr}</p>}
            <div className="flex flex-wrap gap-2 justify-end">
              {mismatch && saveErr && <button type="button" onClick={() => save(true)} disabled={saving} className="btn-secondary text-sm">Simpan walau beda</button>}
              <button type="button" onClick={() => save(false)} disabled={saving} className="btn-primary text-sm disabled:opacity-50">
                {saving ? 'Menyimpan…' : 'Simpan sebagai WON'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function FragmentRow({ children }) { return <>{children}</> }
function Field({ label, children }) {
  return <div><label className="block text-xs text-gray-500 mb-1">{label}</label>{children}</div>
}
function Row({ l, v, bold }) {
  return <div className={`flex justify-between ${bold ? 'font-semibold text-gray-900 border-t border-gray-100 pt-1' : 'text-gray-600'}`}><span>{l}</span><span>{v}</span></div>
}
