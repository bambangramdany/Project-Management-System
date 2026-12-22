'use client'
import { Suspense, useEffect, useState, useCallback, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import clsx from 'clsx'
import { PitchResultBadge } from '@/components/StatusBadge'
import { STATUS_PIPELINE, EO_STATUS_PIPELINE, PH_STATUS_PIPELINE, STATUS_DISPLAY_GROUPS, STATUS_LABEL, STATUS_GROUP_COLOR, CATEGORY_LABEL, DIVISION_LABEL, EO_CATEGORIES, PH_CATEGORIES } from '@/lib/constants'
import { canViewAllProjects, canQuickEditProjects, canDeleteProject } from '@/lib/rbac'
import { isLimitedProjectViewer } from '@/lib/projectAccess'
import { HEALTH_LABEL, HEALTH_DOT } from '@/lib/health'
import Link from 'next/link'
import LoadError from '@/components/LoadError'
import DialogKeyboard from '@/components/DialogKeyboard'
import { projectLabel } from '@/lib/projectLabel'
import { picOptions, canBePic } from '@/lib/projectPic'
import { followEndDate } from '@/lib/followEndDate'
import TeamChipsGrouped from '@/components/TeamChipsGrouped'
import { AdjustmentsHorizontalIcon, XMarkIcon, PencilSquareIcon, TrashIcon, ArrowRightIcon, ArrowUpTrayIcon, PlusIcon } from '@heroicons/react/24/outline'

export default function ProjectsPage() {
  return (
    <Suspense fallback={null}>
      <ProjectsContent />
    </Suspense>
  )
}

// Tahun project menurut waktu Jakarta: tanggal mulai acara, atau tanggal dibuat bila kosong.
// Sama dengan aturan Statistik Tim di Beranda (api/dashboard/team-stats).
function projectYear(p) {
  const d = p.startDate || p.createdAt
  if (!d) return null
  const t = new Date(d).getTime()
  return Number.isNaN(t) ? null : new Date(t + 7 * 60 * 60 * 1000).getUTCFullYear()
}

function ProjectsContent() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [filterStatus, setFilterStatus] = useState(searchParams.get('status') || '')
  const [filterCategory, setFilterCategory] = useState('')
  const [filterMonth, setFilterMonth] = useState('')
  // Filter tahun hanya datang dari Beranda (?year=2026), supaya daftar cocok dengan angka di Statistik Tim.
  const [filterYear, setFilterYear] = useState(() => {
    const y = Number(searchParams.get('year'))
    return Number.isInteger(y) && y > 2000 ? y : null
  })
  const [search, setSearch] = useState('')
  const [importing, setImporting] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const fileInputRef = useRef(null)
  const [showEO, setShowEO] = useState(true)
  const [showPH, setShowPH] = useState(true)
  const [divisionInitialized, setDivisionInitialized] = useState(false)
  const [involvedOnly, setInvolvedOnly] = useState(false)
  const [editId, setEditId] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [savingEdit, setSavingEdit] = useState(false)
  const [allUsers, setAllUsers] = useState([])
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  // Di HP, sentuhan pertama di kartu hanya memilih kartu; halaman project dibuka lewat tombol "Buka project".
  const [selectedId, setSelectedId] = useState(null)
  // Isi form Edit cepat saat dibuka, untuk tahu apakah ada perubahan yang belum disimpan.
  const editInitial = useRef('')
  // Panel filter di HP; di laptop filter tetap tampil di halaman.
  const [filterOpen, setFilterOpen] = useState(false)
  // Grup status yang sedang terbuka. Diisi sekali setelah daftar pertama kali termuat.
  const [openGroups, setOpenGroups] = useState(() => new Set())
  const groupsInitialized = useRef(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  // Default the division toggle to the logged-in user's own division,
  // kecuali halaman dibuka dari Beranda dengan ?division=EVENT|PH|ALL.
  useEffect(() => {
    if (status === 'authenticated' && !divisionInitialized) {
      const divisionParam = searchParams.get('division')
      if (divisionParam === 'EVENT' || divisionParam === 'PH' || divisionParam === 'ALL') {
        setShowEO(divisionParam !== 'PH')
        setShowPH(divisionParam !== 'EVENT')
      } else if (session.user.divisi === 'PH') {
        setShowEO(false)
        setShowPH(true)
      } else {
        setShowEO(true)
        setShowPH(false)
      }
      setDivisionInitialized(true)
    }
  }, [status, session, divisionInitialized, searchParams])

  const defaultShowEO = session?.user?.divisi !== 'PH'
  const defaultShowPH = session?.user?.divisi === 'PH'

  function resetFilters() {
    setSearch('')
    setFilterStatus('')
    setFilterCategory('')
    setFilterMonth('')
    setFilterYear(null)
    setInvolvedOnly(false)
    setShowEO(defaultShowEO)
    setShowPH(defaultShowPH)
  }

  // Halaman di belakang panel filter tidak ikut ter-scroll selama panel terbuka.
  useEffect(() => {
    if (!filterOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [filterOpen])

  const fetchProjects = useCallback(() => {
    const params = new URLSearchParams()
    if (filterStatus) params.set('status', filterStatus)
    if (filterCategory) params.set('category', filterCategory)
    if (search) params.set('search', search)
    setLoading(true)
    setLoadError(false)
    fetch(`/api/projects?${params}&list=1`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => setProjects(Array.isArray(data) ? data : []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }, [filterStatus, filterCategory, search])

  useEffect(() => { if (status === 'authenticated') fetchProjects() }, [status, fetchProjects])

  // Clear category filter if it no longer belongs to the visible division(s)
  useEffect(() => {
    if (!filterCategory) return
    if (showEO && !showPH && !EO_CATEGORIES.includes(filterCategory)) setFilterCategory('')
    if (showPH && !showEO && !PH_CATEGORIES.includes(filterCategory)) setFilterCategory('')
  }, [showEO, showPH, filterCategory])

  useEffect(() => {
    if (status === 'authenticated' && canQuickEditProjects(session?.user)) {
      fetch('/api/team').then(r => r.ok ? r.json() : []).then(data => setAllUsers(Array.isArray(data) ? data : []))
    }
  }, [status, session])

  // Finance Staff boleh melihat semua project, tapi akses terbatas = tanpa buat/import/edit
  const limited = isLimitedProjectViewer(session?.user)
  const isManager = canViewAllProjects(session?.user.role) && !limited
  const canQuickEdit = canQuickEditProjects(session?.user) && !limited
  const canDelete = canDeleteProject(session?.user?.role)

  async function deleteProject(id) {
    const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' })
    if (res.ok) {
      setConfirmDeleteId(null)
      setProjects(prev => prev.filter(x => x.id !== id))
    } else {
      const err = await res.json().catch(() => ({}))
      setConfirmDeleteId(null)
      alert(err.error || 'Gagal menghapus project')
    }
  }

  const FINISHED_STATUSES = ['DONE', 'FAILED', 'CANCELED']
  const BRIEFING_ORDER = ['PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']
  function relevantDate(p) {
    switch (p.status) {
      case 'PITCHING':
      case 'WAITING_PITCH_RESULT':
        return p.submitDate || p.briefDate
      case 'PREPARATION':
      case 'EVENT_DAY':
        return p.startDate
      case 'REPORTING':
      case 'INVOICING':
        return p.endDate || p.startDate
      case 'HOLD':
        return p.briefDate || p.startDate
      default:
        return p.startDate || p.endDate || p.submitDate || p.briefDate
    }
  }

  const visibleProjects = projects.filter(p => {
    const isPh = p.division === 'PH'
    if (isPh && !showPH) return false
    if (!isPh && !showEO) return false
    if (involvedOnly) {
      const isInvolved = p.picId === session?.user.id || p.members?.some(m => m.user?.id === session?.user.id)
      if (!isInvolved) return false
    }
    if (filterYear && projectYear(p) !== filterYear) return false
    if (filterMonth) {
      const d = relevantDate(p)
      if (!d) return false
      const ym = new Date(d).toISOString().slice(0, 7) // YYYY-MM
      if (ym !== filterMonth) return false
    }
    return true
  })

  visibleProjects.sort((a, b) => {
    const aFinished = FINISHED_STATUSES.includes(a.status)
    const bFinished = FINISHED_STATUSES.includes(b.status)
    if (aFinished !== bFinished) return aFinished ? 1 : -1
    if (aFinished && bFinished) return new Date(b.updatedAt) - new Date(a.updatedAt)
    const aStage = BRIEFING_ORDER.indexOf(a.status)
    const bStage = BRIEFING_ORDER.indexOf(b.status)
    const aStageIdx = aStage === -1 ? BRIEFING_ORDER.length : aStage
    const bStageIdx = bStage === -1 ? BRIEFING_ORDER.length : bStage
    if (aStageIdx !== bStageIdx) return aStageIdx - bStageIdx
    const aDate = relevantDate(a)
    const bDate = relevantDate(b)
    if (!aDate && !bDate) return 0
    if (!aDate) return 1
    if (!bDate) return -1
    return new Date(aDate) - new Date(bDate)
  })

  // Jumlah filter yang beda dari bawaan (divisi bawaan = divisi user sendiri), untuk angka di tombol Filter.
  const activeFilterCount = [
    search.trim() !== '',
    filterStatus !== '',
    filterCategory !== '',
    filterMonth !== '',
    filterYear !== null,
    involvedOnly,
    divisionInitialized && (showEO !== defaultShowEO || showPH !== defaultShowPH),
  ].filter(Boolean).length

  // Saat halaman dibuka dengan filter status (mis. dari chip status di Beranda): grup status itu langsung terbuka.
  // Tanpa filter status: grup Pitching terbuka, atau Preparation kalau Pitching kosong. Grup lain tertutup.
  useEffect(() => {
    if (groupsInitialized.current || loading || loadError || !divisionInitialized || visibleProjects.length === 0) return
    groupsInitialized.current = true
    const statusGroup = filterStatus && STATUS_DISPLAY_GROUPS.find(g => g.statuses.includes(filterStatus))
    if (statusGroup) {
      setOpenGroups(new Set([statusGroup.key]))
      return
    }
    const pitching = STATUS_DISPLAY_GROUPS.find(g => g.key === 'PITCHING')
    const hasPitching = visibleProjects.some(p => pitching?.statuses.includes(p.status))
    setOpenGroups(new Set([hasPitching ? 'PITCHING' : 'PREPARATION']))
  }, [loading, loadError, divisionInitialized, visibleProjects, filterStatus])

  // Kalau filter status diganti lewat panel Filter, grup status yang dipilih ikut terbuka.
  useEffect(() => {
    if (!groupsInitialized.current || !filterStatus) return
    const statusGroup = STATUS_DISPLAY_GROUPS.find(g => g.statuses.includes(filterStatus))
    if (!statusGroup) return
    setOpenGroups(prev => (prev.has(statusGroup.key) ? prev : new Set(prev).add(statusGroup.key)))
  }, [filterStatus])

  function onGroupToggle(key, isOpen) {
    setOpenGroups(prev => {
      if (prev.has(key) === isOpen) return prev
      const next = new Set(prev)
      if (isOpen) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const downloadProjectTemplate = async () => {
    const XLSX = await import('xlsx')

    const headers = [
      'Nama Project', 'Client', 'Divisi', 'Kategori', 'PIC (email)',
      'Status', 'Hasil Pitch', 'Nilai Project', 'No. Quotation', 'No. Invoice',
      'Tanggal Brief', 'Tanggal Submit', 'Tanggal Mulai', 'Tanggal Selesai',
      'Alasan Menang/Kalah', 'Vendor Pemenang', 'Catatan',
    ]

    const exampleEvent = [
      'Annual Gathering PT Maju Jaya', 'PT Maju Jaya', 'EVENT', 'INCENTIVE_GATHERING',
      'wulan@watermark.co.id', 'DONE', 'WIN', 250000000, 'WTM/EVENT/QUOT/2026/021', 'WTM/EVENT/INV/2026/021/25',
      '2026-01-05', '2026-01-10', '2026-02-14', '2026-02-14', '', '', 'Contoh data project Event',
    ]
    const examplePh = [
      'Company Profile Video PT Sejahtera', 'PT Sejahtera', 'PH', 'ACTIVATION',
      'bastya@watermark.co.id', 'DONE', 'WIN', 75000000, 'WTM/PH/QUOT/2026/011', 'WTM/PH/INV/2026/011/26',
      '2026-01-08', '2026-01-12', '2026-02-20', '2026-02-22', '', '', 'Contoh data project Production House',
    ]

    const sheetData = [headers, exampleEvent, examplePh]
    const ws = XLSX.utils.aoa_to_sheet(sheetData)
    ws['!cols'] = headers.map(() => ({ wch: 22 }))

    const guideRows = [
      ['Petunjuk Pengisian Template Project'],
      [''],
      ['Kolom', 'Keterangan'],
      ['Nama Project', 'Wajib diisi'],
      ['Client', 'Nama client/perusahaan'],
      ['Divisi', 'EVENT (untuk tim EO) atau PH (untuk Production House)'],
      ['Kategori', 'Pilih sesuai Divisi, lihat daftar lengkap & valid di sheet "Pilihan"'],
      ['PIC (email)', 'Email akun PIC/Project Manager yang sudah terdaftar di sistem'],
      ['Status', STATUS_PIPELINE.map(s => s).join(', ')],
      ['Hasil Pitch', 'WIN, LOSE, atau NOT_FINAL (kosongkan jika belum ada hasil)'],
      ['Nilai Project', 'Nilai kontrak dalam Rupiah, angka saja tanpa titik/koma (contoh: 250000000)'],
      ['No. Quotation', 'Format: WTM/[DIVISI]/QUOT/[TAHUN]/[NO. URUT], contoh: WTM/EVENT/QUOT/2026/021 atau WTM/PH/QUOT/2026/011'],
      ['No. Invoice', 'Format: WTM/[DIVISI]/INV/[TAHUN]/[NO. URUT QUOTATION]/[NO. URUT INVOICE], contoh: WTM/EVENT/INV/2026/021/25 atau WTM/PH/INV/2026/011/26'],
      ['Tanggal Brief / Submit / Mulai / Selesai', 'Format tanggal: YYYY-MM-DD (contoh: 2026-02-14)'],
      ['Alasan Menang/Kalah', 'Diisi jika project sudah WIN atau LOSE (opsional)'],
      ['Vendor Pemenang', 'Diisi jika project LOSE dan ada vendor/kompetitor yang menang (opsional)'],
      ['Catatan', 'Catatan tambahan (opsional)'],
      [''],
      ['Catatan penting:'],
      ['- Jangan ubah nama header pada baris pertama sheet "Projects".'],
      ['- Hapus 2 baris contoh sebelum mengisi data project asli, atau timpa langsung dengan data asli.'],
      ['- Satu baris = satu project.'],
    ]
    const wsGuide = XLSX.utils.aoa_to_sheet(guideRows)
    wsGuide['!cols'] = [{ wch: 38 }, { wch: 90 }]

    // Reference sheet listing every valid value for the dropdown-style columns,
    // grouped by division so EO and PH teams pick from the right list.
    const eoCategories = EO_CATEGORIES.map(k => CATEGORY_LABEL[k] + ' = ' + k)
    const phCategories = PH_CATEGORIES.map(k => CATEGORY_LABEL[k] + ' = ' + k)
    const statusList = STATUS_PIPELINE.map(s => `${s} (${STATUS_LABEL[s]})`)
    const maxRows = Math.max(eoCategories.length, phCategories.length, statusList.length, 4)
    const choiceRows = [['Divisi', 'Kategori - EVENT (EO)', 'Kategori - PH', 'Status', 'Hasil Pitch']]
    for (let i = 0; i < maxRows; i++) {
      choiceRows.push([
        i === 0 ? 'EVENT' : i === 1 ? 'PH' : '',
        eoCategories[i] || '',
        phCategories[i] || '',
        statusList[i] || '',
        i === 0 ? 'WIN' : i === 1 ? 'LOSE' : i === 2 ? 'NOT_FINAL' : '',
      ])
    }
    const wsChoices = XLSX.utils.aoa_to_sheet(choiceRows)
    wsChoices['!cols'] = [{ wch: 14 }, { wch: 38 }, { wch: 40 }, { wch: 28 }, { wch: 14 }]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Projects')
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk')
    XLSX.utils.book_append_sheet(wb, wsChoices, 'Pilihan')
    XLSX.writeFile(wb, 'template-import-project.xlsx')
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    setImportResult(null)
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/projects/import', { method: 'POST', body: fd })
    setImporting(false)
    const d = await res.json().catch(() => ({}))
    if (res.ok) {
      setImportResult(d)
      fetchProjects()
    } else {
      setImportResult({ error: d.error || 'Gagal mengimpor file' })
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // Urutan anggota tim tidak dihitung sebagai perubahan.
  const editSnapshot = (f) => JSON.stringify({ ...f, memberIds: [...(f.memberIds || [])].sort() })

  const openQuickEdit = (e, p) => {
    e.preventDefault()
    e.stopPropagation()
    const form = {
      division: p.division || 'EVENT',
      status: p.status,
      briefDate: p.briefDate ? p.briefDate.slice(0, 10) : '',
      startDate: p.startDate ? p.startDate.slice(0, 10) : '',
      endDate: p.endDate ? p.endDate.slice(0, 10) : '',
      picId: p.picId || '',
      memberIds: (p.members?.map(m => m.user?.id).filter(Boolean)) || [],
    }
    editInitial.current = editSnapshot(form)
    setEditId(p.id)
    setEditForm(form)
  }

  // Hanya satu kartu yang terbuka. Sebelum menutup form Edit cepat yang isinya sudah diubah, tanya dulu.
  const canCloseEdit = () => {
    if (!editId || editSnapshot(editForm) === editInitial.current) return true
    const name = projects.find(x => x.id === editId)?.name || 'project ini'
    return window.confirm(`Perubahan di "${name}" belum disimpan. Tutup tanpa menyimpan?`)
  }

  // Kalau kartu di atasnya baru tertutup, kartu yang diketuk bisa bergeser ke atas layar. Gulir supaya judulnya terlihat.
  const scrollCardIntoView = (id) => {
    requestAnimationFrame(() => {
      const el = document.getElementById(`project-card-${id}`)
      if (!el) return
      const top = el.getBoundingClientRect().top
      if (top < 176 || top > window.innerHeight - 160) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  }

  // Sentuhan di teks kartu (HP): buka kartu ini dan tutup kartu lain, atau tutup kalau sudah terbuka.
  const toggleCard = (id) => {
    if (!canCloseEdit()) return
    setEditId(null)
    setConfirmDeleteId(null)
    if (selectedId === id) { setSelectedId(null); return }
    setSelectedId(id)
    scrollCardIntoView(id)
  }

  const toggleQuickEdit = (e, p) => {
    e.stopPropagation()
    if (!canCloseEdit()) return
    if (editId === p.id) { setEditId(null); return }
    openQuickEdit(e, p)
    setSelectedId(p.id)
    setConfirmDeleteId(null)
    scrollCardIntoView(p.id)
  }

  // PIC mengikuti divisi: yang tidak cocok dengan divisi baru dikosongkan. Kembali ke divisi semula
  // mengembalikan PIC yang tersimpan.
  const changeEditDivision = (division, p) => {
    setEditForm(f => {
      const keep = canBePic(allUsers.find(u => u.id === f.picId), division)
      const savedPicId = division === (p.division || 'EVENT') ? (p.picId || '') : ''
      return { ...f, division, picId: keep ? f.picId : savedPicId }
    })
  }

  const toggleEditMember = (userId) => {
    setEditForm(f => {
      const has = f.memberIds.includes(userId)
      return { ...f, memberIds: has ? f.memberIds.filter(id => id !== userId) : [...f.memberIds, userId] }
    })
  }

  const saveQuickEdit = async (e, id) => {
    e.preventDefault()
    e.stopPropagation()
    setSavingEdit(true)
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        division: editForm.division,
        status: editForm.status,
        briefDate: editForm.briefDate || null,
        startDate: editForm.startDate || null,
        endDate: editForm.endDate || null,
        picId: editForm.picId || null,
        memberIds: editForm.memberIds,
      }),
    })
    setSavingEdit(false)
    if (res.ok) {
      setEditId(null)
      fetchProjects()
    } else {
      const d = await res.json().catch(() => ({}))
      alert(d.error || 'Gagal menyimpan perubahan')
    }
  }

  const searchField = (
    <input
      className="input flex-1"
      aria-label="Cari nama project"
      placeholder="Cari nama project..."
      value={search}
      onChange={e => setSearch(e.target.value)}
    />
  )
  const statusField = (
    <select aria-label="Status" className="select lg:w-44 transition-shadow focus:shadow-sm" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
      <option value="">Semua Status</option>
      {(showPH && !showEO ? PH_STATUS_PIPELINE : EO_STATUS_PIPELINE).map(s => (
        <option key={s} value={s}>{STATUS_LABEL[s]}</option>
      ))}
    </select>
  )
  const categoryField = (
    <select aria-label="Kategori" className="select lg:w-44 transition-shadow focus:shadow-sm" value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
      <option value="">Semua Kategori</option>
      {Object.entries(CATEGORY_LABEL)
        .filter(([k]) => {
          if (showEO && !showPH) return EO_CATEGORIES.includes(k)
          if (showPH && !showEO) return PH_CATEGORIES.includes(k)
          return true
        })
        .map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
    </select>
  )
  const monthField = (
    <input
      type="month"
      aria-label="Bulan pelaksanaan"
      className="input w-40 transition-shadow focus:shadow-sm"
      value={filterMonth}
      onChange={e => setFilterMonth(e.target.value)}
      title="Filter berdasarkan bulan pelaksanaan project"
    />
  )
  const monthFieldMobile = (
    <input
      type="month"
      id="filter-bulan-hp"
      className="input w-full min-h-[42px] transition-shadow focus:shadow-sm"
      value={filterMonth}
      onChange={e => setFilterMonth(e.target.value)}
      title="Filter berdasarkan bulan pelaksanaan project"
    />
  )
  const divisionChips = (
    <>
      <span className="text-xs text-gray-500 mr-1">Divisi:</span>
      <button
        type="button"
        onClick={() => setShowEO(v => !v)}
        className={`text-xs px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1 ${showEO ? 'bg-brand text-white border-brand' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
      >
        {showEO && '✓'} EO
      </button>
      <button
        type="button"
        onClick={() => setShowPH(v => !v)}
        className={`text-xs px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1 ${showPH ? 'bg-brand text-white border-brand' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
      >
        {showPH && '✓'} PH
      </button>
      <span className="text-xs text-gray-500 ml-3 mr-1">|</span>
      <button
        type="button"
        onClick={() => setInvolvedOnly(v => !v)}
        className={`text-xs px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1 ${involvedOnly ? 'bg-brand text-white border-brand' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
      >
        {involvedOnly && '✓'} Project Saya
      </button>
    </>
  )

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-6 sm:py-6 space-y-4">

        {/* Header Projects: judul, jumlah, dan aksi dalam satu blok. Di HP menempel di bawah header saat di-scroll. */}
        <div className="sticky lg:static z-30 -mx-4 px-4 sm:-mx-6 sm:px-6 py-2 lg:mx-0 lg:px-0 lg:py-0 bg-surface flex items-center justify-between gap-3"
          style={{ top: 'calc(3rem + env(safe-area-inset-top))' }}>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold leading-tight text-gray-900">Projects</h1>
            <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs text-gray-500 truncate">{visibleProjects.length} project<span className="hidden sm:inline"> ditemukan</span></p>
            {filterYear && (
              <button
                type="button"
                onClick={() => setFilterYear(null)}
                aria-label={`Hapus filter tahun ${filterYear}`}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-white border border-gray-300 text-xs font-medium text-gray-700 active:bg-gray-100"
              >
                Tahun {filterYear}
                <XMarkIcon className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
          {isManager && (
            <Link href="/projects/new" aria-label="Project baru"
              className="inline-flex items-center gap-1 h-10 px-3 rounded-full bg-brand text-white text-sm font-semibold shadow-sm hover:bg-brand-700 active:bg-brand-700">
              <PlusIcon className="w-4 h-4" aria-hidden="true" />
              <span><span className="hidden sm:inline">Project </span>Baru</span>
            </Link>
          )}
          {/* Unduh Template dan Import Project jarang dipakai: disimpan di balik ikon ini. */}
          {isManager && (
            <div className="relative">
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFileChange} />
              <button
                type="button"
                onClick={() => setMoreOpen(v => !v)}
                disabled={importing}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                aria-label={importing ? 'Mengunggah project' : 'Import project dari Excel'}
                title="Import project"
                className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white border border-gray-300 text-gray-600 shadow-sm hover:bg-gray-50 active:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ArrowUpTrayIcon className={`w-5 h-5 ${importing ? 'animate-pulse' : ''}`} aria-hidden="true" />
              </button>
              {moreOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                  <div role="menu" className="absolute right-0 top-full mt-1 z-50 w-52 rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
                    <button role="menuitem" type="button"
                      onClick={() => { setMoreOpen(false); fileInputRef.current?.click() }}
                      className="w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-gray-50">
                      Import Project
                    </button>
                    <button role="menuitem" type="button"
                      onClick={() => { setMoreOpen(false); downloadProjectTemplate() }}
                      className="w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-gray-50">
                      Unduh Template
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-haspopup="dialog"
            aria-label={activeFilterCount > 0 ? `Filter, ${activeFilterCount} aktif` : 'Filter'}
            className="lg:hidden relative inline-flex items-center gap-1.5 h-10 px-3 rounded-full bg-white border border-brand text-brand text-sm font-semibold shadow-sm active:bg-brand-50"
          >
            <AdjustmentsHorizontalIcon className="w-5 h-5" aria-hidden="true" />
            Filter
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-ink text-white text-xs font-bold flex items-center justify-center" aria-hidden="true">
                {activeFilterCount}
              </span>
            )}
          </button>
          </div>
        </div>

        {importResult && (
          <div className={`card p-3 text-sm ${importResult.error ? 'border-l-4 border-red-400 text-red-600' : 'border-l-4 border-green-400 text-green-700'}`}>
            {importResult.error ? importResult.error : (
              <>
                Berhasil mengimpor {importResult.imported} project{importResult.skipped > 0 && `, ${importResult.skipped} dilewati`}.
                {importResult.errors?.length > 0 && (
                  <ul className="mt-1 text-xs text-gray-500 list-disc list-inside">
                    {importResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {/* Filter tampil di halaman hanya di laptop; di HP dibuka lewat tombol Filter. */}
        <div className="hidden lg:block card p-4">
          <div className="flex flex-row gap-3">
            {searchField}
            {statusField}
            {categoryField}
            <div className="flex items-center gap-2">
              {monthField}
              {filterMonth && (
                <button aria-label="Hapus filter bulan" type="button" onClick={() => setFilterMonth('')} className="text-xs text-gray-400 hover:text-red-500 px-1 shrink-0">
                  ✕
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-gray-100">
            {divisionChips}
          </div>
        </div>

        {filterOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-ink/40" onClick={() => setFilterOpen(false)} aria-hidden="true" />
            <div role="dialog" aria-modal="true" aria-labelledby="filter-project-title"
              className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white shadow-xl"
              style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
              <DialogKeyboard onClose={() => setFilterOpen(false)} />
              <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto mt-2" aria-hidden="true" />
              <div className="flex items-center justify-between px-4 pt-1 pb-2">
                <h2 id="filter-project-title" className="text-base font-bold text-gray-900">Filter project</h2>
                <button type="button" onClick={() => setFilterOpen(false)} aria-label="Tutup"
                  className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100">
                  <XMarkIcon className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <div className="px-4 space-y-3">
                {searchField}
                {statusField}
                {categoryField}
                <div>
                  <label htmlFor="filter-bulan-hp" className="label">Bulan pelaksanaan</label>
                  <div className="flex items-center gap-2">
                    {monthFieldMobile}
                    {filterMonth && (
                      <button type="button" onClick={() => setFilterMonth('')} className="text-xs text-gray-500 hover:text-red-500 px-2 h-10 shrink-0">
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {divisionChips}
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={resetFilters}
                    className="flex-1 h-11 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                    Reset
                  </button>
                  <button type="button" onClick={() => setFilterOpen(false)} className="btn-primary flex-[2] h-11">
                    Lihat {visibleProjects.length} project
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {loading && <div className="text-center py-12 text-gray-400 text-sm">Memuat project...</div>}
          {!loading && loadError && <div className="card"><LoadError what="daftar project" onRetry={fetchProjects} /></div>}
          {!loading && !loadError && visibleProjects.length === 0 && (
            <div className="text-center py-12 text-gray-400 text-sm">Tidak ada project</div>
          )}
          {!loading && visibleProjects.length > 0 && STATUS_DISPLAY_GROUPS.map(grp => {
            const group = visibleProjects.filter(p => grp.statuses.includes(p.status))
            if (group.length === 0) return null
            return (
            <details key={grp.key} open={openGroups.has(grp.key)} onToggle={e => onGroupToggle(grp.key, e.currentTarget.open)} className="group rounded-xl overflow-hidden border border-gray-100">
              <summary className={clsx('px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none list-none', grp.color)}>
                <span className="flex items-center gap-2 text-sm font-bold">
                  {grp.label}
                  <span className="text-xs font-normal opacity-80">({group.length})</span>
                </span>
                <span className="text-xs group-open:rotate-180 transition-transform">▼</span>
              </summary>
              <div className="space-y-2 p-2 bg-gray-50">
          {group.map(p => (
            <div key={p.id} id={`project-card-${p.id}`} className={clsx('card scroll-mt-44 flex flex-col gap-3 p-4 hover:shadow-sm hover:border-brand-200 transition-all duration-200', selectedId === p.id && 'max-lg:ring-2 max-lg:ring-brand max-lg:border-brand')}>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <Link
                  href={`/projects/${p.id}`}
                  onClick={(e) => {
                    if (window.matchMedia('(min-width: 1024px)').matches) return
                    e.preventDefault()
                    toggleCard(p.id)
                  }}
                  className="flex-1 min-w-0 block hover:-translate-y-0.5 transition-transform"
                >
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-xs text-gray-400 font-mono">{CATEGORY_LABEL[p.category] || p.category?.replace(/_/g, ' ')}</span>
                    {p.recommendation === 'PRIORITIZE' && <span className="text-xs font-semibold text-red-700">Prioritas</span>}
                    {p.recommendation === 'EVALUATE' && <span className="text-xs">⚠</span>}
                    {p.health && p.health.level !== 'gray' && p.health.level !== 'green' && (
                      <span
                        className={`flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full font-medium ${p.health.level === 'red' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}
                        title={p.health.reasons.join(' · ')}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${HEALTH_DOT[p.health.level]}`} />
                        {HEALTH_LABEL[p.health.level]}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-gray-900 truncate">{projectLabel(p)}</p>
                  <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 flex-wrap">
                    <span>PIC: {p.pic?.name || '-'}</span>
                    <span>· {p.division === 'PH' ? 'PH' : 'EO'}</span>
                    {p.startDate && <span>· {new Date(p.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                    {p.members?.length > 0 && <span>· {p.members.length} anggota</span>}
                  </div>
                </Link>
                <div className="flex items-center gap-2 shrink-0">
                  {p.pitchResult === 'WIN' && p.status === 'FAILED' && (
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold" title="Status tidak sinkron: Pitch menang tapi project berstatus Failed">⚠ Cek Status</span>
                  )}
                  {/* Badge status individual — penting saat 1 group menampung >1 status */}
                  <span className={clsx('text-xs px-2 py-0.5 rounded-full font-medium', STATUS_GROUP_COLOR[p.status])}>
                    {STATUS_LABEL[p.status]}
                  </span>
                  {p.pitchResult && (
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      Pitch: <PitchResultBadge result={p.pitchResult} />
                    </span>
                  )}
                  {canQuickEdit && (
                    <button
                      onClick={(e) => toggleQuickEdit(e, p)}
                      title="Edit cepat"
                      aria-expanded={editId === p.id}
                      className="inline-flex items-center gap-1 text-xs min-h-[32px] px-2.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-brand-600"
                    >
                      <PencilSquareIcon className="w-4 h-4" aria-hidden="true" />
                      Edit
                    </button>
                  )}
                  {canDelete && (
                    confirmDeleteId === p.id ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          onClick={(e) => { e.stopPropagation(); deleteProject(p.id) }}
                          className="text-xs px-2 py-1 rounded-md bg-red-600 text-white"
                        >Hapus</button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(null) }}
                          className="text-xs px-2 py-1 rounded-md border border-gray-200 text-gray-500"
                        >Batal</button>
                      </span>
                    ) : (
                      <button
                        onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(p.id) }}
                        title="Hapus project"
                        className="inline-flex items-center gap-1 text-xs min-h-[32px] px-2.5 rounded-md border border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                      >
                        <TrashIcon className="w-4 h-4" aria-hidden="true" />
                        Hapus
                      </button>
                    )
                  )}
                </div>
              </div>

              {selectedId === p.id && editId !== p.id && (
                <div className="lg:hidden border-t border-gray-100 pt-3">
                  <Link href={`/projects/${p.id}`} className="btn-primary w-full h-11 inline-flex items-center justify-center gap-2">
                    Buka project
                    <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              )}

              {editId === p.id && (
                <div className="border-t border-gray-100 pt-3 space-y-3">
                  {/* Baris 1: Divisi + Status */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label">Divisi</label>
                      <select aria-label="Divisi" className="select text-sm" value={editForm.division} onChange={e => changeEditDivision(e.target.value, p)}>
                        <option value="EVENT">EO (Event)</option>
                        <option value="PH">PH (Production House)</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">Status</label>
                      <select aria-label="Status" className="select text-sm" value={editForm.status} onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}>
                        {(editForm.division === 'PH' ? PH_STATUS_PIPELINE : EO_STATUS_PIPELINE).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    </div>
                  </div>
                  {/* Baris 2: Tanggal. Di HP: Brief sebaris sendiri, Mulai dan Selesai berdampingan. */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="label">Tgl Brief</label>
                      <input aria-label="Tgl Brief" type="date" className="input text-sm" value={editForm.briefDate} onChange={e => setEditForm(f => ({ ...f, briefDate: e.target.value }))} />
                    </div>
                    <div>
                      <label className="label">Tgl Mulai</label>
                      <input aria-label="Tgl Mulai" type="date" className="input text-sm disabled:bg-gray-100 disabled:text-gray-500" disabled={p._count?.projectDates > 0} value={editForm.startDate} onChange={e => setEditForm(f => ({ ...f, startDate: e.target.value, endDate: followEndDate(f.startDate, e.target.value, f.endDate) }))} />
                    </div>
                    <div>
                      <label className="label">Tgl Selesai</label>
                      <input aria-label="Tgl Selesai" type="date" className="input text-sm disabled:bg-gray-100 disabled:text-gray-500" disabled={p._count?.projectDates > 0} min={editForm.startDate || undefined} value={editForm.endDate} onChange={e => setEditForm(f => ({ ...f, endDate: e.target.value }))} />
                    </div>
                    {p._count?.projectDates > 0 && (
                      <p className="col-span-2 sm:col-span-3 -mt-1 text-xs text-gray-500">
                        Tanggal mengikuti Tanggal Pelaksanaan.{' '}
                        <Link href={`/projects/${p.id}`} className="text-brand-700 underline">Ubah di halaman project</Link>
                      </p>
                    )}
                  </div>
                  {/* Baris 3: PIC */}
                  <div>
                    <label className="label">PIC / Project Manager</label>
                    <select aria-label="PIC / Project Manager" className="select text-sm" value={editForm.picId} onChange={e => setEditForm(f => ({ ...f, picId: e.target.value }))}>
                      <option value="">Belum ada PIC</option>
                      {picOptions(allUsers, editForm.division, editForm.division === (p.division || 'EVENT') ? p.pic : null).map(u => (
                        <option key={u.id} value={u.id}>{u.name}{u.jobTitle ? ` (${u.jobTitle})` : ''}</option>
                      ))}
                    </select>
                  </div>
                  {/* Baris 4: Anggota Tim */}
                  <div>
                    <label className="label">Anggota Tim</label>
                    <TeamChipsGrouped users={allUsers} selectedIds={editForm.memberIds || []} onToggle={toggleEditMember} />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button onClick={(e) => saveQuickEdit(e, p.id)} disabled={savingEdit} className="btn-primary text-sm">
                      {savingEdit ? 'Menyimpan...' : 'Simpan'}
                    </button>
                    <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditId(null) }} className="text-sm text-gray-400 hover:underline">Batal</button>
                  </div>
                </div>
              )}
            </div>
          ))}
              </div>
            </details>
          )})}
        </div>

      </main>
    </div>
  )
}
