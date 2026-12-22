'use client'
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { MagnifyingGlassIcon, ChevronDownIcon, PlusIcon } from '@heroicons/react/24/outline'
import Navbar from '@/components/Navbar'
import LoadError from '@/components/LoadError'
import VendorLeaderboard from '@/components/VendorLeaderboard'
import {
  VENDOR_TYPES, VENDOR_SUBCATEGORIES, VENDOR_STATUSES,
  VENDOR_TIERS, VENDOR_TIER_LABEL, VENDOR_TIER_SHORT, VENDOR_TIER_COLOR, VENDOR_TIER_MIN_SLOTS,
  SCORECARD_DIMENSIONS,
} from '@/lib/constants'
import DialogKeyboard from '@/components/DialogKeyboard'
import { projectLabel } from '@/lib/projectLabel'
import { VENDOR_FILE_MAX_BYTES, VENDOR_FILE_MAX_COUNT, VENDOR_FILE_TYPES } from '@/lib/vendorFiles'

// helpers
const fmt = n => n == null ? '–' : `${(n / 1_000_000).toFixed(0)} jt`
const star = n => n == null ? '–' : `★ ${n.toFixed(1)}`
const tierStyle = t => VENDOR_TIER_COLOR[t] ?? { bg: 'bg-gray-100', text: 'text-gray-600', border: 'border-gray-200', badge: 'bg-gray-500 text-white' }

const TIER_DESC = {
  A: 'Output premium, reputasi terbaik, harga kompetitif. Prioritas utama untuk project high-value.',
  B: 'Kualitas standar terpercaya, harga moderat. Pilihan utama untuk mayoritas project.',
  C: 'Cadangan strategis, harga lebih terjangkau, cocok untuk project budget-sensitive.',
}

function TierBadge({ tier }) {
  if (!tier) return <span className="text-xs text-gray-400 italic">Belum tier</span>
  const s = tierStyle(tier)
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${s.badge}`}>
      Tier {tier}
    </span>
  )
}

const statusStyle = st => st === 'Active' ? 'bg-green-100 text-green-700' : st === 'Blacklist' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500'
const actionBtn = 'min-h-[36px] rounded-lg border border-brand-200 px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50 transition-[background-color,transform] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500'

// Anggota tim yang menginput vendor (beda dengan PIC vendor). Data import lama hanya punya nama teks.
const uploaderName = v => (v?.enteredBy?.name || v?.enteredByName || '').trim()
const initialsOf = name => name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()

function UploaderBadge({ vendor }) {
  const name = uploaderName(vendor)
  if (!name) return null
  return (
    <span role="img" aria-label={`Diinput oleh ${name}`} title={`Diinput oleh ${name}`}
      className="inline-flex shrink-0 items-center justify-center w-6 h-6 rounded-full bg-brand-100 text-[10px] font-bold text-brand-800">
      {initialsOf(name)}
    </span>
  )
}

// Meter slot AVL: satu kotak per slot minimum, hijau kalau tier sudah memenuhi minimum.
function SlotMeter({ tier, filled }) {
  const ok = filled >= VENDOR_TIER_MIN_SLOTS
  return (
    <span className="flex items-center gap-1.5" role="img" aria-label={`Tier ${tier}: ${filled} dari ${VENDOR_TIER_MIN_SLOTS} slot terisi`}>
      <span aria-hidden="true" className="text-xs font-bold text-gray-700 w-2.5">{tier}</span>
      <span aria-hidden="true" className="flex gap-0.5">
        {Array.from({ length: VENDOR_TIER_MIN_SLOTS }, (_, i) => (
          <span key={i} className={`w-2 h-3 rounded-sm ${i < filled ? (ok ? 'bg-green-600' : 'bg-brand-600') : 'bg-gray-200'}`} />
        ))}
      </span>
      <span aria-hidden="true" className="text-xs tabular-nums text-gray-500">{filled}/{VENDOR_TIER_MIN_SLOTS}</span>
    </span>
  )
}

function VendorCard({ vendor, onEdit, onRate }) {
  const files = vendorFiles(vendor).length
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold text-gray-900 break-words">{vendor.name}</p>
        {vendor.scorecardAvg != null && (
          <span className="shrink-0 text-xs font-bold tabular-nums text-gray-700">{star(vendor.scorecardAvg)}</span>
        )}
      </div>
      <div className="mt-0.5 flex items-end justify-between gap-2">
        <p className="min-w-0 text-xs text-gray-500 break-words">
          {[vendor.city, vendor.picContact].filter(Boolean).join(' · ') || 'Kota dan PIC belum diisi'}
        </p>
        <UploaderBadge vendor={vendor} />
      </div>
      {(vendor.status !== 'Active' || vendor.totalProjectsUsed > 0 || files > 0) && (
        <div className="mt-2 flex items-center gap-2 flex-wrap text-xs">
          {vendor.status !== 'Active' && <span className={`px-1.5 py-0.5 rounded-full font-semibold ${statusStyle(vendor.status)}`}>{vendor.status}</span>}
          {vendor.totalProjectsUsed > 0 && <span className="text-gray-500">{vendor.totalProjectsUsed}× dipakai</span>}
          {files > 0 && <button onClick={() => onEdit(vendor)} className="text-brand-600 hover:underline">{files} lampiran</button>}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button onClick={() => onEdit(vendor)} className={`${actionBtn} flex-1`} aria-label={`Edit ${vendor.name}`}>Edit</button>
        <button onClick={() => onRate(vendor)} className={`${actionBtn} flex-1`} aria-label={`Beri nilai ${vendor.name}`}>Beri nilai</button>
      </div>
    </div>
  )
}

function TierColumn({ tier, vendors, filled, onEdit, onRate, onAdd }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2 mb-2">
        <TierBadge tier={tier} />
        <span className="text-xs font-semibold text-gray-700">{VENDOR_TIER_SHORT[tier]}</span>
      </div>
      <div className="space-y-2">
        {vendors.map(v => <VendorCard key={v.id} vendor={v} onEdit={onEdit} onRate={onRate} />)}
        {filled < VENDOR_TIER_MIN_SLOTS ? (
          <button
            onClick={onAdd}
            className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand-300 text-xs font-semibold text-brand-700 hover:bg-white transition-[background-color,transform] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <PlusIcon className="w-4 h-4" aria-hidden="true" />
            Isi slot Tier {tier} (kurang {VENDOR_TIER_MIN_SLOTS - filled})
          </button>
        ) : vendors.length === 0 && (
          <p className="text-xs text-gray-500 text-center py-3">Tidak ada yang cocok dengan filter</p>
        )}
      </div>
    </div>
  )
}

function SubCategorySection({ title, vendors, slots, onEdit, onRate, onAdd, isOpen, onToggle }) {
  const untiered = vendors.filter(v => !v.qualityTier)
  const isComplete = VENDOR_TIERS.every(t => slots[t] >= VENDOR_TIER_MIN_SLOTS)

  return (
    <div className="card overflow-hidden">
      <button
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left hover:bg-brand-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
      >
        <span className="flex-1 min-w-[10rem]">
          <span className="block text-sm font-semibold text-gray-900">{title}</span>
          <span className="block text-xs text-gray-500">
            {vendors.length} vendor
            {untiered.length > 0 && <span className="text-amber-700 font-semibold"> · {untiered.length} belum di-tier</span>}
            {isComplete && <span className="text-green-700 font-semibold"> · AVL lengkap</span>}
          </span>
        </span>
        <span className="flex items-center gap-4">
          {VENDOR_TIERS.map(t => <SlotMeter key={t} tier={t} filled={slots[t]} />)}
        </span>
        <ChevronDownIcon aria-hidden="true" className={`w-4 h-4 text-gray-500 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && (
        <div className="border-t border-gray-200 bg-gray-50 p-3 space-y-4">
          {untiered.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-amber-700 mb-2">Belum di-tier, buka Edit untuk menentukan tier</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {untiered.map(v => <VendorCard key={v.id} vendor={v} onEdit={onEdit} onRate={onRate} />)}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {VENDOR_TIERS.map(t => (
              <TierColumn
                key={t}
                tier={t}
                vendors={vendors.filter(v => v.qualityTier === t)}
                filled={slots[t]}
                onEdit={onEdit}
                onRate={onRate}
                onAdd={() => onAdd(t)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// Rating modal (5-dimension scorecard)
function RatingModal({ vendor, onClose, onSaved }) {
  const [dims, setDims] = useState({ ratingQuality: 3, ratingTimeliness: 3, ratingCommunication: 3, ratingValue: 3, ratingFlexibility: 3 })
  const [selectedProject, setSelectedProject] = useState(null) // { id, name }
  const [projects, setProjects] = useState([])
  const [projectSearch, setProjectSearch] = useState('')
  const [showProjectDrop, setShowProjectDrop] = useState(false)
  const [review, setReview] = useState('')
  const [usageDate, setUsageDate] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/projects?limit=200')
      .then(r => r.json())
      .then(d => setProjects(Array.isArray(d) ? d : (d.projects || [])))
      .catch(() => {})
  }, [])

  const filteredProjects = useMemo(() => {
    const q = projectSearch.toLowerCase()
    return projects.filter(p =>
      !q || projectLabel(p).toLowerCase().includes(q)
    ).slice(0, 30)
  }, [projects, projectSearch])

  const weighted = useMemo(() => {
    let total = 0, wSum = 0
    for (const d of SCORECARD_DIMENSIONS) {
      total += dims[d.key] * d.weight
      wSum += d.weight
    }
    return wSum > 0 ? (total / wSum).toFixed(1) : '–'
  }, [dims])

  async function handleSave() {
    setSaving(true)
    try {
      const res = await fetch(`/api/vendors/${vendor.id}/ratings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...dims,
          projectId:   selectedProject?.id   || null,
          projectName: selectedProject?.name || null,
          review:      review || null,
          usageDate:   usageDate || null,
        }),
      })
      if (!res.ok) { const e = await res.json(); alert(e.error || 'Gagal'); return }
      onSaved()
    } finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <DialogKeyboard onClose={onClose} />
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-gray-100">
          <div>
            <p className="font-bold text-gray-900">{vendor.name}</p>
            <p className="text-xs text-gray-500">5-Dimension Scorecard</p>
          </div>
          <button aria-label="Tutup" onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div className="relative">
            <label className="label">Project <span className="text-gray-400 font-normal">(opsional)</span></label>
            {selectedProject ? (
              <div className="flex items-center gap-2 p-2.5 border border-brand-300 bg-brand-50 rounded-lg">
                <span className="text-sm font-medium text-gray-800 flex-1 truncate">{selectedProject.name}</span>
                <button aria-label="Hapus pilihan project" onClick={() => { setSelectedProject(null); setProjectSearch('') }} className="text-gray-400 hover:text-red-500 text-xs">✕</button>
              </div>
            ) : (
              <div className="relative">
                <input
                  className="input"
                  value={projectSearch}
                  onChange={e => { setProjectSearch(e.target.value); setShowProjectDrop(true) }}
                  onFocus={() => setShowProjectDrop(true)}
                  onBlur={() => setTimeout(() => setShowProjectDrop(false), 150)}
                  placeholder="Cari klien / nama project..."
                />
                {showProjectDrop && filteredProjects.length > 0 && (
                  <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                    {filteredProjects.map(p => (
                      <button
                        key={p.id}
                        onMouseDown={() => { setSelectedProject({ id: p.id, name: projectLabel(p) }); setProjectSearch(''); setShowProjectDrop(false) }}
                        className="w-full text-left px-3 py-2 hover:bg-brand-50 flex items-center gap-2 border-b border-gray-50 last:border-0"
                      >
                        <span className="text-sm text-gray-800 truncate">{projectLabel(p)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div>
            <label className="label">Tanggal Pemakaian</label>
            <input aria-label="Tanggal Pemakaian" type="date" className="input" value={usageDate} onChange={e => setUsageDate(e.target.value)} />
          </div>
          <div className="border border-gray-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-gray-700">Penilaian Dimensi</p>
              <span className="text-sm font-bold text-brand-700">Overall: ★ {weighted}</span>
            </div>
            {SCORECARD_DIMENSIONS.map(d => (
              <div key={d.key}>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs text-gray-600">{d.label}</label>
                  <span className="text-xs font-semibold text-gray-900">{dims[d.key]}/5</span>
                </div>
                <div className="flex gap-1.5">
                  {[1,2,3,4,5].map(n => (
                    <button
                      key={n}
                      onClick={() => setDims(p => ({ ...p, [d.key]: n }))}
                      className={`flex-1 h-8 rounded-lg text-sm font-bold border transition-all ${dims[d.key] === n ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-200 text-gray-400 hover:border-brand-300 hover:text-brand-500'}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div>
            <label className="label">Catatan / Review</label>
            <textarea aria-label="Catatan / Review" className="input resize-none" rows={3} value={review} onChange={e => setReview(e.target.value)} placeholder="Opsional, ceritakan pengalaman bekerjasama" />
          </div>
        </div>
        <div className="px-5 pb-5 flex gap-2">
          <button onClick={onClose} className="btn-secondary flex-1">Batal</button>
          <button onClick={handleSave} disabled={saving} className="btn-primary flex-1">{saving ? 'Menyimpan...' : 'Simpan Nilai'}</button>
        </div>
      </div>
    </div>
  )
}

// Lampiran vendor (gambar & PDF)
const isPdfFile = f => (f.type || '').includes('pdf') || /\.pdf($|\?)/i.test(f.url || f.name || '')
const fmtSize = b => !b ? '' : b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
const vendorFiles = v => (Array.isArray(v?.photos) ? v.photos : [])

// Upload satu file: minta signed URL, kirim file langsung ke storage, lalu catat ke vendor.
async function uploadVendorFile(vendorId, file) {
  const meta = { name: file.name, type: file.type, size: file.size }
  const signRes = await fetch(`/api/vendors/${vendorId}/photos`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'sign', ...meta }),
  })
  const sign = await signRes.json().catch(() => ({}))
  if (!signRes.ok) throw new Error(sign.error || `${file.name}: gagal menyiapkan upload`)

  const body = new FormData()
  body.append('cacheControl', '3600')
  body.append('', file)
  const put = await fetch(sign.signedUrl, { method: 'PUT', headers: { 'x-upsert': 'false' }, body })
  if (!put.ok) throw new Error(`${file.name}: upload gagal (${put.status})`)

  const confirmRes = await fetch(`/api/vendors/${vendorId}/photos`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'confirm', path: sign.path, ...meta }),
  })
  const done = await confirmRes.json().catch(() => ({}))
  if (!confirmRes.ok) throw new Error(done.error || `${file.name}: gagal menyimpan lampiran`)
}

function FileTile({ name, href, preview, pdf, size, isNew, onRemove }) {
  return (
    <div className="relative rounded-xl border border-gray-200 bg-white overflow-hidden">
      <a href={href} target="_blank" rel="noopener noreferrer" className="block" title={name}>
        {pdf ? (
          <div className="h-24 flex items-center justify-center bg-red-50">
            <span className="text-sm font-bold text-red-600">PDF</span>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview || href} alt={name} className="h-24 w-full object-cover bg-gray-100" />
        )}
        <div className="px-2 py-1.5">
          <p className="text-xs text-gray-800 truncate">{name}</p>
          <p className="text-[11px] text-gray-400">{isNew ? 'Baru, diupload saat simpan' : fmtSize(size)}</p>
        </div>
      </a>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Hapus ${name}`}
        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-white/90 border border-gray-200 text-gray-500 hover:text-red-600 text-xs"
      >
        ✕
      </button>
    </div>
  )
}

function VendorAttachments({ existing, removed, pending, onRemoveExisting, onAdd, onRemovePending }) {
  const kept = existing.filter(f => !removed.includes(f.url))
  const total = kept.length + pending.length
  const canAdd = total < VENDOR_FILE_MAX_COUNT

  function handlePick(e) {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''
    const ok = []
    const rejected = []
    for (const f of picked) {
      if (!VENDOR_FILE_TYPES.includes(f.type)) rejected.push(`${f.name}: hanya gambar (JPG, PNG, WEBP) atau PDF`)
      else if (f.size > VENDOR_FILE_MAX_BYTES) rejected.push(`${f.name}: lebih dari ${VENDOR_FILE_MAX_BYTES / 1024 / 1024} MB`)
      else ok.push(f)
    }
    const room = VENDOR_FILE_MAX_COUNT - total
    if (ok.length > room) rejected.push(`Maksimal ${VENDOR_FILE_MAX_COUNT} lampiran per vendor`)
    if (rejected.length) alert(rejected.join('\n'))
    if (ok.length && room > 0) onAdd(ok.slice(0, room))
  }

  return (
    <div className="col-span-2">
      <label className="label">Lampiran (company profile, pricelist, foto)</label>
      {total > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
          {kept.map(f => (
            <FileTile key={f.url} name={f.name || 'File'} href={f.url} pdf={isPdfFile(f)} size={f.size} onRemove={() => onRemoveExisting(f.url)} />
          ))}
          {pending.map(p => (
            <FileTile key={p.key} name={p.file.name} href={p.preview} preview={p.preview} pdf={isPdfFile(p.file)} isNew onRemove={() => onRemovePending(p.key)} />
          ))}
        </div>
      )}
      {canAdd && (
        <label className="flex items-center justify-center gap-2 border border-dashed border-brand-300 rounded-xl px-3 py-3 text-sm text-brand-700 cursor-pointer hover:bg-brand-50">
          <input type="file" multiple accept={VENDOR_FILE_TYPES.join(',')} className="sr-only" onChange={handlePick} />
          + Tambah gambar / PDF
        </label>
      )}
      <p className="text-[11px] text-gray-400 mt-1">JPG, PNG, WEBP atau PDF, maksimal {VENDOR_FILE_MAX_BYTES / 1024 / 1024} MB per file, {VENDOR_FILE_MAX_COUNT} file per vendor.</p>
    </div>
  )
}

// Vendor form field helper (must be outside VendorFormModal to avoid remount on every keystroke)
function VendorField({ label, k, type = 'text', placeholder = '', form, set }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input" type={type} value={form[k]} onChange={e => set(k, e.target.value)} placeholder={placeholder} />
    </div>
  )
}

// Vendor form modal (add / edit)
const EMPTY_FORM = {
  name: '', vendorType: '', subCategory: '', qualityTier: '',
  province: '', city: '', address: '', area: '',
  capacity: '', ballroomCapacity: '', meetingCapacity: '',
  website: '', instagram: '', output: '', productService: '', status: 'Active',
  picContact: '', phone: '', email: '', priceMin: '', priceMax: '', priceNote: '', notes: '',
  bankName: '', bankAccountNumber: '', accountHolder: '', npwp: '',
}

function VendorFormModal({ vendor, preset, onClose, onSaved }) {
  const isEdit = !!vendor
  const [form, setForm] = useState(isEdit ? { ...EMPTY_FORM, ...vendor, qualityTier: vendor.qualityTier || '' } : { ...EMPTY_FORM, ...preset })
  const [saving, setSaving] = useState(false)
  const [savingLabel, setSavingLabel] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])   // [{ key, file, preview }]
  const [removedUrls, setRemovedUrls] = useState([])
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  // Bersihkan preview lokal saat modal ditutup
  const pendingRef = useRef(pendingFiles)
  pendingRef.current = pendingFiles
  useEffect(() => () => pendingRef.current.forEach(p => URL.revokeObjectURL(p.preview)), [])

  function addFiles(files) {
    setPendingFiles(prev => [
      ...prev,
      ...files.map(file => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, preview: URL.createObjectURL(file) })),
    ])
  }
  function removePending(key) {
    setPendingFiles(prev => {
      const hit = prev.find(p => p.key === key)
      if (hit) URL.revokeObjectURL(hit.preview)
      return prev.filter(p => p.key !== key)
    })
  }

  const subCats = form.vendorType ? (VENDOR_SUBCATEGORIES[form.vendorType] || []) : []

  async function handleSave() {
    if (!form.name.trim()) { alert('Nama vendor wajib diisi'); return }
    if (!form.vendorType) { alert('Jenis vendor wajib dipilih'); return }
    setSaving(true)
    setSavingLabel('Menyimpan...')
    try {
      const url = isEdit ? `/api/vendors/${vendor.id}` : '/api/vendors'
      const method = isEdit ? 'PATCH' : 'POST'
      const fields = { ...form }
      delete fields.photos
      delete fields.enteredBy
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, qualityTier: form.qualityTier || null }),
      })
      if (!res.ok) { const e = await res.json().catch(() => ({})); alert(e.error || 'Gagal'); return }
      const saved = await res.json().catch(() => null)
      const vendorId = isEdit ? vendor.id : saved?.id

      // Lampiran: hapus yang ditandai, lalu upload file baru satu per satu
      const failed = []
      if (vendorId) {
        for (const fileUrl of removedUrls) {
          const r = await fetch(`/api/vendors/${vendorId}/photos`, {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: fileUrl }),
          })
          if (!r.ok) failed.push('Gagal menghapus satu lampiran')
        }
        for (let i = 0; i < pendingFiles.length; i++) {
          setSavingLabel(`Upload ${i + 1}/${pendingFiles.length}...`)
          try { await uploadVendorFile(vendorId, pendingFiles[i].file) }
          catch (err) { failed.push(err.message) }
        }
      } else if (pendingFiles.length) {
        failed.push('Vendor tersimpan, tapi lampiran belum terupload. Buka Edit untuk upload ulang.')
      }
      if (failed.length) alert(`Data vendor tersimpan, tapi ada lampiran yang gagal:\n${failed.join('\n')}`)
      onSaved()
    } finally { setSaving(false); setSavingLabel('') }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogKeyboard onClose={onClose} />
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-gray-100">
          <div>
            <p className="font-bold text-gray-900 text-lg">{isEdit ? 'Edit Vendor' : 'Tambah Vendor Baru'}</p>
            {uploaderName(vendor) && <p className="text-xs text-gray-500">Diinput oleh {uploaderName(vendor)}</p>}
          </div>
          <button aria-label="Tutup" onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <div className="px-5 py-4 grid grid-cols-2 gap-3">
          <div className="col-span-2"><VendorField label="Nama Vendor *" k="name" form={form} set={set} /></div>

          <div>
            <label className="label">Jenis Vendor *</label>
            <select aria-label="Jenis Vendor" className="select" value={form.vendorType} onChange={e => { set('vendorType', e.target.value); set('subCategory', '') }}>
              <option value="">Pilih</option>
              {VENDOR_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Sub-Kategori</label>
            <select aria-label="Sub-Kategori" className="select" value={form.subCategory} onChange={e => set('subCategory', e.target.value)} disabled={!subCats.length}>
              <option value="">Pilih</option>
              {subCats.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>

          <div>
            <label className="label">Tier Kualitas (SCM)</label>
            <select aria-label="Tier Kualitas (SCM)" className="select" value={form.qualityTier} onChange={e => set('qualityTier', e.target.value)}>
              <option value="">Belum ditentukan</option>
              {VENDOR_TIERS.map(t => <option key={t} value={t}>{VENDOR_TIER_LABEL[t]}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select aria-label="Status" className="select" value={form.status} onChange={e => set('status', e.target.value)}>
              {VENDOR_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>

          <VendorField label="Kota" k="city" form={form} set={set} />
          <VendorField label="Provinsi" k="province" form={form} set={set} />
          <div className="col-span-2"><VendorField label="Alamat" k="address" form={form} set={set} /></div>
          <VendorField label="Area / Kawasan" k="area" form={form} set={set} />
          <VendorField label="PIC / Kontak" k="picContact" form={form} set={set} />
          <VendorField label="Nomor HP / WA" k="phone" type="tel" form={form} set={set} />
          <VendorField label="Email" k="email" type="email" form={form} set={set} />
          <VendorField label="Website" k="website" form={form} set={set} />
          <VendorField label="Instagram" k="instagram" placeholder="@handle" form={form} set={set} />
          <div className="col-span-2"><VendorField label="Output / Produk & Jasa" k="productService" form={form} set={set} /></div>
          <VendorField label="Harga Min (Rp)" k="priceMin" type="number" form={form} set={set} />
          <VendorField label="Harga Max (Rp)" k="priceMax" type="number" form={form} set={set} />
          <div className="col-span-2"><VendorField label="Catatan Harga" k="priceNote" form={form} set={set} /></div>
          <div className="col-span-2">
            <label className="label">Catatan Umum</label>
            <textarea aria-label="Catatan Umum" className="input resize-none" rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
          </div>

          <VendorAttachments
            existing={vendorFiles(vendor)}
            removed={removedUrls}
            pending={pendingFiles}
            onRemoveExisting={fileUrl => setRemovedUrls(prev => [...prev, fileUrl])}
            onAdd={addFiles}
            onRemovePending={removePending}
          />

          <div className="col-span-2 border-t border-gray-100 pt-3">
            <p className="text-xs font-bold text-gray-500 mb-2">Info Rekening</p>
          </div>
          <VendorField label="Bank" k="bankName" form={form} set={set} />
          <VendorField label="No. Rekening" k="bankAccountNumber" form={form} set={set} />
          <VendorField label="Nama Pemilik Rekening" k="accountHolder" form={form} set={set} />
          <VendorField label="NPWP" k="npwp" form={form} set={set} />
        </div>
        <div className="px-5 pb-5 flex gap-2 border-t border-gray-100 pt-3">
          <button onClick={onClose} className="btn-secondary flex-1">Batal</button>
          <button onClick={handleSave} disabled={saving} className="btn-primary flex-1">{saving ? (savingLabel || 'Menyimpan...') : (isEdit ? 'Simpan Perubahan' : 'Tambah Vendor')}</button>
        </div>
      </div>
    </div>
  )
}

// Main page
const NO_TIER = 'none'

export default function VendorsPage() {
  const [vendors, setVendors] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [filterType, setFilterType] = useState('')
  const [filterTier, setFilterTier] = useState('')
  const [filterStatus, setFilterStatus] = useState('Active')
  const [q, setQ] = useState('')
  const [view, setView] = useState('scm')  // 'scm' | 'table'
  const [openSections, setOpenSections] = useState({})
  const [editVendor, setEditVendor] = useState(null)
  const [rateVendor, setRateVendor] = useState(null)
  const [addPreset, setAddPreset] = useState(null) // null = form tertutup
  const [savedCount, setSavedCount] = useState(0)   // memicu skor pengisi data dimuat ulang

  // Semua vendor dimuat sekali; filter dihitung di browser supaya jumlah per jenis dan slot AVL tetap utuh.
  const load = useCallback(async () => {
    setFailed(false)
    try {
      const res = await fetch('/api/vendors')
      if (!res.ok) throw new Error()
      setVendors(await res.json())
    } catch { setFailed(true) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  function onSaved() {
    setAddPreset(null)
    setEditVendor(null)
    setRateVendor(null)
    setSavedCount(n => n + 1)
    load()
  }

  // Semua filter kecuali jenis, dipakai juga untuk angka di chip jenis.
  const beforeType = useMemo(() => {
    const lq = q.trim().toLowerCase()
    return vendors.filter(v =>
      (!filterStatus || v.status === filterStatus) &&
      (!filterTier || (filterTier === NO_TIER ? !v.qualityTier : v.qualityTier === filterTier)) &&
      (!lq || [v.name, v.city, v.picContact].some(x => (x ?? '').toLowerCase().includes(lq)))
    )
  }, [vendors, filterStatus, filterTier, q])

  const filtered = useMemo(
    () => filterType ? beforeType.filter(v => v.vendorType === filterType) : beforeType,
    [beforeType, filterType]
  )

  // Jenis baku + jenis lain yang ada di data (mis. hasil import), supaya tidak ada vendor yang hilang dari tampilan.
  const typeList = useMemo(
    () => [...VENDOR_TYPES, ...new Set(vendors.map(v => v.vendorType).filter(t => !VENDOR_TYPES.includes(t)))],
    [vendors]
  )

  // Slot AVL dihitung dari vendor Active saja, tidak terpengaruh filter.
  const slotsFor = useCallback((vt, sub) => {
    const inSection = vendors.filter(v => v.status === 'Active' && v.vendorType === vt && (v.subCategory || null) === sub)
    return Object.fromEntries(VENDOR_TIERS.map(t => [t, inSection.filter(v => v.qualityTier === t).length]))
  }, [vendors])

  // SCM view: group by vendorType → subCategory → tier
  const scmGroups = useMemo(() => typeList.map(vt => {
    const vtVendors = filtered.filter(v => v.vendorType === vt)
    if (!vtVendors.length) return null
    const known = VENDOR_SUBCATEGORIES[vt] ?? []
    const subs = [...known, ...new Set(vtVendors.map(v => v.subCategory).filter(s => s && !known.includes(s)))]
    const sections = subs
      .map(sub => ({ sub, vendors: vtVendors.filter(v => v.subCategory === sub) }))
      .filter(s => s.vendors.length > 0)
    const noSub = vtVendors.filter(v => !v.subCategory)
    if (noSub.length) sections.push({ sub: null, vendors: noSub })
    return { vt, sections, total: vtVendors.length }
  }).filter(Boolean), [filtered, typeList])

  const tiered = filtered.filter(v => v.qualityTier).length
  const rated = filtered.filter(v => v.scorecardAvg)
  const avgScore = rated.length ? (rated.reduce((s, v) => s + v.scorecardAvg, 0) / rated.length).toFixed(1) : null
  const untieredCount = filtered.length - tiered
  const hasFilter = !!(q || filterType || filterTier || filterStatus !== 'Active')

  function resetFilters() { setQ(''); setFilterType(''); setFilterTier(''); setFilterStatus('Active') }
  const addVendor = (preset = {}) => setAddPreset(preset)

  const chip = active => `shrink-0 min-h-[36px] flex items-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-[background-color,border-color,transform] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${active ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-brand-300'}`

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Vendor</h1>
            <p className="text-sm text-gray-500 mt-0.5">Approved Vendor List. Target minimal {VENDOR_TIER_MIN_SLOTS} vendor per tier di tiap sub-kategori.</p>
          </div>
          <button onClick={() => addVendor()} className="btn-primary flex items-center gap-1.5">
            <PlusIcon className="w-4 h-4" aria-hidden="true" />
            Tambah Vendor
          </button>
        </div>

        {!loading && !failed && (
          <dl className="card flex flex-wrap items-center gap-x-10 gap-y-3 px-5 py-4 mb-4">
            {[
              { label: hasFilter ? 'Vendor sesuai filter' : 'Vendor aktif', value: filtered.length },
              { label: 'Sudah di-tier', value: tiered },
              { label: 'Rata-rata nilai', value: avgScore ? `★ ${avgScore}` : 'Belum ada' },
            ].map(s => (
              <div key={s.label}>
                <dt className="text-xs text-gray-500">{s.label}</dt>
                <dd className="text-xl font-bold tabular-nums text-gray-900">{s.value}</dd>
              </div>
            ))}
            {untieredCount > 0 && filterTier !== NO_TIER && (
              <button
                onClick={() => setFilterTier(NO_TIER)}
                className="sm:ml-auto min-h-[40px] rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-800 hover:bg-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                Lihat {untieredCount} vendor belum di-tier
              </button>
            )}
          </dl>
        )}

        <VendorLeaderboard refreshKey={savedCount} onAdd={() => addVendor()} />

        <div className="flex flex-col sm:flex-row gap-2 mb-3">
          <div className="relative flex-1">
            <MagnifyingGlassIcon aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input aria-label="Cari vendor" type="search" className="input pl-9 h-10" placeholder="Cari nama, kota, atau PIC" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <select aria-label="Filter tier" className="select h-10 flex-1 sm:w-44" value={filterTier} onChange={e => setFilterTier(e.target.value)}>
              <option value="">Semua Tier</option>
              {VENDOR_TIERS.map(t => <option key={t} value={t}>{VENDOR_TIER_LABEL[t]}</option>)}
              <option value={NO_TIER}>Belum tier</option>
            </select>
            <select aria-label="Filter status" className="select h-10 flex-1 sm:w-40" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">Semua Status</option>
              {VENDOR_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div role="group" aria-label="Tampilan" className="flex h-10 shrink-0 rounded-xl border border-brand-200 bg-white p-1">
            {[{ key: 'scm', label: 'Per Tier' }, { key: 'table', label: 'Tabel' }].map(v => (
              <button key={v.key} onClick={() => setView(v.key)} aria-pressed={view === v.key}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${view === v.key ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-brand-50'}`}>
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap py-1 mb-4" role="group" aria-label="Filter jenis vendor">
          <button onClick={() => setFilterType('')} aria-pressed={!filterType} className={chip(!filterType)}>
            Semua Jenis <span className="tabular-nums opacity-80">{beforeType.length}</span>
          </button>
          {typeList.map(t => {
            const n = beforeType.filter(v => v.vendorType === t).length
            if (!n && filterType !== t) return null
            return (
              <button key={t} onClick={() => setFilterType(filterType === t ? '' : t)} aria-pressed={filterType === t} className={chip(filterType === t)}>
                {t} <span className="tabular-nums opacity-80">{n}</span>
              </button>
            )
          })}
        </div>

        {loading ? (
          <div role="status" aria-label="Memuat data vendor" className="space-y-2">
            {[0, 1, 2].map(i => <div key={i} className="card h-16 animate-pulse" />)}
          </div>
        ) : failed ? (
          <div className="card"><LoadError what="data vendor" onRetry={() => { setLoading(true); load() }} /></div>
        ) : filtered.length === 0 ? (
          <div className="card px-5 py-12 text-center">
            <p className="text-sm font-semibold text-gray-800">{vendors.length === 0 ? 'Belum ada vendor.' : 'Tidak ada vendor yang cocok dengan filter.'}</p>
            <button onClick={vendors.length === 0 ? () => addVendor() : resetFilters} className="btn-secondary mt-3">
              {vendors.length === 0 ? 'Tambah vendor pertama' : 'Reset filter'}
            </button>
          </div>
        ) : view === 'scm' ? (
          <div className="space-y-6">
            {scmGroups.map(({ vt, sections, total }) => (
              <section key={vt}>
                <div className="flex items-baseline gap-2 mb-2 px-1">
                  <h2 className="text-sm font-bold text-gray-900">{vt}</h2>
                  <span className="text-xs text-gray-500">{total} vendor</span>
                </div>
                <div className="space-y-2">
                  {sections.map(({ sub, vendors: secVendors }) => {
                    const key = `${vt}__${sub ?? '__nosub'}`
                    const isOpen = openSections[key] ?? (scmGroups.length === 1 && sections.length === 1 || !!q || filterTier === NO_TIER)
                    return (
                      <SubCategorySection
                        key={key}
                        title={sub || 'Tanpa sub-kategori'}
                        vendors={secVendors}
                        slots={slotsFor(vt, sub)}
                        onEdit={setEditVendor}
                        onRate={setRateVendor}
                        onAdd={tier => addVendor({ vendorType: vt, subCategory: sub || '', qualityTier: tier })}
                        isOpen={isOpen}
                        onToggle={() => setOpenSections(p => ({ ...p, [key]: !isOpen }))}
                      />
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left">
                  {['Vendor', 'Jenis', 'Tier', 'Nilai', 'Kota', 'PIC Vendor', 'Diinput', 'Status'].map(h => (
                    <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-500">{h}</th>
                  ))}
                  <th className="px-4 py-3"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(v => (
                  <tr key={v.id} className="border-b border-gray-100 last:border-0 hover:bg-brand-50 transition-colors">
                    <td className="px-4 py-3 font-semibold text-gray-900 min-w-[160px]">
                      {v.name}
                      {vendorFiles(v).length > 0 && <span className="block text-xs font-normal text-brand-600">{vendorFiles(v).length} lampiran</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                      {v.vendorType}
                      {v.subCategory && <span className="block text-xs text-gray-500">{v.subCategory}</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap"><TierBadge tier={v.qualityTier} /></td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-gray-900 whitespace-nowrap">{star(v.scorecardAvg)}</td>
                    <td className="px-4 py-3 text-gray-600">{v.city || '–'}</td>
                    <td className="px-4 py-3 text-gray-600">{v.picContact || '–'}</td>
                    <td className="px-4 py-3">{uploaderName(v) ? <UploaderBadge vendor={v} /> : <span className="text-gray-500">–</span>}</td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusStyle(v.status)}`}>{v.status}</span></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setEditVendor(v)} className={actionBtn} aria-label={`Edit ${v.name}`}>Edit</button>
                        <button onClick={() => setRateVendor(v)} className={actionBtn} aria-label={`Beri nilai ${v.name}`}>Nilai</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <details className="card mt-6 px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-gray-700">Panduan Tier SCM</summary>
          <dl className="mt-3 space-y-2">
            {VENDOR_TIERS.map(t => (
              <div key={t} className="flex items-start gap-3">
                <dt className="shrink-0"><TierBadge tier={t} /></dt>
                <dd className="text-sm text-gray-600"><span className="font-semibold text-gray-800">{VENDOR_TIER_SHORT[t]}.</span> {TIER_DESC[t]}</dd>
              </div>
            ))}
          </dl>
        </details>
      </main>

      {(addPreset || editVendor) && (
        <VendorFormModal
          vendor={editVendor}
          preset={addPreset}
          onClose={() => { setAddPreset(null); setEditVendor(null) }}
          onSaved={onSaved}
        />
      )}
      {rateVendor && (
        <RatingModal vendor={rateVendor} onClose={() => setRateVendor(null)} onSaved={onSaved} />
      )}
    </div>
  )
}
