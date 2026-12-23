'use client'
import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { CATEGORY_LABEL, DIVISION_LABEL } from '@/lib/constants'
import DialogKeyboard from '@/components/DialogKeyboard'
import { projectLabel } from '@/lib/projectLabel'
import { canViewClients, canViewRevenue } from '@/lib/rbac'

const fmtRp = n => {
  if (!n) return '–'
  if (n >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`
  return `Rp ${(n / 1_000_000).toFixed(0)} jt`
}
const fmtDate = d => d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'

const STATUS_COLOR = {
  HOLD: 'bg-gray-100 text-gray-500',
  PITCHING: 'bg-blue-100 text-blue-700',
  WAITING_PITCH_RESULT: 'bg-yellow-100 text-yellow-700',
  PREPARATION: 'bg-orange-100 text-orange-700',
  EVENT_DAY: 'bg-purple-100 text-purple-700',
  REPORTING: 'bg-indigo-100 text-indigo-700',
  INVOICING: 'bg-teal-100 text-teal-700',
  DONE: 'bg-green-100 text-green-700',
  FAILED: 'bg-red-100 text-red-700',
  CANCELED: 'bg-slate-100 text-slate-500',
}
const STATUS_LABEL = { HOLD: 'Hold', PITCHING: 'Pitching', WAITING_PITCH_RESULT: 'Waiting', PREPARATION: 'Preparation', EVENT_DAY: 'Event Day', REPORTING: 'Reporting', INVOICING: 'Invoicing', DONE: 'Done', FAILED: 'Failed', CANCELED: 'Canceled' }

const FILTERS = [
  { key: 'all', label: 'Semua', test: () => true },
  { key: 'deal', label: 'Punya deal', test: c => c.wonProjects > 0 },
  { key: 'repeat', label: 'Repeat', test: c => c.repeatOrder },
  { key: 'empty', label: 'Belum ada project', test: c => !c.projectCount },
]
const COLUMNS = [
  { key: 'name', label: 'Klien' },
  { key: 'projectCount', label: 'Project' },
  { key: 'wonProjects', label: 'Deal' },
  { key: 'lastDate', label: 'Terakhir' },
  { key: 'totalRevenue', label: 'Revenue' },
]
// Kolom daftar klien; di HP hanya nama, revenue (bila boleh dilihat), dan panah.
const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_auto_1rem] md:grid-cols-[minmax(0,1fr)_5rem_5rem_8rem_8rem_1rem] items-center gap-3 px-4'
const ROW_GRID_NO_REVENUE = 'grid grid-cols-[minmax(0,1fr)_1rem] md:grid-cols-[minmax(0,1fr)_5rem_5rem_8rem_1rem] items-center gap-3 px-4'

const SHARE_COLORS = ['bg-brand-900', 'bg-brand-500', 'bg-brand-300', 'bg-brand-100']

const REVENUE_SORT = { key: 'totalRevenue', dir: 'desc' }
const LATEST_SORT = { key: 'lastDate', dir: 'desc' }

const EMPTY = { name: '', industry: '', contact: '', phone: '', email: '', website: '', address: '', npwp: '', notes: '' }
const EMPTY_CONTACT = { name: '', jobTitle: '', email: '', phone: '', address: '', religion: '', notes: '' }

export default function ClientsPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const allowed = canViewClients(session?.user)
  const showRevenue = canViewRevenue(session?.user)
  const rowGrid = showRevenue ? ROW_GRID : ROW_GRID_NO_REVENUE
  const [clients, setClients] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [pickedSort, setSort] = useState(null)
  const sort = pickedSort || (showRevenue ? REVENUE_SORT : LATEST_SORT)
  const [showForm, setShowForm] = useState(false)
  const [editClient, setEditClient] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [expanded, setExpanded] = useState({})
  const [contactForm, setContactForm] = useState(null)
  const [activeTab, setActiveTab] = useState({}) // clientId → 'info'|'projects'|'contacts'

  async function load() {
    setLoading(true)
    const res = await fetch('/api/clients')
    if (res.ok) setClients(await res.json())
    setLoading(false)
  }

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status !== 'authenticated') return
    if (allowed) load()
    else router.push('/dashboard')
  }, [status, allowed, router])

  const rows = useMemo(() => clients.map(c => ({
    ...c,
    projectCount: c._count?.projects ?? c.projects?.length ?? 0,
    // startDate berformat ISO, jadi urutan teks sama dengan urutan tanggal
    lastDate: c.projects?.reduce((max, p) => (p.startDate && p.startDate > max ? p.startDate : max), '') || '',
  })), [clients])

  const filtered = useMemo(() => {
    const lq = q.toLowerCase()
    const { test } = FILTERS.find(f => f.key === filter)
    const { key, dir } = sort
    const sign = dir === 'asc' ? 1 : -1
    return rows
      .filter(c => test(c) && (!q ||
        c.name.toLowerCase().includes(lq) ||
        (c.industry ?? '').toLowerCase().includes(lq) ||
        (c.contact ?? '').toLowerCase().includes(lq) ||
        (c.phone ?? '').toLowerCase().includes(lq)
      ))
      .sort((a, b) => {
        const byName = a.name.localeCompare(b.name, 'id')
        if (key === 'name') return sign * byName
        // Nilai kosong selalu di bawah, apa pun arah urutannya
        if (!a[key] || !b[key]) return (!a[key]) - (!b[key]) || byName
        return sign * (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) || byName
      })
  }, [rows, q, filter, sort])

  const toggleSort = key => setSort(sort.key === key
    ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: key === 'name' ? 'asc' : 'desc' })

  function openAdd() { setEditClient(null); setForm(EMPTY); setShowForm(true) }
  function openEdit(c) {
    setEditClient(c)
    setForm({ name: c.name, industry: c.industry || '', contact: c.contact || '', phone: c.phone || '', email: c.email || '', website: c.website || '', address: c.address || '', npwp: c.npwp || '', notes: c.notes || '' })
    setShowForm(true)
  }

  async function handleSave() {
    if (!form.name.trim()) { alert('Nama klien wajib diisi'); return }
    setSaving(true)
    try {
      const url = editClient ? `/api/clients/${editClient.id}` : '/api/clients'
      const method = editClient ? 'PATCH' : 'POST'
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      if (!res.ok) { const e = await res.json(); alert(e.error || 'Gagal'); return }
      setShowForm(false); load()
    } finally { setSaving(false) }
  }

  async function handleDelete(c) {
    if (!confirm(`Hapus klien "${c.name}"? Pastikan tidak ada project terkait.`)) return
    const res = await fetch(`/api/clients/${c.id}`, { method: 'DELETE' })
    if (!res.ok) { const e = await res.json(); alert(e.error || 'Gagal'); return }
    load()
  }

  async function saveContact() {
    if (!contactForm.name.trim()) { alert('Nama PIC tidak boleh kosong'); return }
    setSaving(true)
    try {
      const { clientId, contactId, ...fields } = contactForm
      const url = contactId ? `/api/client-contacts/${contactId}` : `/api/clients/${clientId}/contacts`
      const res = await fetch(url, { method: contactId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) })
      if (!res.ok) { alert('Gagal menyimpan kontak'); return }
      setContactForm(null); load()
    } finally { setSaving(false) }
  }

  async function deleteContact(contactId) {
    if (!confirm('Hapus kontak ini?')) return
    await fetch(`/api/client-contacts/${contactId}`, { method: 'DELETE' })
    load()
  }

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  // Summary stats
  const totalRevenue = clients.reduce((s, c) => s + (c.totalRevenue || 0), 0)
  const repeatClients = clients.filter(c => c.repeatOrder).length
  const dealClients = clients.filter(c => c.wonProjects > 0).length
  const shares = showRevenue ? revenueShares(clients, totalRevenue) : []

  if (!allowed) return null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="max-w-screen-xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h1 className="text-2xl font-bold text-gray-900">Client Database</h1>
          <button onClick={openAdd} aria-label="Tambah Klien" className="btn-primary whitespace-nowrap">+ <span className="hidden sm:inline">Tambah </span>Klien</button>
        </div>

        {!loading && (
          <section aria-label="Ringkasan klien" className="card p-4 mb-4 max-w-xl">
            {showRevenue && (
              <div className="mb-3 pb-3 border-b border-gray-100">
                <p className="text-xs text-gray-500">Total revenue</p>
                <p className="text-4xl font-extrabold tracking-tight text-gray-900 tabular-nums">{fmtRp(totalRevenue)}</p>
                {shares.length > 0 && (
                  <>
                    <div aria-hidden="true" className="flex gap-0.5 h-3 mt-2 mb-3 rounded-full overflow-hidden">
                      {shares.map(s => <span key={s.key} className={s.color} style={{ flexGrow: s.value, flexBasis: 0 }} />)}
                    </div>
                    <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-gray-900">
                      {shares.map(s => (
                        <li key={s.key} className="flex items-center gap-1.5 min-w-0">
                          <span aria-hidden="true" className={`w-2 h-2 shrink-0 rounded-sm ${s.color}`} />
                          <span className="truncate" title={s.name}>{s.name}</span>
                          <span className="ml-auto font-bold tabular-nums">{s.percent ? `${s.percent}%` : '<1%'}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
              {[[clients.length, 'klien'], [dealClients, 'sudah deal'], [repeatClients, 'repeat order']].map(([n, label]) => (
                <span key={label}><b className="text-sm text-gray-900 tabular-nums">{n}</b> {label}</span>
              ))}
            </p>
          </section>
        )}

        <div className="flex flex-wrap items-center gap-3 mb-3">
          <input aria-label="Cari klien" className="input w-full sm:w-80" placeholder="Cari nama klien, industri, PIC…" value={q} onChange={e => setQ(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map(f => (
              <button key={f.key} onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}
                className={`text-xs font-semibold px-3 py-2 rounded-full border transition-colors ${filter === f.key ? 'bg-brand border-brand text-white' : 'bg-white border-gray-200 text-gray-500 hover:border-brand-300'}`}>
                {f.label}
              </button>
            ))}
          </div>
          <select aria-label="Urutkan klien" className="select md:hidden" value={`${sort.key}:${sort.dir}`}
            onChange={e => { const [key, dir] = e.target.value.split(':'); setSort({ key, dir }) }}>
            {showRevenue && <option value="totalRevenue:desc">Revenue terbesar</option>}
            <option value="name:asc">Nama A–Z</option>
            <option value="lastDate:desc">Project terbaru</option>
            <option value="wonProjects:desc">Deal terbanyak</option>
            <option value="projectCount:desc">Project terbanyak</option>
          </select>
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-400">Memuat data klien…</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-gray-400">Tidak ada klien ditemukan.</div>
        ) : (
          <div className="card overflow-hidden">
            <div className={`${rowGrid} hidden md:grid py-2.5 bg-gray-50 border-b border-gray-100 text-xs font-semibold text-gray-500`}>
              {COLUMNS.filter(col => showRevenue || col.key !== 'totalRevenue').map(col => (
                <button key={col.key} onClick={() => toggleSort(col.key)}
                  aria-label={`Urutkan menurut ${col.label}`}
                  className={`hover:text-gray-900 ${col.key === 'name' ? 'text-left' : 'text-right'} ${sort.key === col.key ? 'text-gray-900' : ''}`}>
                  {col.label}{sort.key === col.key && (sort.dir === 'asc' ? ' ↑' : ' ↓')}
                </button>
              ))}
            </div>
            {filtered.map(c => {
              const isOpen = !!expanded[c.id]
              const tab = activeTab[c.id] || 'info'
              const wonProjects = c.projects?.filter(p => ['PREPARATION','EVENT_DAY','POST_PRODUCTION','REPORTING','INVOICING','DONE'].includes(p.status)) || []

              return (
                <div key={c.id} className="border-b border-gray-100 last:border-b-0">
                  <button
                    onClick={() => setExpanded(p => ({ ...p, [c.id]: !p[c.id] }))}
                    aria-expanded={isOpen}
                    className={`${rowGrid} w-full min-h-[44px] py-2 text-left text-sm transition-colors ${isOpen ? 'bg-brand-50' : 'hover:bg-gray-50'}`}
                  >
                    <span className="min-w-0 break-words">
                      <span className="font-semibold text-gray-900">{c.name}</span>
                      {c.repeatOrder && <span className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded-md bg-brand-100 text-brand-700">Repeat</span>}
                      <span className="block md:inline md:ml-2.5 text-xs text-gray-400">
                        {c.industry}
                        <span className="md:hidden">{c.industry ? ' · ' : ''}{c.projectCount} project · {c.wonProjects} deal</span>
                      </span>
                    </span>
                    <span className="hidden md:block text-right tabular-nums">{c.projectCount || <Dash />}</span>
                    <span className="hidden md:block text-right tabular-nums">{c.wonProjects || <Dash />}</span>
                    <span className="hidden md:block text-right whitespace-nowrap">{c.lastDate ? fmtDate(c.lastDate) : <Dash />}</span>
                    {showRevenue && <span className="text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">{c.totalRevenue > 0 ? fmtRp(c.totalRevenue) : <Dash />}</span>}
                    <svg aria-hidden="true" className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 6l6 6-6 6"/></svg>
                  </button>

                  {isOpen && (
                    <div className="border-t border-gray-100">
                      <div className="flex border-b border-gray-100 px-1">
                        {['info', 'projects', 'contacts'].map(t => (
                          <button key={t} onClick={() => setActiveTab(p => ({ ...p, [c.id]: t }))}
                            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-all ${tab === t ? 'border-brand-500 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                            {t === 'info' ? 'Info' : t === 'projects' ? `Projects (${c.projects?.length ?? 0})` : `Kontak (${c.contacts?.length ?? 0})`}
                          </button>
                        ))}
                      </div>

                      {/* Tab: Info */}
                      {tab === 'info' && (
                        <div className="px-4 py-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                          {[
                            { label: 'Industri', value: c.industry },
                            { label: 'PIC Utama', value: c.contact },
                            { label: 'Telepon', value: c.phone },
                            { label: 'Email', value: c.email },
                            { label: 'Website', value: c.website },
                            { label: 'NPWP', value: c.npwp },
                          ].map(f => f.value ? (
                            <div key={f.label}>
                              <p className="text-xs text-gray-400">{f.label}</p>
                              <p className="text-gray-900 font-medium mt-0.5 break-words">{f.value}</p>
                            </div>
                          ) : null)}
                          {c.address && (
                            <div className="col-span-2 sm:col-span-3">
                              <p className="text-xs text-gray-400">Alamat</p>
                              <p className="text-gray-900 mt-0.5">{c.address}</p>
                            </div>
                          )}
                          {c.notes && (
                            <div className="col-span-2 sm:col-span-3 border-t border-gray-100 pt-3">
                              <p className="text-xs text-gray-400">Catatan</p>
                              <p className="text-gray-700 mt-0.5">{c.notes}</p>
                            </div>
                          )}
                          <div className="col-span-2 sm:col-span-3 border-t border-gray-100 pt-3 flex gap-2">
                            <button onClick={() => openEdit(c)} className="btn-secondary text-xs py-1.5 px-3">Edit Info</button>
                            <button onClick={() => handleDelete(c)} className="text-xs px-3 py-1.5 rounded-xl border border-red-200 text-red-500 hover:bg-red-50 transition-colors">Hapus</button>
                          </div>
                        </div>
                      )}

                      {/* Tab: Projects */}
                      {tab === 'projects' && (
                        <div className="px-4 py-3">
                          {c.projects?.length === 0 ? (
                            <p className="text-sm text-gray-400 italic py-3">Belum ada project.</p>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-gray-100 text-gray-400">
                                    <th className="py-2 text-left font-semibold">Project</th>
                                    <th className="py-2 text-left font-semibold">Status</th>
                                    <th className="py-2 text-left font-semibold">Tanggal</th>
                                    {showRevenue && <th className="py-2 text-right font-semibold">Nilai</th>}
                                  </tr>
                                </thead>
                                <tbody>
                                  {c.projects.map(p => (
                                    <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50">
                                      <td className="py-2 pr-3">
                                        <Link href={`/projects/${p.id}`} className="font-semibold text-brand-700 hover:underline">{projectLabel(p, c.name)}</Link>
                                      </td>
                                      <td className="py-2 pr-3">
                                        <span className={`px-1.5 py-0.5 rounded-full font-semibold ${STATUS_COLOR[p.status] || 'bg-gray-100 text-gray-500'}`}>
                                          {STATUS_LABEL[p.status] || p.status}
                                        </span>
                                      </td>
                                      <td className="py-2 pr-3 text-gray-500 whitespace-nowrap">
                                        {p.startDate ? fmtDate(p.startDate) : '–'}
                                      </td>
                                      {showRevenue && (
                                        <td className="py-2 text-right font-semibold text-gray-900 tabular-nums whitespace-nowrap">
                                          {fmtRp(p.projectValue)}
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                                {showRevenue && wonProjects.length > 0 && (
                                  <tfoot>
                                    <tr className="border-t-2 border-gray-200">
                                      <td colSpan={3} className="py-2 text-gray-500 font-semibold">Total Revenue (Won)</td>
                                      <td className="py-2 text-right font-bold text-brand-700 tabular-nums">
                                        {fmtRp(wonProjects.reduce((s, p) => s + (p.projectValue || 0), 0))}
                                      </td>
                                    </tr>
                                  </tfoot>
                                )}
                              </table>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Tab: Kontak */}
                      {tab === 'contacts' && (
                        <div className="px-4 py-3 space-y-2">
                          {c.contacts?.map(contact => (
                            contactForm?.contactId === contact.id ? (
                              <ContactFormBlock key={contact.id} form={contactForm} setForm={setContactForm} onSave={saveContact} onCancel={() => setContactForm(null)} saving={saving} />
                            ) : (
                              <div key={contact.id} className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white border border-gray-100">
                                <div className="min-w-0">
                                  <p className="font-semibold text-gray-900 text-sm">{contact.name}</p>
                                  {contact.jobTitle && <p className="text-xs text-gray-500">{contact.jobTitle}</p>}
                                  <div className="mt-1 text-xs text-gray-400 space-y-0.5">
                                    {contact.phone && <p>{contact.phone}</p>}
                                    {contact.email && <p>{contact.email}</p>}
                                    {contact.address && <p>{contact.address}</p>}
                                  </div>
                                </div>
                                <div className="flex gap-1 shrink-0">
                                  <button onClick={() => setContactForm({ clientId: c.id, contactId: contact.id, name: contact.name, jobTitle: contact.jobTitle || '', email: contact.email || '', phone: contact.phone || '', address: contact.address || '', religion: contact.religion || '', notes: contact.notes || '' })}
                                    className="text-xs px-2 py-1 rounded-lg border border-brand-200 text-brand-600 hover:bg-brand-50">Edit</button>
                                  <button aria-label="Hapus" onClick={() => deleteContact(contact.id)}
                                    className="text-xs px-2 py-1 rounded-lg border border-red-100 text-red-600 hover:bg-red-50">✕</button>
                                </div>
                              </div>
                            )
                          ))}
                          {!contactForm && (
                            <button onClick={() => setContactForm({ clientId: c.id, contactId: null, ...EMPTY_CONTACT })}
                              className="w-full text-xs py-2 rounded-xl border border-dashed border-brand-300 text-brand-500 hover:bg-brand-50 transition-colors">
                              + Tambah PIC / Kontak
                            </button>
                          )}
                          {contactForm?.clientId === c.id && !contactForm.contactId && (
                            <ContactFormBlock form={contactForm} setForm={setContactForm} onSave={saveContact} onCancel={() => setContactForm(null)} saving={saving} />
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogKeyboard onClose={() => setShowForm(false)} />
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-gray-100">
              <p className="font-bold text-gray-900">{editClient ? 'Edit Klien' : 'Tambah Klien Baru'}</p>
              <button aria-label="Tutup" onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="px-5 py-4 grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="label">Nama Klien *</label>
                <input aria-label="Nama Klien" className="input" value={form.name} onChange={e => set('name', e.target.value)} />
              </div>
              <div>
                <label className="label">Industri</label>
                <input aria-label="Industri" className="input" value={form.industry} onChange={e => set('industry', e.target.value)} placeholder="mis: FMCG, Perbankan" />
              </div>
              <div>
                <label className="label">PIC Utama</label>
                <input aria-label="PIC Utama" className="input" value={form.contact} onChange={e => set('contact', e.target.value)} />
              </div>
              <div>
                <label className="label">Telepon</label>
                <input aria-label="Telepon" className="input" type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} />
              </div>
              <div>
                <label className="label">Email</label>
                <input aria-label="Email" className="input" type="email" value={form.email} onChange={e => set('email', e.target.value)} />
              </div>
              <div>
                <label className="label">Website</label>
                <input aria-label="Website" className="input" value={form.website} onChange={e => set('website', e.target.value)} placeholder="https://" />
              </div>
              <div>
                <label className="label">NPWP</label>
                <input aria-label="NPWP" className="input" value={form.npwp} onChange={e => set('npwp', e.target.value)} />
              </div>
              <div className="col-span-2">
                <label className="label">Alamat</label>
                <input aria-label="Alamat" className="input" value={form.address} onChange={e => set('address', e.target.value)} />
              </div>
              <div className="col-span-2">
                <label className="label">Catatan</label>
                <textarea aria-label="Catatan" className="input resize-none" rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} />
              </div>
            </div>
            <div className="px-5 pb-5 flex gap-2 border-t border-gray-100 pt-3">
              <button onClick={() => setShowForm(false)} className="btn-secondary flex-1">Batal</button>
              <button onClick={handleSave} disabled={saving} className="btn-primary flex-1">{saving ? 'Menyimpan…' : (editClient ? 'Simpan' : 'Tambah Klien')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Porsi revenue: 3 klien terbesar, sisanya digabung. Persen dibulatkan dengan
// sisa terbesar supaya jumlahnya tetap 100.
function revenueShares(clients, total) {
  const earning = clients.filter(c => c.totalRevenue > 0).sort((a, b) => b.totalRevenue - a.totalRevenue)
  const parts = earning.slice(0, 3).map((c, i) => ({ key: c.id, name: c.name, value: c.totalRevenue, color: SHARE_COLORS[i] }))
  const rest = earning.slice(3)
  if (rest.length) {
    parts.push({ key: 'rest', name: `${rest.length} klien lain`, value: rest.reduce((s, c) => s + c.totalRevenue, 0), color: SHARE_COLORS[3] })
  }
  const exact = parts.map(p => (p.value / total) * 100)
  const percent = exact.map(Math.floor)
  const leftover = parts.length ? 100 - percent.reduce((s, n) => s + n, 0) : 0
  exact.map((n, i) => [n - percent[i], i]).sort((a, b) => b[0] - a[0]).slice(0, leftover).forEach(([, i]) => percent[i]++)
  return parts.map((p, i) => ({ ...p, percent: percent[i] }))
}

function Dash() {
  return <span className="font-normal text-gray-300">–</span>
}

function ContactFormBlock({ form, setForm, onSave, onCancel, saving }) {
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))
  return (
    <div className="rounded-xl border-2 border-brand-200 bg-brand-50/50 p-3 space-y-2">
      <p className="text-xs font-bold text-brand-700">{form.contactId ? 'Edit Kontak' : 'Tambah Kontak Baru'}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <label className="label">Nama *</label>
          <input aria-label="Nama" className="input text-sm" value={form.name} onChange={e => set('name', e.target.value)} />
        </div>
        <div>
          <label className="label">Jabatan</label>
          <input aria-label="Jabatan" className="input text-sm" value={form.jobTitle} onChange={e => set('jobTitle', e.target.value)} />
        </div>
        <div>
          <label className="label">Agama</label>
          <select aria-label="Agama" className="select text-sm" value={form.religion} onChange={e => set('religion', e.target.value)}>
            <option value="">–</option>
            {['Islam','Kristen','Katolik','Hindu','Buddha','Konghucu'].map(r => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Telepon</label>
          <input aria-label="Telepon" className="input text-sm" type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} />
        </div>
        <div>
          <label className="label">Email</label>
          <input aria-label="Email" className="input text-sm" type="email" value={form.email} onChange={e => set('email', e.target.value)} />
        </div>
        <div className="col-span-2">
          <label className="label">Alamat</label>
          <input aria-label="Alamat" className="input text-sm" value={form.address} onChange={e => set('address', e.target.value)} />
        </div>
        <div className="col-span-2">
          <label className="label">Catatan</label>
          <input aria-label="Catatan" className="input text-sm" value={form.notes} onChange={e => set('notes', e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={onCancel} className="btn-secondary flex-1 text-xs py-1.5">Batal</button>
        <button onClick={onSave} disabled={saving} className="btn-primary flex-1 text-xs py-1.5">{saving ? 'Menyimpan…' : 'Simpan'}</button>
      </div>
    </div>
  )
}
