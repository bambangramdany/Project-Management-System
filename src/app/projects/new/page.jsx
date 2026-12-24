'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { canViewAllProjects } from '@/lib/rbac'
import { CATEGORY_LABEL, EO_CATEGORIES, PH_CATEGORIES } from '@/lib/constants'
import Link from 'next/link'
import { monthLabel } from '@/lib/eventCalendar'
import { projectLabel } from '@/lib/projectLabel'
import { picOptions, canBePic } from '@/lib/projectPic'
import { followEndDate } from '@/lib/followEndDate'
import { INPUT_VIA_HRD } from '@/lib/hrdInput'

export default function NewProjectPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [clients, setClients] = useState([])
  const [team, setTeam] = useState([])
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({
    name: '', clientId: '', category: 'MEETING_CONFERENCE', budgetTier: 'MEDIUM',
    eventComplexity: 'MEDIUM', recommendation: 'MAINTAIN', picId: '', division: 'EVENT',
    briefDate: '', startDate: '', endDate: '', loadInDays: '', status: 'HOLD', pitchStatus: 'PITCH', notes: '', quotationNumber: '',
    estimatedValue: '', quotationDeadline: '', quotationStatus: 'PENDING',
  })
  const [customCategory, setCustomCategory] = useState('')
  const [multiDay, setMultiDay] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && !canViewAllProjects(session.user.role)) {
      router.push('/dashboard')
    }
  }, [status, session, router])

  useEffect(() => {
    if (status === 'authenticated') {
      const loadClients = () => fetch('/api/clients?simple=1').then(r => (r.ok ? r.json() : null)).then(list => list && setClients(list)).catch(() => {})
      loadClients()
      fetch('/api/team').then(r => r.json()).then(setTeam)
      // Klien yang baru ditambah di tab lain langsung muncul saat kembali ke form ini
      window.addEventListener('focus', loadClients)
      return () => window.removeEventListener('focus', loadClients)
    }
  }, [status])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Dari Kalender → "Jadikan project" pada Potensi Event: isi form otomatis
  const [prospect, setProspect] = useState(null)
  useEffect(() => {
    if (status !== 'authenticated') return
    const pid = new URLSearchParams(window.location.search).get('prospect')
    if (!pid) return
    fetch(`/api/event-prospects/${encodeURIComponent(pid)}`).then(r => (r.ok ? r.json() : null)).then(p => {
      if (!p || p.status !== 'OPEN') return
      setProspect(p)
      const ymd = d => (d ? String(d).slice(0, 10) : '')
      const start = ymd(p.startDate), end = ymd(p.endDate)
      if (start && end && end !== start) setMultiDay(true)
      setForm(f => ({
        ...f, name: p.name, clientId: p.clientId || '', division: p.division || f.division,
        category: p.division === 'PH' ? (PH_CATEGORIES[0] || f.category) : f.category,
        startDate: start, endDate: end && end !== start ? end : '', status: 'PITCHING',
        notes: [p.notes, p.monthKey ? `Perkiraan bulan acara: ${monthLabel(p.monthKey)} (tanggal belum pasti)` : ''].filter(Boolean).join('\n'),
      }))
    }).catch(() => {})
  }, [status])

  async function handleSubmit(e) {
    e.preventDefault()
    // resolve custom category
    const finalCategory = form.category === '__CUSTOM__'
      ? customCategory.trim()
      : form.category
    if (!finalCategory) { alert('Kategori tidak boleh kosong'); return }
    setLoading(true)
    const send = allowDuplicate => fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, category: finalCategory, allowDuplicate, prospectId: prospect?.id }),
    })
    let res = await send(false)
    if (res.status === 409) {
      const { duplicate } = await res.json().catch(() => ({}))
      const ok = window.confirm(`Project dengan nama yang sama/mirip sudah ada: "${duplicate ? projectLabel(duplicate) : form.name}" (status ${duplicate?.status || '-'}).\n\nBiasanya cukup buka project yang sudah ada. Tetap buat project baru?`)
      if (!ok) { setLoading(false); if (duplicate?.id) router.push(`/projects/${duplicate.id}`); return }
      res = await send(true)
    }
    if (res.ok) {
      const project = await res.json()
      // Pass ?new=1 so project detail page shows the "Next Steps" banner
      router.push(`/projects/${project.id}?new=1`)
    } else {
      const { error } = await res.json().catch(() => ({}))
      alert(error || 'Gagal membuat project')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/projects" className="text-gray-400 hover:text-gray-600">←</Link>
          <h1 className="text-xl font-bold text-gray-900">Project Baru</h1>
        </div>

        <form onSubmit={handleSubmit} className="card p-6 space-y-4">
          {prospect && (
            <div className="rounded-lg border border-gray-300 border-dashed bg-gray-50 px-3 py-2 text-xs text-gray-700">
              Dibuat dari <b>Potensi Event</b> di Kalender. Data sudah diisi otomatis, cek lagi sebelum menyimpan.
              Setelah project tersimpan, potensinya hilang dari kalender dan diganti project ini.
              {prospect.company === 'AKB' && <> Potensi ini <b>atas nama AKB</b>, buat quotation-nya atas nama AKB.</>}
            </div>
          )}
          <div>
            <label className="label">Nama Project *</label>
            <input aria-label="Nama Project" className="input" value={form.name} onChange={e => set('name', e.target.value)} required placeholder="Nama event / project" />
          </div>

          {/* Estimasi Nilai & Status Quotation */}
          <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 space-y-3">
            <p className="text-sm font-semibold text-brand-800">Informasi Quotation</p>

            <div>
              <label className="label">Status Quotation *</label>
              <select aria-label="Status Quotation" className="select" value={form.quotationStatus} onChange={e => set('quotationStatus', e.target.value)}>
                <option value="READY">Quotation sudah ada / siap dilampirkan</option>
                <option value="PENDING">Quotation sedang disiapkan (menyusul)</option>
                <option value="NOT_NEEDED">Tidak perlu quotation (project internal / retainer)</option>
              </select>
            </div>

            {form.quotationStatus === 'READY' && (INPUT_VIA_HRD ? (
              <p className="text-xs text-gray-500">Nomor quotation dibuat di aplikasi HRD, lalu muncul di sini otomatis.</p>
            ) : (
              <div>
                <label className="label">Nomor Quotation</label>
                <input aria-label="Nomor Quotation" className="input" value={form.quotationNumber} onChange={e => set('quotationNumber', e.target.value)}
                  placeholder="WTM/EVENT/QUOT/2026/001" />
                <p className="text-xs text-gray-400 mt-1">Quotation yang sudah ada akan terhubung otomatis jika nomornya sesuai.</p>
              </div>
            ))}

            {form.quotationStatus === 'PENDING' && (
              <div>
                <label className="label">Target Tanggal Kirim Quotation ke Klien *</label>
                <input aria-label="Target Tanggal Kirim Quotation ke Klien" type="date" className="input" value={form.quotationDeadline}
                  onChange={e => set('quotationDeadline', e.target.value)} required />
                <p className="text-xs text-amber-600 mt-1">Akan muncul sebagai reminder jika quotation belum dibuat melewati tanggal ini.</p>
              </div>
            )}

            <div>
              <label className="label">
                Estimasi Nilai Project (Rp)
                {form.quotationStatus !== 'READY' && <span className="text-red-500 ml-1">*</span>}
              </label>
              <input type="number" className="input" value={form.estimatedValue}
                onChange={e => set('estimatedValue', e.target.value)}
                placeholder="Contoh: 150000000"
                required={form.quotationStatus !== 'READY'} />
              <p className="text-xs text-gray-400 mt-1">
                {form.quotationStatus === 'READY'
                  ? 'Opsional, akan otomatis terisi dari nilai quotation saat diimport ke budget.'
                  : 'Wajib diisi agar dashboard Overview Keuangan bisa menampilkan estimasi omset sejak awal.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Client *</label>
              <select aria-label="Client" className="select" value={form.clientId} onChange={e => set('clientId', e.target.value)} required>
                <option value="">Pilih client</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <p className="text-xs text-gray-500 mt-1">
                Belum ada di daftar?{' '}
                <Link href="/clients" target="_blank" className="font-semibold text-brand-700 underline">Tambah klien</Link>
              </p>
            </div>
            <div>
              <label className="label">PIC</label>
              <select aria-label="PIC" className="select" value={form.picId} onChange={e => set('picId', e.target.value)}>
                <option value="">Pilih PIC</option>
                {picOptions(team, form.division).map(u => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Divisi</label>
            <select aria-label="Divisi" className="select" value={form.division} onChange={e => {
              const division = e.target.value
              const validCategories = division === 'EVENT' ? EO_CATEGORIES : division === 'PH' ? PH_CATEGORIES : EO_CATEGORIES
              const keepCat = validCategories.includes(form.category)
              setCustomCategory('')
              const keepPic = canBePic(team.find(u => u.id === form.picId), division)
              setForm(f => ({ ...f, division, category: keepCat ? f.category : validCategories[0], picId: keepPic ? f.picId : '' }))
            }}>
              <option value="EVENT">Event (EO)</option>
              <option value="PH">Production House</option>
              <option value="CREATIVE">Creative</option>
              <option value="FINANCE_HRGA">Finance / HR / GA</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Kategori *</label>
              <select aria-label="Kategori" className="select" value={form.category} onChange={e => { set('category', e.target.value); setCustomCategory('') }} required>
                {(form.division === 'PH' ? PH_CATEGORIES : EO_CATEGORIES).map(k => (
                  <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>
                ))}
                <option value="__CUSTOM__">+ Kategori lain (custom)…</option>
              </select>
              {form.category === '__CUSTOM__' && (
                <input
                  className="input mt-2 text-sm"
                  placeholder="Tulis nama kategori baru…"
                  value={customCategory}
                  onChange={e => setCustomCategory(e.target.value)}
                  required
                />
              )}
            </div>
            <div>
              <label className="label">Budget Tier</label>
              <select aria-label="Budget Tier" className="select" value={form.budgetTier} onChange={e => set('budgetTier', e.target.value)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Kompleksitas Event</label>
              <select aria-label="Kompleksitas Event" className="select" value={form.eventComplexity} onChange={e => set('eventComplexity', e.target.value)}>
                <option value="SIMPLE">Simple</option>
                <option value="MEDIUM">Medium</option>
                <option value="COMPLEX">Complex</option>
                <option value="HIGH">High</option>
              </select>
            </div>
            <div>
              <label className="label">Rekomendasi</label>
              <select aria-label="Rekomendasi" className="select" value={form.recommendation} onChange={e => set('recommendation', e.target.value)}>
                <option value="MAINTAIN">Maintain</option>
                <option value="PRIORITIZE">Prioritize</option>
                <option value="EVALUATE">⚠ Evaluate</option>
              </select>
            </div>
          </div>

          {/* Tanggal Brief di baris sendiri; Tanggal Mulai dan Selesai selalu berdampingan. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Tanggal Brief</label>
              <input aria-label="Tanggal Brief" type="date" className="input" value={form.briefDate} onChange={e => set('briefDate', e.target.value)} />
            </div>
          </div>

          <div className="border border-gray-100 rounded-lg p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={multiDay} onChange={e => { setMultiDay(e.target.checked); if (e.target.checked) set('endDate', form.startDate); else { set('endDate', ''); set('loadInDays', '') } }} />
              Project / shooting berlangsung lebih dari 1 hari (termasuk loading & GR)
            </label>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className={multiDay ? 'min-w-0' : 'col-span-2 sm:col-span-1'}>
                <label className="label">{multiDay ? 'Tanggal Mulai' : 'Tanggal Event'}</label>
                <input aria-label={multiDay ? 'Tanggal Mulai' : 'Tanggal Event'} type="date" className="input" value={form.startDate} onChange={e => { const startDate = e.target.value; setForm(f => ({ ...f, startDate, endDate: multiDay ? followEndDate(f.startDate, startDate, f.endDate) : '' })) }} />
              </div>
              {multiDay && (
                <div className="min-w-0">
                  <label className="label">Tanggal Selesai</label>
                  <input aria-label="Tanggal Selesai" type="date" className="input" min={form.startDate || undefined} value={form.endDate} onChange={e => set('endDate', e.target.value)} />
                </div>
              )}
            </div>
            {multiDay && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">Jumlah Hari Loading / GR</label>
                  <input aria-label="Jumlah Hari Loading / GR" type="number" min="0" className="input" value={form.loadInDays} onChange={e => set('loadInDays', e.target.value)} placeholder="0" />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Status</label>
              <select aria-label="Status" className="select" value={form.status} onChange={e => set('status', e.target.value)}>
                <option value="HOLD">Hold</option>
                <option value="PITCHING">Pitching</option>
              </select>
            </div>
            <div>
              <label className="label">Pitch Status</label>
              <select aria-label="Pitch Status" className="select" value={form.pitchStatus} onChange={e => set('pitchStatus', e.target.value)}>
                <option value="PITCH">Pitch</option>
                <option value="PITCH_PLUS">Pitch+</option>
                <option value="AUTO_WIN">Auto Win</option>
              </select>
            </div>
          </div>

          <div>
            <label className="label">Catatan</label>
            <textarea aria-label="Catatan" className="input" rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Catatan tambahan..." />
          </div>

          <div className="flex gap-3 pt-2">
            <button type="submit" className="btn-primary flex-1" disabled={loading}>
              {loading ? 'Menyimpan...' : 'Buat Project'}
            </button>
            <Link href="/projects" className="btn-secondary">Batal</Link>
          </div>
        </form>
      </main>
    </div>
  )
}
