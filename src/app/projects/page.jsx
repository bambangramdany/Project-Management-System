'use client'
import { Suspense, useEffect, useState, useCallback, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import clsx from 'clsx'
import { STATUS_PIPELINE, EO_STATUS_PIPELINE, PH_STATUS_PIPELINE, STATUS_LABEL, CATEGORY_LABEL, EO_CATEGORIES, PH_CATEGORIES } from '@/lib/constants'
import { canViewAllProjects, canEditProject, canDeleteProject } from '@/lib/rbac'
import { isLimitedProjectViewer } from '@/lib/projectAccess'
import { dayKey, formatDayRange, relativeDay, todayKey, daysBetween } from '@/lib/eventDates'
import Link from 'next/link'
import LoadError from '@/components/LoadError'
import Dialog from '@/components/Dialog'
import { projectLabel } from '@/lib/projectLabel'
import ProjectEditDialog from '@/components/ProjectEditDialog'
import { XMarkIcon } from '@heroicons/react/24/outline'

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

const FINISHED_STATUSES = ['DONE', 'FAILED', 'CANCELED']
const CLOSED_STATUSES = ['FAILED', 'CANCELED']
const ALL = 'ALL'
const stageName = s => STATUS_LABEL[s].split('/')[0]

// Tanggal yang penting di tiap stage: submit saat pitching, hari event saat persiapan, dan seterusnya.
function keyDate(p) {
  const event = p.startDate || p.endDate
  const byStage = {
    HOLD: [['brief', p.briefDate], ['event', event]],
    PITCHING: [['submit', p.submitDate], ['brief', p.briefDate]],
    WAITING_PITCH_RESULT: [['submit', p.submitDate], ['brief', p.briefDate]],
  }
  const options = byStage[p.status] || [['event', event]]
  const [kind, value] = options.find(([, v]) => v) || [options[0][0], null]
  if (!value) return { kind, start: '', end: '' }
  const start = dayKey(value)
  return { kind, start, end: kind === 'event' && p.endDate ? dayKey(p.endDate) : start }
}

function ProjectsContent() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  // Stage yang sedang dilihat; null sampai daftar pertama termuat (lihat efek di bawah).
  const [stage, setStage] = useState(() => {
    const s = searchParams.get('status')
    return STATUS_PIPELINE.includes(s) ? s : searchParams.get('year') ? ALL : null
  })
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
  const [allUsers, setAllUsers] = useState([])
  const [allClients, setAllClients] = useState([])
  const [filterOpen, setFilterOpen] = useState(false)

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
    setFilterCategory('')
    setFilterMonth('')
    setFilterYear(null)
    setInvolvedOnly(false)
    setShowEO(defaultShowEO)
    setShowPH(defaultShowPH)
  }

  const fetchProjects = useCallback(() => {
    const params = new URLSearchParams()
    if (filterCategory) params.set('category', filterCategory)
    if (search) params.set('search', search)
    setLoading(true)
    setLoadError(false)
    fetch(`/api/projects?${params}&list=1`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => setProjects(Array.isArray(data) ? data : []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }, [filterCategory, search])

  useEffect(() => { if (status === 'authenticated') fetchProjects() }, [status, fetchProjects])

  // Clear category filter if it no longer belongs to the visible division(s)
  useEffect(() => {
    if (!filterCategory) return
    if (showEO && !showPH && !EO_CATEGORIES.includes(filterCategory)) setFilterCategory('')
    if (showPH && !showEO && !PH_CATEGORIES.includes(filterCategory)) setFilterCategory('')
  }, [showEO, showPH, filterCategory])

  // Pilihan di form Edit, hanya dimuat bila ada project yang boleh diubah
  const canEditAny = projects.some(p => canEditProject(session?.user, p))
  useEffect(() => {
    if (!canEditAny) return
    const load = (url, set) => fetch(url).then(r => r.ok ? r.json() : []).then(data => set(Array.isArray(data) ? data : [])).catch(() => {})
    load('/api/team', setAllUsers)
    load('/api/clients?simple=1', setAllClients)
  }, [canEditAny])

  // Finance Staff boleh melihat semua project, tapi akses terbatas = tanpa buat/import/edit
  const limited = isLimitedProjectViewer(session?.user)
  const isManager = canViewAllProjects(session?.user.role) && !limited
  const canDelete = canDeleteProject(session?.user?.role)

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
    filterCategory !== '',
    filterMonth !== '',
    involvedOnly,
    divisionInitialized && (showEO !== defaultShowEO || showPH !== defaultShowPH),
  ].filter(Boolean).length

  const countOf = s => visibleProjects.filter(p => p.status === s).length

  // Tanpa stage di alamat halaman: buka Pitching, atau Preparation kalau Pitching kosong, atau semua stage.
  useEffect(() => {
    if (stage || loading || loadError || !divisionInitialized || visibleProjects.length === 0) return
    setStage(['PITCHING', 'PREPARATION'].find(s => countOf(s) > 0) || ALL)
  }, [stage, loading, loadError, divisionInitialized, visibleProjects])

  const pipeline = showPH ? PH_STATUS_PIPELINE : EO_STATUS_PIPELINE
  const stageList = STATUS_PIPELINE.filter(s => pipeline.includes(s) || countOf(s) > 0 || s === stage)
  const currentStage = stage || ALL
  const shownStages = currentStage === ALL ? stageList.filter(s => countOf(s) > 0) : [currentStage]
  const flowStages = stageList.filter(s => !CLOSED_STATUSES.includes(s))
  const stageCount = s => (loading && projects.length === 0 ? '–' : s === ALL ? visibleProjects.length : countOf(s))
  const today = todayKey()

  const downloadProjectTemplate = async () => {
    const XLSX = await import('xlsx')

    const headers = [
      'Nama Project', 'Client', 'Divisi', 'Kategori', 'PIC (email)',
      'Status', 'Nilai Project', 'No. Quotation', 'No. Invoice',
      'Tanggal Brief', 'Tanggal Submit', 'Tanggal Mulai', 'Tanggal Selesai',
      'Alasan Menang/Kalah', 'Vendor Pemenang', 'Catatan',
    ]

    const exampleEvent = [
      'Annual Gathering PT Maju Jaya', 'PT Maju Jaya', 'EVENT', 'INCENTIVE_GATHERING',
      'wulan@watermark.co.id', 'DONE', 250000000, 'WTM/EVENT/QUOT/2026/021', 'WTM/EVENT/INV/2026/021/25',
      '2026-01-05', '2026-01-10', '2026-02-14', '2026-02-14', '', '', 'Contoh data project Event',
    ]
    const examplePh = [
      'Company Profile Video PT Sejahtera', 'PT Sejahtera', 'PH', 'ACTIVATION',
      'bastya@watermark.co.id', 'DONE', 75000000, 'WTM/PH/QUOT/2026/011', 'WTM/PH/INV/2026/011/26',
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
    const maxRows = Math.max(eoCategories.length, phCategories.length, statusList.length, 2)
    const choiceRows = [['Divisi', 'Kategori - EVENT (EO)', 'Kategori - PH', 'Status']]
    for (let i = 0; i < maxRows; i++) {
      choiceRows.push([
        i === 0 ? 'EVENT' : i === 1 ? 'PH' : '',
        eoCategories[i] || '',
        phCategories[i] || '',
        statusList[i] || '',
      ])
    }
    const wsChoices = XLSX.utils.aoa_to_sheet(choiceRows)
    wsChoices['!cols'] = [{ wch: 14 }, { wch: 38 }, { wch: 40 }, { wch: 28 }]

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

  const editing = projects.find(p => p.id === editId)
  const toggleClass = on => clsx(
    'min-h-[44px] px-4 rounded-xl border text-sm font-semibold transition-colors',
    on ? 'bg-brand text-white border-brand' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
  )

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />

      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-auto text-2xl sm:text-[1.75rem] font-extrabold leading-tight tracking-tight text-gray-900">Projects</h1>
            <input
              type="search"
              className="input order-last sm:order-none basis-full sm:basis-64 min-h-[44px]"
              aria-label="Cari nama project atau client"
              placeholder="Cari project atau client"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <button type="button" onClick={() => setFilterOpen(true)} aria-haspopup="dialog" className="btn-secondary min-h-[44px] max-sm:px-3">
              Filter{activeFilterCount > 0 && ` (${activeFilterCount})`}
            </button>
            {isManager && (
              <div className="relative">
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFileChange} />
                <button type="button" onClick={() => setMoreOpen(v => !v)} disabled={importing} aria-expanded={moreOpen} className="btn-secondary min-h-[44px] max-sm:px-3 disabled:opacity-50">
                  {importing ? 'Mengunggah...' : 'Import'}
                </button>
                {moreOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                    <div className="absolute right-0 top-full mt-1 z-40 w-52 rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
                      <button type="button" onClick={() => { setMoreOpen(false); fileInputRef.current?.click() }} className="w-full min-h-[44px] px-3 rounded-lg text-left text-sm text-gray-700 hover:bg-gray-50">
                        Pilih file Excel
                      </button>
                      <button type="button" onClick={() => { setMoreOpen(false); downloadProjectTemplate() }} className="w-full min-h-[44px] px-3 rounded-lg text-left text-sm text-gray-700 hover:bg-gray-50">
                        Unduh template
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {isManager && (
              <Link href="/projects/new" aria-label="Project baru" className="btn-primary min-h-[44px] max-sm:px-3 inline-flex items-center">
                <span className="hidden sm:inline">Project baru</span><span className="sm:hidden">Baru</span>
              </Link>
            )}
          </div>

          {filterYear && (
            <button
              type="button"
              onClick={() => setFilterYear(null)}
              aria-label={`Hapus filter tahun ${filterYear}`}
              className="mt-3 inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Tahun {filterYear}
              <XMarkIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          {/* Hold sampai Done adalah alur kerja, jadi digambar sebagai jalur panah. Failed dan Canceled di luar alur. */}
          <div role="group" aria-label="Pilih stage" className="mt-4 pb-4 flex flex-wrap xl:flex-nowrap items-stretch gap-x-2 gap-y-2 xl:gap-x-4">
            <StageButton name="Semua" count={stageCount(ALL)} on={currentStage === ALL} onClick={() => setStage(ALL)} />
            <div
              className="order-last xl:order-none basis-full xl:basis-0 xl:grow min-w-0 pl-1.5 grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-[repeat(var(--stages),minmax(0,1fr))] gap-y-1.5"
              style={{ '--stages': flowStages.length }}
            >
              {flowStages.map((s, i) => (
                <StageButton key={s} arrow first={i === 0} name={stageName(s)} count={stageCount(s)} on={currentStage === s} onClick={() => setStage(s)} />
              ))}
            </div>
            <div className="ml-auto xl:ml-0 flex gap-1 pl-2 xl:pl-4 border-l border-gray-300">
              {CLOSED_STATUSES.map(s => (
                <StageButton key={s} name={stageName(s)} count={stageCount(s)} on={currentStage === s} onClick={() => setStage(s)} />
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-7">
        {importResult && (
          <div role="status" className={clsx('card p-4 text-sm', importResult.error ? 'text-red-700' : 'text-green-800')}>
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

        {loading && projects.length === 0 && <p className="text-center py-12 text-gray-500 text-sm">Memuat project...</p>}
        {!loading && loadError && <div className="card"><LoadError what="daftar project" onRetry={fetchProjects} /></div>}

        {!loadError && !(loading && projects.length === 0) && shownStages.every(s => countOf(s) === 0) && (
          <div className="py-10 text-sm text-gray-600">
            <p>{currentStage === ALL || visibleProjects.length === 0 ? 'Tidak ada project yang cocok.' : `Tidak ada project di ${stageName(currentStage)}.`}</p>
            {visibleProjects.length > 0 ? (
              <button type="button" onClick={() => setStage(ALL)} className="mt-2 min-h-[44px] font-semibold text-brand-600 hover:underline">Lihat semua stage ({visibleProjects.length})</button>
            ) : (search || activeFilterCount > 0 || filterYear) ? (
              <button type="button" onClick={resetFilters} className="mt-2 min-h-[44px] font-semibold text-brand-600 hover:underline">Hapus pencarian dan filter</button>
            ) : null}
          </div>
        )}

        {!loadError && shownStages.map(s => {
          const rows = visibleProjects.filter(p => p.status === s)
          if (rows.length === 0) return null
          // Project yang sudah selesai bisa ratusan: di "Semua" cukup jumlahnya, kecuali sedang mencari.
          if (currentStage === ALL && FINISHED_STATUSES.includes(s) && !search.trim()) {
            return (
              <section key={s} className="flex flex-wrap items-center gap-x-3">
                <h2 className="text-lg font-bold text-gray-900">{stageName(s)}</h2>
                <button type="button" onClick={() => { setStage(s); window.scrollTo({ top: 0 }) }} className="min-h-[44px] text-sm font-semibold text-brand-600 hover:underline">Lihat {rows.length} project</button>
              </section>
            )
          }
          const alerts = rows.filter(p => ['red', 'yellow'].includes(p.health?.level)).length
          return (
            <section key={s} aria-labelledby={`stage-${s}`}>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 id={`stage-${s}`} className="text-lg font-bold text-gray-900">{stageName(s)}</h2>
                <p className="text-sm text-gray-500">
                  {rows.length} project{rows.length > 1 && !FINISHED_STATUSES.includes(s) && ', tanggal paling awal di atas'}{alerts > 0 && `. ${alerts} perlu perhatian`}
                </p>
              </div>
              <ul className="card mt-3 overflow-hidden divide-y divide-gray-100">
                {rows.map(p => (
                  <ProjectRow key={p.id} project={p} today={today} showDivision={showEO && showPH} onEdit={canEditProject(session?.user, p) ? () => setEditId(p.id) : null} />
                ))}
              </ul>
            </section>
          )
        })}
      </main>

      {filterOpen && (
        <Dialog
          title="Filter project"
          onClose={() => setFilterOpen(false)}
          footer={
            <>
              <button type="button" onClick={resetFilters} className="mr-auto min-h-[44px] text-sm font-semibold text-gray-600 hover:underline">Reset</button>
              <button type="button" onClick={() => setFilterOpen(false)} className="btn-primary min-h-[44px]">Lihat {visibleProjects.length} project</button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="filter-kategori" className="label">Kategori</label>
              <select id="filter-kategori" className="select min-h-[44px]" value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
                <option value="">Semua kategori</option>
                {Object.entries(CATEGORY_LABEL)
                  .filter(([k]) => {
                    if (showEO && !showPH) return EO_CATEGORIES.includes(k)
                    if (showPH && !showEO) return PH_CATEGORIES.includes(k)
                    return true
                  })
                  .map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="filter-bulan" className="label">Bulan pelaksanaan</label>
              <div className="flex items-center gap-2">
                <input id="filter-bulan" type="month" className="input min-h-[44px]" value={filterMonth} onChange={e => setFilterMonth(e.target.value)} />
                {filterMonth && <button type="button" onClick={() => setFilterMonth('')} className="min-h-[44px] px-2 text-sm font-semibold text-gray-600 hover:underline shrink-0">Hapus</button>}
              </div>
            </div>
            <div role="group" aria-labelledby="filter-divisi">
              <p id="filter-divisi" className="label">Divisi</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={showEO} onClick={() => setShowEO(v => !v)} className={toggleClass(showEO)}>EO</button>
                <button type="button" aria-pressed={showPH} onClick={() => setShowPH(v => !v)} className={toggleClass(showPH)}>PH</button>
              </div>
            </div>
            <label className="flex items-center gap-3 min-h-[44px] text-sm font-medium text-gray-800">
              <input type="checkbox" className="w-5 h-5 accent-brand" checked={involvedOnly} onChange={e => setInvolvedOnly(e.target.checked)} />
              Hanya project saya
            </label>
          </div>
        </Dialog>
      )}

      {editing && (
        <ProjectEditDialog
          key={editing.id}
          project={editing}
          clients={allClients}
          team={allUsers}
          hasSchedule={editing._count?.projectDates > 0}
          canDelete={canDelete}
          onClose={() => setEditId(null)}
          onSaved={() => { setEditId(null); fetchProjects() }}
          onDeleted={() => { setEditId(null); setProjects(prev => prev.filter(x => x.id !== editing.id)) }}
        />
      )}
    </div>
  )
}

const ARROW = 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)'
const ARROW_FIRST = 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)'

// Bentuk panah ada di lapisan latar supaya garis fokus keyboard tidak ikut terpotong.
function StageButton({ name, count, on, onClick, arrow = false, first = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={clsx(
        'group relative min-h-[56px] py-2 flex flex-col text-left rounded-lg',
        arrow ? clsx('-ml-1.5 pr-3', first ? 'pl-3' : 'pl-5') : 'px-3',
        on ? 'text-white' : count === 0 ? 'text-gray-500' : 'text-gray-800'
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          'absolute inset-0 transition-colors',
          !arrow && 'rounded-lg',
          on ? 'bg-brand-600' : arrow ? (count === 0 ? 'bg-gray-100 group-hover:bg-brand-100' : 'bg-brand-100 group-hover:bg-brand-200') : 'group-hover:bg-gray-100'
        )}
        style={arrow ? { clipPath: first ? ARROW_FIRST : ARROW } : undefined}
      />
      <span className="relative block text-xl font-extrabold leading-tight tabular-nums">{count}</span>
      <span className={clsx('relative block text-[13px] leading-tight', on ? 'font-bold' : 'font-medium')}>{name}</span>
    </button>
  )
}

function ProjectRow({ project: p, today, showDivision, onEdit }) {
  const { kind, start, end } = keyDate(p)
  const overdue = p.health?.overdueCount || 0
  const critical = p.health?.level === 'red'
  const eventSoon = critical && p.health?.daysToEvent != null
  const total = p._count?.tasks || 0
  const done = p.doneTasks || 0
  const relative = start ? relativeDay(start, end, today) : ''
  // Tanggal yang jauh dari hari ini diberi tahun supaya tidak dikira tahun berjalan.
  const withYear = !!start && Math.abs(daysBetween(today, start)) > 180
  const pic = p.pic?.name || 'Belum ada PIC'
  const taskText = total > 0 ? `${done}/${total} tugas` : 'Belum ada tugas'

  const details = [
    CATEGORY_LABEL[p.category] || p.category?.replace(/_/g, ' '),
    showDivision && (p.division === 'PH' ? 'PH' : 'EO'),
    p.pitchResult && `pitch ${{ WIN: 'menang', LOSE: 'kalah', NOT_FINAL: 'belum final' }[p.pitchResult]}`,
    p.recommendation === 'PRIORITIZE' && 'prioritas',
    p.recommendation === 'EVALUATE' && 'perlu evaluasi',
  ].filter(Boolean).join(', ')

  return (
    <li className="relative grid grid-cols-[5.5rem_minmax(0,1fr)_auto] lg:grid-cols-[9rem_minmax(0,1fr)_8rem_9.5rem_3.5rem] items-center gap-x-3 lg:gap-x-5 px-4 lg:px-5 py-3.5 hover:bg-brand-50 transition-colors">
      <div>
        <p className={clsx('text-base lg:text-lg font-extrabold leading-tight tracking-tight', start ? 'text-gray-900' : 'text-gray-500')}>
          {start ? formatDayRange(start, end, { month: 'short', year: withYear }) : 'Belum ada'}
        </p>
        <p className={clsx('mt-0.5 text-[13px] leading-tight', eventSoon ? 'font-bold text-red-700' : relative === 'hari ini' ? 'font-bold text-brand-700' : 'font-medium text-gray-500')}>
          {start ? `${kind === 'event' ? '' : `${kind} `}${relative}` : `tanggal ${kind}`}
        </p>
      </div>
      <div className="min-w-0">
        <Link href={`/projects/${p.id}`} className="text-[15px] font-semibold leading-snug text-gray-900 break-words after:absolute after:inset-0">
          {projectLabel(p)}
        </Link>
        <p className="mt-0.5 text-[13px] text-gray-500">
          {details}
          {overdue > 0 && <>, <span className={clsx('font-semibold', critical ? 'text-red-700' : 'text-amber-800')}>{overdue} tugas lewat deadline</span></>}
        </p>
        <p className="lg:hidden mt-0.5 text-[13px] text-gray-500">{pic}, {taskText.toLowerCase()}</p>
      </div>
      <p className="hidden lg:block text-sm text-gray-700 break-words">{pic}</p>
      <div className="hidden lg:block">
        <p className={clsx('text-[13px] tabular-nums', total > 0 ? 'text-gray-700' : 'text-gray-500')}>{taskText}</p>
        {total > 0 && (
          <div className="mt-1.5 h-1 rounded-full bg-gray-200" aria-hidden="true">
            <div className="h-1 rounded-full bg-brand-500" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
        )}
      </div>
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={`Edit ${projectLabel(p)}`} className="relative z-10 min-h-[44px] px-2.5 rounded-lg text-sm font-semibold text-brand-600 hover:bg-brand-100">
          Edit
        </button>
      )}
    </li>
  )
}
