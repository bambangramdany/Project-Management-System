'use client'
import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { StatusBadge, CategoryBadge, PitchResultBadge } from '@/components/StatusBadge'
import { STATUS_PIPELINE, EO_STATUS_PIPELINE, PH_STATUS_PIPELINE, STATUS_LABEL, CATEGORY_LABEL, EO_CATEGORIES, PH_CATEGORIES, RECOMMENDATION_ICON, DIVISION_LABEL, PROJECT_SCORE_CRITERIA, KPI_SCORE_LABEL, LOSE_REASON_OPTIONS, CLIENT_BRIEF_TEMPLATES, PROJECT_LOCATIONS } from '@/lib/constants'
import { canScoreProject } from '@/lib/rbac'
import ProjectBonusTab from '@/components/ProjectBonusTab'
import QuotationProjectTab from '@/components/QuotationProjectTab'
import ProjectTimelineTab from '@/components/ProjectTimelineTab'
import VendorShortlistTab from '@/components/VendorShortlistTab'
import ProjectProfitabilityTab from '@/components/ProjectProfitabilityTab'
import Link from 'next/link'
import CategoryPicker, { isCategoryComplete } from '@/components/CategoryPicker'
import TeamMultiPicker from '@/components/TeamMultiPicker'
import { sortProjectTeam } from '@/lib/teamGroups'
import { isLimitedProjectViewer, visibleProjectTabs, canSeeProjectFinance, isCreativeCoordinator } from '@/lib/projectAccess'
import { taxonomyKeyFor, categoryLabel, isInvoiceTask } from '@/lib/taskCategories'
import DialogKeyboard from '@/components/DialogKeyboard'
import { PencilSquareIcon } from '@heroicons/react/24/outline'
import { projectLabel } from '@/lib/projectLabel'
import { picOptions } from '@/lib/projectPic'
import { followEndDate } from '@/lib/followEndDate'

export default function ProjectDetailPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const { id } = useParams()
  const [project, setProject] = useState(null)
  const [team, setTeam] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search)
      return p.get('tab') || 'team'
    }
    return 'team'
  })
  const [isNewProject] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('new') === '1'
    }
    return false
  })
  const [nextStepsDismissed, setNextStepsDismissed] = useState(false)
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [taskForm, setTaskForm] = useState({ title: '', assigneeId: '', priority: 'MEDIUM', openEnded: false, dueDate: '', categoryGroup: '', categoryDetail: '', categoryOther: '' })
  const [saving, setSaving] = useState(false)
  const [openCommentsTaskId, setOpenCommentsTaskId] = useState(null)
  const [comments, setComments] = useState({})
  const [commentText, setCommentText] = useState({})
  const [mentionBox, setMentionBox] = useState(null) // { taskId, query }
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState('')
  const [editingClient, setEditingClient] = useState(false)
  const [clientValue, setClientValue] = useState('')
  const [allClients, setAllClients] = useState([])
  const [editingCategory, setEditingCategory] = useState(false)
  const [categoryValue, setCategoryValue] = useState('')
  const [customCategory, setCustomCategory] = useState('')
  const [editingPic, setEditingPic] = useState(false)
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState(null)
  const [linkedPersonalTasks, setLinkedPersonalTasks] = useState([])
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState(null)
  const [confirmStatusChange, setConfirmStatusChange] = useState(null) // 'FAILED' | 'CANCELED' | null
  const [editingDates, setEditingDates] = useState(false)
  const [datesForm, setDatesForm] = useState({ briefDate: '', submitDate: '', submitDate2: '', startDate: '', endDate: '' })
  const [showRound2, setShowRound2] = useState(false)
  const [projectDates, setProjectDates] = useState([])
  const [showAddDate, setShowAddDate] = useState(false)
  const [newDateForm, setNewDateForm] = useState({ label: '', startDate: '', endDate: '', location: '', notes: '' })
  const [editingDateId, setEditingDateId] = useState(null)
  const [editDateForm, setEditDateForm] = useState({})
  const [picValue, setPicValue] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  const fetchProject = () => {
    fetch(`/api/projects/${id}`).then(r => r.json()).then(data => {
      if (data?.error) {
        setProject(null)
        setLoading(false)
        router.push('/projects')
        return
      }
      setProject(data)
      setLoading(false)
    }).catch(() => {
      setProject(null)
      setLoading(false)
    })
  }

  useEffect(() => {
    if (status === 'authenticated') {
      fetchProject()
      fetch('/api/team').then(r => r.json()).then(setTeam)
      fetch('/api/clients?simple=1').then(r => r.json()).then(setAllClients)
      fetch(`/api/projects/${id}/dates`).then(r => r.ok ? r.json() : []).then(setProjectDates)
      fetch(`/api/projects/${id}/personal-tasks`).then(r => r.ok ? r.json() : []).then(setLinkedPersonalTasks)
    }
  }, [status, id])

  // Akses terbatas (Creative, PO, Produksi, Finance Staff, dll.): lihat saja — lib/projectAccess
  const limited = isLimitedProjectViewer(session?.user)
  const isManager = ['OWNER', 'PROJECT_MANAGER', 'PRODUCER'].includes(session?.user.role)
    || (session?.user.role === 'DIRECTOR' && project?.division === session?.user.divisi)
  // Koordinator Creative (Direktur Creative) di project divisi lain: bagi task & atur anggota Creative saja
  const creativeCoord = !isManager && isCreativeCoordinator(session?.user)
  const canTouchTask = task => isManager || (creativeCoord && task.assignee?.divisi === 'CREATIVE')
  const creativeOnly = users => users.filter(u => u?.divisi === 'CREATIVE')

  async function saveTitle() {
    const value = titleValue.trim()
    if (!value || value === project.name) { setEditingTitle(false); return }
    setSaving(true)
    setProject(p => ({ ...p, name: value }))
    setEditingTitle(false)
    setSaving(false)
    fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: value }),
    }).then(r => { if (!r.ok) fetchProject() })
  }

  async function saveClient() {
    if (!clientValue || clientValue === project.client?.id) { setEditingClient(false); return }
    setSaving(true)
    const clientObj = allClients.find(c => c.id === clientValue)
    setProject(p => ({ ...p, client: clientObj || p.client, clientId: clientValue }))
    setEditingClient(false)
    setSaving(false)
    fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: clientValue }),
    }).then(r => { if (!r.ok) fetchProject() })
  }

  async function saveCategory() {
    const value = (categoryValue === '__CUSTOM__' ? customCategory.trim() : categoryValue)
    if (!value || value === project.category) { setEditingCategory(false); return }
    setSaving(true)
    setProject(p => ({ ...p, category: value }))
    setEditingCategory(false)
    setSaving(false)
    fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: value }),
    }).then(r => { if (!r.ok) fetchProject() })
  }

  async function saveDates() {
    setSaving(true)
    const patch = {
      briefDate: datesForm.briefDate || null,
      startDate: datesForm.startDate || null,
      endDate: datesForm.endDate || null,
    }
    setProject(p => ({
      ...p,
      briefDate: patch.briefDate ? new Date(patch.briefDate).toISOString() : null,
      startDate: patch.startDate ? new Date(patch.startDate).toISOString() : null,
      endDate: patch.endDate ? new Date(patch.endDate).toISOString() : null,
    }))
    setEditingDates(false)
    setSaving(false)
    fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).then(r => { if (!r.ok) fetchProject() })
  }

  async function savePic() {
    if (!picValue || picValue === project.pic?.id) { setEditingPic(false); return }
    setSaving(true)
    const picObj = team.find(u => u.id === picValue)
    setProject(p => ({ ...p, pic: picObj || p.pic }))
    setEditingPic(false)
    setSaving(false)
    fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ picId: picValue }),
    }).then(r => { if (!r.ok) fetchProject() })
  }

  async function updateStatus(newStatus) {
    if (!isManager) return
    setSaving(true)
    setProject(p => ({ ...p, status: newStatus }))
    setSaving(false)
    fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    }).then(r => { if (!r.ok) fetchProject() })
  }

  async function toggleTask(taskId, currentStatus) {
    const newStatus = currentStatus === 'DONE' ? 'TODO' : currentStatus === 'TODO' ? 'IN_PROGRESS' : 'DONE'
    // Optimistic update — update status task langsung
    setProject(p => ({ ...p, tasks: (p.tasks || []).map(t => t.id === taskId ? { ...t, status: newStatus } : t) }))
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
    if (!res.ok) {
      const err = await res.json()
      alert(err.error)
      fetchProject() // rollback
    }
  }

  async function addTask(e) {
    e.preventDefault()
    if (!taskForm.openEnded && !taskForm.dueDate) { alert('Due date wajib diisi untuk task project'); return }
    const currentForm = { ...taskForm }
    const assigneeObj = currentForm.assigneeId
      ? [project.pic, ...(project.members?.map(m => m.user) || [])].find(u => u?.id === currentForm.assigneeId)
      : null
    if (assigneeObj && taxonomyKeyFor(assigneeObj) && !isCategoryComplete(currentForm)) {
      alert('Pilih kategori tugas dulu'); return
    }
    const tempId = 'temp_' + Date.now()
    // Optimistic: tampilkan task & tutup form langsung tanpa tunggu server
    setProject(p => ({
      ...p,
      tasks: [...(p.tasks || []), {
        id: tempId,
        title: currentForm.title,
        assigneeId: currentForm.assigneeId || null,
        assignee: assigneeObj || null,
        categoryGroup: currentForm.categoryGroup || null,
        categoryDetail: currentForm.categoryDetail || null,
        categoryOther: currentForm.categoryOther || null,
        priority: currentForm.priority || 'MEDIUM',
        status: 'TODO',
        openEnded: currentForm.openEnded || false,
        dueDate: currentForm.dueDate ? new Date(currentForm.dueDate) : null,
        dependencies: [],
        _count: { comments: 0 },
      }]
    }))
    setTaskForm({ title: '', assigneeId: '', priority: 'MEDIUM', openEnded: false, dueDate: '', categoryGroup: '', categoryDetail: '', categoryOther: '' })
    setShowTaskForm(false)
    // POST ke server di background
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...currentForm, projectId: id }),
    })
    if (res.ok) {
      const newTask = await res.json()
      // Ganti tempId dengan data real dari server
      setProject(p => ({
        ...p,
        tasks: (p.tasks || []).map(t => t.id === tempId
          ? { ...newTask, assignee: assigneeObj || null, dependencies: [], _count: { comments: 0 } }
          : t)
      }))
    } else {
      // Rollback: hapus task optimistic jika gagal
      setProject(p => ({ ...p, tasks: (p.tasks || []).filter(t => t.id !== tempId) }))
      const err = await res.json().catch(() => ({}))
      alert(err.error || 'Gagal menyimpan task')
    }
  }

  async function deleteTask(taskId) {
    // Optimistic: hapus dari state langsung
    setProject(p => ({ ...p, tasks: (p.tasks || []).filter(t => t.id !== taskId) }))
    setConfirmDeleteTaskId(null)
    await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' })
  }

  async function toggleComments(taskId) {
    if (openCommentsTaskId === taskId) {
      setOpenCommentsTaskId(null)
      return
    }
    setOpenCommentsTaskId(taskId)
    if (!comments[taskId]) {
      const res = await fetch(`/api/tasks/${taskId}/comments`)
      if (res.ok) {
        const data = await res.json()
        setComments(c => ({ ...c, [taskId]: data }))
      }
    }
  }

  async function sendComment(taskId) {
    const content = (commentText[taskId] || '').trim()
    if (!content) return
    const res = await fetch(`/api/tasks/${taskId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    })
    if (res.ok) {
      const newComment = await res.json()
      setComments(c => ({ ...c, [taskId]: [...(c[taskId] || []), newComment] }))
      setCommentText(t => ({ ...t, [taskId]: '' }))
      setMentionBox(null)
      // Update comment count di local state tanpa refetch
      setProject(p => ({
        ...p,
        tasks: (p.tasks || []).map(t => t.id === taskId
          ? { ...t, _count: { ...t._count, comments: (t._count?.comments || 0) + 1 } }
          : t
        )
      }))
    }
  }

  function handleCommentChange(taskId, value) {
    setCommentText(t => ({ ...t, [taskId]: value }))
    const match = value.match(/@(\w*)$/)
    if (match) {
      setMentionBox({ taskId, query: match[1].toLowerCase() })
    } else {
      setMentionBox(null)
    }
  }

  function insertMention(taskId, name) {
    const current = commentText[taskId] || ''
    const replaced = current.replace(/@(\w*)$/, `@${name.replace(/\s+/g, '_')} `)
    setCommentText(t => ({ ...t, [taskId]: replaced }))
    setMentionBox(null)
  }

  // Tambah banyak anggota sekaligus (satu kali simpan)
  async function addMembers(userIds) {
    const currentIds = (project.members || []).map(m => m.user.id)
    const newIds = userIds.filter(uid => uid && !currentIds.includes(uid))
    if (!newIds.length) return
    const newUsers = newIds.map(uid => team.find(u => u.id === uid)).filter(Boolean)
    setProject(p => ({ ...p, members: [...(p.members || []), ...newUsers.map(user => ({ user }))] }))
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberIds: [...currentIds, ...newIds] }),
    })
    if (!res.ok) { fetchProject(); alert('Gagal menambahkan anggota') }
  }

  async function removeMember(userId) {
    // Optimistic update — hapus langsung dari state
    setProject(p => ({ ...p, members: (p.members || []).filter(m => m.user.id !== userId) }))
    const currentIds = (project.members || []).map(m => m.user.id).filter(uid => uid !== userId)
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberIds: currentIds }),
    })
    if (!res.ok) fetchProject() // rollback jika gagal
  }

  if (loading || !project) return <LoadingScreen />

  const doneTasks = project.tasks?.filter(t => t.status === 'DONE').length || 0
  const totalTasks = project.tasks?.length || 0
  const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0

  const divPipeline = project.division === 'PH' ? PH_STATUS_PIPELINE : EO_STATUS_PIPELINE
  const currentStageIndex = divPipeline.indexOf(project.status)

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        <div className="flex items-center gap-2 text-sm">
          <Link href="/projects" className="text-gray-400 hover:text-gray-600">Projects</Link>
          <span className="text-gray-300">/</span>
          <span className="text-gray-600 truncate">{projectLabel(project)}</span>
        </div>

        {/* "Langkah Selanjutnya" banner — muncul setelah buat project baru */}
        {isNewProject && !nextStepsDismissed && project && (
          <div className="rounded-xl border border-green-300 bg-green-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-green-800">Project berhasil dibuat! Langkah selanjutnya:</p>
                <p className="text-sm text-green-700 mt-0.5">Upload file quotation (dibuat di Excel/Google Sheets) ke project ini agar anggaran dan laporan keuangan akurat.</p>
              </div>
              <button aria-label="Tutup" onClick={() => setNextStepsDismissed(true)} className="text-green-700 hover:text-green-600 text-lg leading-none shrink-0">✕</button>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                onClick={() => { setActiveTab('finance'); setNextStepsDismissed(true) }}
                className="text-sm px-4 py-2 rounded-lg bg-green-700 text-white hover:bg-green-800 font-medium">
                Upload Quotation
              </button>
              <button
                onClick={() => { setActiveTab('finance'); setNextStepsDismissed(true) }}
                className="text-sm px-4 py-2 rounded-lg border border-green-300 text-green-700 hover:bg-green-100">
                Tautkan Quotation yang Sudah Ada
              </button>
              <button onClick={() => setNextStepsDismissed(true)}
                className="text-sm px-4 py-2 rounded-lg border border-green-200 text-green-600 hover:bg-green-50">
                Nanti saja
              </button>
            </div>
          </div>
        )}

        {/* Reminder: project lama tanpa quotation sama sekali */}
        {!isNewProject && project && !(project.quotations?.length > 0) && !project.quotationFileUrl &&
         ['ACTIVE','PITCHING','HOLD','WAITING_PITCH_RESULT','PREPARATION'].includes(project.status) &&
         ['OWNER','DIRECTOR','PROJECT_MANAGER','PRODUCER'].includes(session?.user?.role) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2 text-sm text-amber-800 flex-1 min-w-0">
              <span className="shrink-0">⚠</span>
              <div>
                <span>Project ini belum memiliki quotation. Upload filenya dan catat nilai project agar masuk laporan keuangan.</span>
                {project.quotationDeadline && (() => {
                  const diff = Math.ceil((new Date(project.quotationDeadline) - new Date()) / 86400000)
                  return diff < 0
                    ? <span className="block font-semibold text-red-600 mt-0.5">Target pengiriman sudah lewat {Math.abs(diff)} hari!</span>
                    : <span className="block text-amber-600 mt-0.5">{diff} hari lagi target kirim.</span>
                })()}
              </div>
            </div>
            <button onClick={() => setActiveTab('finance')}
              className="shrink-0 text-xs px-3 py-1.5 bg-amber-700 text-white rounded-lg hover:bg-amber-800 font-medium">
              Upload Quotation
            </button>
          </div>
        )}

        {/* Finance: quotation dibuat PM di Excel → catat dari PDF-nya */}
        {project && !(project.quotations || []).some(q => q.status === 'WON') &&
         ['PREPARATION','EVENT_DAY','POST_PRODUCTION','REPORTING','INVOICING','DONE'].includes(project.status) &&
         (['OWNER','FINANCE','FINANCE_STAFF'].includes(session?.user?.role) || (session?.user?.role === 'DIRECTOR' && session?.user?.divisi === 'FINANCE_HRGA')) && (
          <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-brand-900 flex-1 min-w-0">
              Project ini belum punya quotation <strong>WON</strong> di aplikasi, jadi invoice belum bisa dibuat dari sini.
              Kalau PM sudah membuat quotation di Excel, catat dari PDF-nya.
            </p>
            <Link href={`/quotation/from-file?projectId=${id}`}
              className="shrink-0 text-xs px-3 py-1.5 bg-brand-600 text-white rounded-lg hover:bg-brand-700 font-medium">
              Catat quotation dari PDF
            </Link>
          </div>
        )}

        <div className="card p-5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                {editingCategory ? (
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <select
                      autoFocus
                      className="select text-xs py-0.5 px-1.5 w-auto"
                      value={categoryValue}
                      onChange={e => { setCategoryValue(e.target.value); setCustomCategory('') }}
                    >
                      {(project.division === 'PH' ? PH_CATEGORIES : EO_CATEGORIES).map(k => (
                        <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>
                      ))}
                      <option value="__CUSTOM__">+ Kategori lain (custom)…</option>
                    </select>
                    {categoryValue === '__CUSTOM__' && (
                      <input
                        autoFocus
                        className="input text-xs py-0.5 px-1.5 w-36"
                        placeholder="Tulis nama kategori…"
                        value={customCategory}
                        onChange={e => setCustomCategory(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') saveCategory(); if (e.key === 'Escape') setEditingCategory(false) }}
                      />
                    )}
                    <button onClick={saveCategory} className="text-xs text-brand-600 hover:underline">Simpan</button>
                    <button onClick={() => setEditingCategory(false)} className="text-xs text-gray-400 hover:underline">Batal</button>
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <CategoryBadge category={project.category} />
                    {isManager && (
                      <button
                        onClick={() => { setCategoryValue(project.category || ''); setCustomCategory(''); setEditingCategory(true) }}
                        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-brand-600 min-h-[28px] px-1"
                        title="Ganti kategori"
                      >
                        <PencilSquareIcon className="w-4 h-4" aria-hidden="true" />
                        Ganti
                      </button>
                    )}
                  </span>
                )}
                {project.recommendation && (
                  <span className="text-xs text-gray-500">{RECOMMENDATION_ICON[project.recommendation]}</span>
                )}
              </div>
              {editingTitle ? (
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    className="input text-lg font-bold py-1"
                    value={titleValue}
                    onChange={e => setTitleValue(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') saveTitle(); if (e.key === 'Escape') setEditingTitle(false) }}
                  />
                  <button onClick={saveTitle} className="text-xs text-brand-600 hover:underline shrink-0">Simpan</button>
                  <button onClick={() => setEditingTitle(false)} className="text-xs text-gray-400 hover:underline shrink-0">Batal</button>
                </div>
              ) : (
                <h1 className="text-lg font-bold text-gray-900 group flex items-center gap-2">
                  {project.name}
                  {isManager && (
                    <button onClick={() => { setTitleValue(project.name); setEditingTitle(true) }} className="inline-flex items-center gap-1 text-xs font-normal text-gray-500 hover:text-brand-600 min-h-[28px] px-1" title="Edit nama project">
                      <PencilSquareIcon className="w-4 h-4" aria-hidden="true" />
                      Edit nama
                    </button>
                  )}
                </h1>
              )}
              {/* Info baris — view mode */}
              {!editingClient && !editingPic && !editingDates && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-gray-500">
                  <span>Client: <strong>{project.client?.name || '-'}</strong></span>
                  <span>PIC: <strong>{project.pic?.name || '-'}</strong></span>
                  <span>Brief: <strong>{project.briefDate ? new Date(project.briefDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}</strong></span>
                  <span>Submit proposal: <strong>{project.submitDate ? new Date(project.submitDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}</strong>
                    {project.submitDate2 && <> · Round 2: <strong>{new Date(project.submitDate2).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></>}
                  </span>
                  <span>
                    Event: <strong>{project.startDate ? new Date(project.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'}</strong>
                    {project.endDate && project.endDate.slice(0, 10) !== project.startDate?.slice(0, 10) && <> s/d <strong>{new Date(project.endDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</strong></>}
                  </span>
                  {project.budgetTier && <span>Budget: <strong>{project.budgetTier}</strong></span>}
                  {isManager && (
                    <button
                      onClick={() => {
                        setClientValue(project.client?.id || '')
                        setPicValue(project.pic?.id || '')
                        setDatesForm({
                          briefDate: project.briefDate ? project.briefDate.slice(0, 10) : '',
                          submitDate: project.submitDate ? project.submitDate.slice(0, 10) : '',
                          submitDate2: project.submitDate2 ? project.submitDate2.slice(0, 10) : '',
                          startDate: project.startDate ? project.startDate.slice(0, 10) : '',
                          endDate: project.endDate ? project.endDate.slice(0, 10) : '',
                        })
                        setShowRound2(!!project.submitDate2)
                        setEditingClient(true)
                        setEditingPic(true)
                        setEditingDates(true)
                      }}
                      className="inline-flex items-center gap-1 text-gray-500 hover:text-brand-600"
                      title="Edit info"
                    >
                      <PencilSquareIcon className="w-4 h-4" aria-hidden="true" />
                      Edit info
                    </button>
                  )}
                </div>
              )}

              {/* Edit form terpadu — semua field sekaligus */}
              {isManager && (editingClient || editingPic || editingDates) && (
                <div className="mt-3 p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="label">Client</label>
                      <select aria-label="Client" className="select" value={clientValue} onChange={e => setClientValue(e.target.value)}>
                        <option value="">Pilih client</option>
                        {allClients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label">PIC</label>
                      <select aria-label="PIC" className="select" value={picValue} onChange={e => setPicValue(e.target.value)}>
                        <option value="">Belum ada PIC</option>
                        {picOptions(team, project.division, project.pic).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </div>
                    {/* Tgl Brief di baris sendiri; Submit Proposal sebaris; Mulai dan Selesai sebaris. */}
                    <div>
                      <label className="label">Tgl Brief</label>
                      <input aria-label="Tgl Brief" type="date" className="input" value={datesForm.briefDate} onChange={e => setDatesForm(f => ({ ...f, briefDate: e.target.value }))} />
                    </div>
                    <div className="hidden sm:block" aria-hidden="true" />
                    <div>
                      <label className="label">Tgl Submit Proposal {showRound2 ? '(Round 1)' : ''}</label>
                      <input type="date" className="input" value={datesForm.submitDate} onChange={e => setDatesForm(f => ({ ...f, submitDate: e.target.value }))} />
                      {!showRound2 && (
                        <button type="button" onClick={() => setShowRound2(true)} className="text-xs text-brand-700 underline mt-1">+ Ada second round</button>
                      )}
                    </div>
                    {!showRound2 && <div className="hidden sm:block" aria-hidden="true" />}
                    {showRound2 && (
                      <div>
                        <label className="label">Tgl Submit Proposal (Round 2)</label>
                        <input aria-label="Tgl Submit Proposal (Round 2)" type="date" className="input" value={datesForm.submitDate2} onChange={e => setDatesForm(f => ({ ...f, submitDate2: e.target.value }))} />
                        <button type="button" onClick={() => { setShowRound2(false); setDatesForm(f => ({ ...f, submitDate2: '' })) }} className="text-xs text-gray-500 underline mt-1">hapus round 2</button>
                      </div>
                    )}
                    <div className="sm:col-span-2 grid grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className="label">Tgl Event / Mulai</label>
                        <input aria-label="Tgl Event / Mulai" type="date" className="input disabled:bg-gray-100 disabled:text-gray-500" disabled={projectDates.length > 0} value={projectDates.length > 0 ? (project.startDate?.slice(0, 10) || '') : datesForm.startDate} onChange={e => setDatesForm(f => ({ ...f, startDate: e.target.value, endDate: followEndDate(f.startDate, e.target.value, f.endDate) }))} />
                      </div>
                      <div className="min-w-0">
                        <label className="label">Tgl Selesai (opsional)</label>
                        <input aria-label="Tgl Selesai (opsional)" type="date" className="input disabled:bg-gray-100 disabled:text-gray-500" disabled={projectDates.length > 0} min={datesForm.startDate || undefined} value={projectDates.length > 0 ? (project.endDate?.slice(0, 10) || '') : datesForm.endDate} onChange={e => setDatesForm(f => ({ ...f, endDate: e.target.value }))} />
                      </div>
                    </div>
                    {projectDates.length > 0 && (
                      <p className="sm:col-span-2 -mt-1 text-xs text-gray-500">
                        Tanggal event mengikuti Tanggal Pelaksanaan di bawah. Ubah di sana.
                      </p>
                    )}
                    {projectDates.length === 0 && !showAddDate && (
                      <div className="sm:col-span-2 -mt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddDate(true)
                            setTimeout(() => document.getElementById('jadwal-pelaksanaan')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
                          }}
                          className="text-xs text-brand-700 underline"
                        >
                          Ada beberapa jadwal atau kota? Tambah jadwal pelaksanaan
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={async () => {
                        setSaving(true)
                        const tasks = []
                        if (clientValue !== (project.client?.id || '')) tasks.push(fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: clientValue || null }) }))
                        if (picValue !== (project.pic?.id || '')) tasks.push(fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ picId: picValue || null }) }))
                        const dateKeys = ['briefDate', 'submitDate', 'submitDate2', 'startDate', 'endDate']
                        const dateChanged = dateKeys.some(k => datesForm[k] !== (project[k]?.slice(0, 10) || ''))
                        if (dateChanged) tasks.push(fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(dateKeys.map(k => [k, datesForm[k] || null]))) }))
                        await Promise.all(tasks)
                        setEditingClient(false); setEditingPic(false); setEditingDates(false)
                        setSaving(false)
                        fetchProject()
                      }}
                      disabled={saving}
                      className="btn-primary flex-1"
                    >
                      {saving ? 'Menyimpan...' : 'Simpan'}
                    </button>
                    <button
                      onClick={() => { setEditingClient(false); setEditingPic(false); setEditingDates(false) }}
                      className="btn-secondary"
                    >Batal</button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <PitchResultBadge result={project.pitchResult} />
              <StatusBadge status={project.status} />
            </div>
          </div>

          {totalTasks > 0 && (
            <div className="mt-4">
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>Task Progress</span>
                <span>{doneTasks}/{totalTasks} selesai ({progress}%)</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-1.5">
                <div className="bg-brand-500 h-1.5 rounded-full transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}

          {isManager && !['FAILED', 'CANCELED'].includes(project.status) && (
            <div className="mt-4 pt-4 border-t border-gray-100">
              <p className="text-xs text-gray-500 mb-2">Pindah stage:</p>
              <div className="flex flex-wrap gap-2">
                {divPipeline.filter(s => !['FAILED', 'CANCELED'].includes(s)).map((s, i) => (
                  <button
                    key={s}
                    onClick={() => updateStatus(s)}
                    disabled={saving || s === project.status}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all active:scale-95 ${
                      s === project.status
                        ? 'bg-brand-600 text-white shadow-sm'
                        : i < currentStageIndex
                        ? 'bg-green-50 text-green-600 hover:bg-green-100'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {STATUS_LABEL[s]}
                  </button>
                ))}
                <span className="self-center text-gray-300 select-none">|</span>
                <span className="self-center text-xs text-gray-400 font-medium">Tutup:</span>
                <button onClick={() => setConfirmStatusChange('FAILED')} disabled={saving} className="px-3 py-1 rounded-full text-xs font-medium bg-red-50 text-red-500 hover:bg-red-100 border border-red-100">Failed</button>
                <button onClick={() => setConfirmStatusChange('CANCELED')} disabled={saving} className="px-3 py-1 rounded-full text-xs font-medium bg-gray-50 text-gray-400 hover:bg-gray-100 border border-gray-200">Canceled</button>
              </div>
            </div>
          )}

          {/* Recover project yang salah di-Failed/Canceled */}
          {isManager && ['FAILED', 'CANCELED'].includes(project.status) && (
            <div className="mt-4 pt-4 border-t border-gray-100">
              <p className="text-xs text-gray-400 mb-2">Project ini ditutup sebagai <span className="font-semibold text-red-600">{project.status === 'FAILED' ? 'Failed' : 'Canceled'}</span>. Jika salah, pulihkan ke stage yang sesuai:</p>
              <div className="flex flex-wrap gap-2">
                {divPipeline.filter(s => !['FAILED', 'CANCELED'].includes(s)).map(s => (
                  <button
                    key={s}
                    onClick={() => updateStatus(s)}
                    disabled={saving}
                    className="px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-100 transition-all active:scale-95"
                  >
                    Pulihkan ke: {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Dialog konfirmasi Failed / Canceled */}
          {confirmStatusChange && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onClick={() => setConfirmStatusChange(null)}>
              <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full space-y-4" onClick={e => e.stopPropagation()}>
                <DialogKeyboard onClose={() => setConfirmStatusChange(null)} />
                <p className="font-semibold text-gray-800">
                  {confirmStatusChange === 'FAILED' ? '⚠ Tandai project sebagai Failed?' : '⚠ Batalkan project ini?'}
                </p>
                <p className="text-sm text-gray-500">
                  {confirmStatusChange === 'FAILED'
                    ? 'Project akan ditutup sebagai "Failed". Kamu masih bisa memulihkannya jika salah.'
                    : 'Project akan ditutup sebagai "Canceled". Kamu masih bisa memulihkannya jika salah.'}
                </p>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setConfirmStatusChange(null)} className="px-4 py-2 text-sm rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200">Batal</button>
                  <button
                    onClick={() => { updateStatus(confirmStatusChange); setConfirmStatusChange(null) }}
                    className={`px-4 py-2 text-sm rounded-xl text-white font-medium ${confirmStatusChange === 'FAILED' ? 'bg-red-600 hover:bg-red-700' : 'bg-gray-600 hover:bg-gray-700'}`}
                  >
                    {confirmStatusChange === 'FAILED' ? 'Ya, tandai Failed' : 'Ya, batalkan project'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Tanggal Pelaksanaan (multi-date): hanya tampil kalau sudah ada isinya atau sedang ditambah.
            Tambah lewat link di form "Edit info". Kalender memakai jadwal ini menggantikan Tgl Mulai–Selesai. */}
        {(projectDates.length > 0 || showAddDate) && (
        <div id="jadwal-pelaksanaan" className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-gray-800">Tanggal Pelaksanaan</h3>
              <p className="text-xs text-gray-500">Jadwal per kota atau per hari. Kalender memakai jadwal ini.</p>
            </div>
            {isManager && (
              <button onClick={() => setShowAddDate(v => !v)} className="text-xs text-brand-600 hover:text-brand-700 font-medium">
                {showAddDate ? 'Batal' : '+ Tambah Tanggal'}
              </button>
            )}
          </div>

          <div className="space-y-2">
            {projectDates.map(pd => (
              <div key={pd.id} className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5">
                {editingDateId === pd.id ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="label">Label/Nama</label>
                        <input aria-label="Label/Nama" className="input text-sm" placeholder="cth. Jakarta, Day 1" value={editDateForm.label || ''} onChange={e => setEditDateForm(f => ({ ...f, label: e.target.value }))} />
                      </div>
                      <div>
                        <label className="label">Lokasi</label>
                        <select aria-label="Lokasi" className="select text-sm" value={editDateForm.location || ''} onChange={e => setEditDateForm(f => ({ ...f, location: e.target.value }))}>
                          <option value="">Pilih kota</option>
                          {PROJECT_LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
                          <option value="__other">Lainnya (ketik manual)</option>
                        </select>
                        {editDateForm.location === '__other' && (
                          <input className="input text-sm mt-1" placeholder="Nama kota/lokasi" value={editDateForm.locationCustom || ''} onChange={e => setEditDateForm(f => ({ ...f, locationCustom: e.target.value }))} />
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="label">Tanggal Mulai</label>
                        <input aria-label="Tanggal Mulai" type="date" className="input text-sm" value={editDateForm.startDate || ''} onChange={e => setEditDateForm(f => ({ ...f, startDate: e.target.value, endDate: followEndDate(f.startDate, e.target.value, f.endDate) }))} />
                      </div>
                      <div>
                        <label className="label">Tanggal Selesai</label>
                        <input aria-label="Tanggal Selesai" type="date" className="input text-sm" min={editDateForm.startDate || undefined} value={editDateForm.endDate || ''} onChange={e => setEditDateForm(f => ({ ...f, endDate: e.target.value }))} />
                      </div>
                    </div>
                    <div>
                      <label className="label">Catatan</label>
                      <input aria-label="Catatan" className="input text-sm" placeholder="opsional" value={editDateForm.notes || ''} onChange={e => setEditDateForm(f => ({ ...f, notes: e.target.value }))} />
                    </div>
                    <div className="flex gap-2">
                      <button className="btn-primary text-xs py-1.5 px-3" onClick={async () => {
                        const loc = editDateForm.location === '__other' ? (editDateForm.locationCustom || '') : (editDateForm.location || '')
                        const res = await fetch(`/api/projects/${id}/dates/${pd.id}`, {
                          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ label: editDateForm.label, startDate: editDateForm.startDate, endDate: editDateForm.endDate || null, location: loc, notes: editDateForm.notes }),
                        })
                        if (res.ok) {
                          const updated = await res.json()
                          setProjectDates(prev => prev.map(d => d.id === pd.id ? updated : d))
                          fetchProject()
                          setEditingDateId(null)
                        }
                      }}>Simpan</button>
                      <button className="btn-secondary text-xs py-1.5 px-3" onClick={() => setEditingDateId(null)}>Batal</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {pd.label && <span className="text-xs font-semibold text-gray-700">{pd.label}</span>}
                        {pd.location && <span className="text-xs bg-brand-50 text-brand-600 px-2 py-0.5 rounded-full font-medium">{pd.location}</span>}
                      </div>
                      <p className="text-xs text-gray-600 mt-0.5">
                        {new Date(pd.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                        {pd.endDate && pd.endDate !== pd.startDate && (
                          <> – {new Date(pd.endDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</>
                        )}
                      </p>
                      {pd.notes && <p className="text-xs text-gray-400 mt-0.5">{pd.notes}</p>}
                    </div>
                    {isManager && (
                      <div className="flex gap-1 shrink-0">
                        <button className="text-xs text-gray-400 hover:text-brand-600 px-1.5 py-0.5 rounded hover:bg-brand-50" onClick={() => {
                          setEditingDateId(pd.id)
                          setEditDateForm({ label: pd.label || '', startDate: pd.startDate?.slice(0,10) || '', endDate: pd.endDate?.slice(0,10) || '', location: pd.location || '', notes: pd.notes || '' })
                        }}>Edit</button>
                        <button className="text-xs text-red-600 hover:text-red-600 px-1.5 py-0.5 rounded hover:bg-red-50" onClick={async () => {
                          if (!confirm('Hapus tanggal ini?')) return
                          const res = await fetch(`/api/projects/${id}/dates/${pd.id}`, { method: 'DELETE' })
                          if (res.ok) { setProjectDates(prev => prev.filter(d => d.id !== pd.id)); fetchProject() }
                        }}>Hapus</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {showAddDate && (
            <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3 space-y-2">
              <p className="text-xs font-semibold text-brand-700">Tanggal Baru</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Label/Nama</label>
                  <input aria-label="Label/Nama" className="input text-sm" placeholder="cth. Jakarta, Day 1" value={newDateForm.label} onChange={e => setNewDateForm(f => ({ ...f, label: e.target.value }))} />
                </div>
                <div>
                  <label className="label">Lokasi</label>
                  <select aria-label="Lokasi" className="select text-sm" value={newDateForm.location} onChange={e => setNewDateForm(f => ({ ...f, location: e.target.value }))}>
                    <option value="">Pilih kota</option>
                    {PROJECT_LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
                    <option value="__other">Lainnya (ketik manual)</option>
                  </select>
                  {newDateForm.location === '__other' && (
                    <input className="input text-sm mt-1" placeholder="Nama kota/lokasi" value={newDateForm.locationCustom || ''} onChange={e => setNewDateForm(f => ({ ...f, locationCustom: e.target.value }))} />
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Tanggal Mulai *</label>
                  <input aria-label="Tanggal Mulai" type="date" className="input text-sm" value={newDateForm.startDate} onChange={e => setNewDateForm(f => ({ ...f, startDate: e.target.value, endDate: followEndDate(f.startDate, e.target.value, f.endDate) }))} />
                </div>
                <div>
                  <label className="label">Tanggal Selesai</label>
                  <input aria-label="Tanggal Selesai" type="date" className="input text-sm" min={newDateForm.startDate || undefined} value={newDateForm.endDate} onChange={e => setNewDateForm(f => ({ ...f, endDate: e.target.value }))} />
                </div>
              </div>
              <div>
                <label className="label">Catatan</label>
                <input aria-label="Catatan" className="input text-sm" placeholder="opsional" value={newDateForm.notes} onChange={e => setNewDateForm(f => ({ ...f, notes: e.target.value }))} />
              </div>
              <div className="flex gap-2 pt-1">
                <button className="btn-primary text-xs py-1.5 px-3" disabled={!newDateForm.startDate} onClick={async () => {
                  const loc = newDateForm.location === '__other' ? (newDateForm.locationCustom || '') : (newDateForm.location || '')
                  const res = await fetch(`/api/projects/${id}/dates`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ label: newDateForm.label, startDate: newDateForm.startDate, endDate: newDateForm.endDate || null, location: loc, notes: newDateForm.notes }),
                  })
                  if (res.ok) {
                    const created = await res.json()
                    setProjectDates(prev => [...prev, created])
                    fetchProject()
                    setNewDateForm({ label: '', startDate: '', endDate: '', location: '', notes: '' })
                    setShowAddDate(false)
                  }
                }}>+ Simpan</button>
                <button className="btn-secondary text-xs py-1.5 px-3" onClick={() => setShowAddDate(false)}>Batal</button>
              </div>
            </div>
          )}
        </div>
        )}

        <div className="flex gap-1 border-b border-gray-200 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-hide">
          {[...visibleProjectTabs(session?.user), ...(!limited && canScoreProject(session?.user, project) ? ['bonus'] : [])].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-all whitespace-nowrap shrink-0 ${
                activeTab === tab ? 'border-brand-500 text-brand-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-200'
              }`}
            >
              {tab === 'team' ? `Tim (${(project.members?.length || 0) + (project.pic ? 1 : 0)})` : tab === 'tasks' ? `Tasks (${totalTasks})` : tab === 'timeline' ? 'MoM & Timeline' : tab === 'vendors' ? 'Vendor AVL' : tab === 'ringkasan' ? 'Ringkasan' : tab === 'finance' ? 'Finance' : tab === 'bonus' ? 'Penilaian Tim' : tab}
            </button>
          ))}
        </div>

        {/* TAB: Tasks */}
        {activeTab === 'tasks' && (
          <div className="space-y-2">
            {project.tasks?.map(task => (
              <div key={task.id} className={`card px-4 py-3 ${task.status === 'BLOCKED' ? 'opacity-60' : ''}`}>
              <div className="flex items-start gap-3 hover:shadow-sm transition-all duration-200">
                <button
                  onClick={() => { if (!limited && canTouchTask(task)) toggleTask(task.id, task.status) }}
                  className={`mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all active:scale-90 ${
                    task.status === 'DONE' ? 'bg-green-500 border-green-500' :
                    task.status === 'IN_PROGRESS' ? 'border-brand-500' :
                    task.status === 'BLOCKED' ? 'border-gray-300 cursor-not-allowed' :
                    'border-gray-300 hover:border-brand-400'
                  }`}
                  disabled={task.status === 'BLOCKED' || limited || !canTouchTask(task)}
                >
                  {task.status === 'DONE' && <span className="text-white text-xs">✓</span>}
                  {task.status === 'IN_PROGRESS' && <span className="w-2 h-2 bg-brand-500 rounded-full" />}
                  {task.status === 'BLOCKED' && <span className="text-gray-500 text-xs">Terblokir</span>}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${task.status === 'DONE' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                    {task.title}
                  </p>
                  <div className="flex flex-wrap gap-2 mt-0.5">
                    {task.assignee && <span className="text-xs text-gray-400">{task.assignee.name}</span>}
                    {categoryLabel(task) && <span className="text-xs bg-brand-50 text-brand-700 border border-brand-100 px-1.5 py-0.5 rounded-full">{categoryLabel(task)}</span>}
                    {task.dueDate && !task.openEnded && (
                      <span className="text-xs text-gray-400">{new Date(task.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span>
                    )}
                    {task.openEnded && <span className="text-xs text-blue-600">Open-ended</span>}
                    {task.status === 'BLOCKED' && (
                      <span className="text-xs text-amber-500">
                        Tunggu: {task.dependencies?.map(d => d.requiredTask.title).join(', ')}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                    task.priority === 'URGENT' ? 'bg-red-100 text-red-600' :
                    task.priority === 'HIGH' ? 'bg-brand-100 text-brand-600' :
                    'bg-gray-100 text-gray-500'
                  }`}>{task.priority}</span>
                  {canTouchTask(task) && (
                    confirmDeleteTaskId === task.id ? (
                      <span className="inline-flex items-center gap-1">
                        <button onClick={() => deleteTask(task.id)} className="text-xs px-1.5 py-0.5 rounded bg-red-600 text-white">Hapus</button>
                        <button onClick={() => setConfirmDeleteTaskId(null)} className="text-xs text-gray-400 hover:underline">Batal</button>
                      </span>
                    ) : (
                      <button aria-label="Hapus" onClick={() => setConfirmDeleteTaskId(task.id)} className="text-gray-300 hover:text-red-400 text-xs">✕</button>
                    )
                  )}
                </div>
              </div>

              <div className="mt-2 pl-8">
                <button onClick={() => toggleComments(task.id)} className="text-xs text-gray-400 hover:text-brand-500">
                  {openCommentsTaskId === task.id ? 'Tutup diskusi' : `Diskusi${task._count?.comments ? ` (${task._count.comments})` : ''}`}
                </button>

                {openCommentsTaskId === task.id && (
                  <div className="mt-2 space-y-2">
                    {(comments[task.id] || []).map(c => (
                      <div key={c.id} className="bg-gray-50 rounded-lg px-3 py-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-gray-700">{c.author?.name}</span>
                          <span className="text-xs text-gray-400">{new Date(c.createdAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{c.content}</p>
                      </div>
                    ))}
                    {(comments[task.id]?.length === 0 || !comments[task.id]) && (comments[task.id]?.length === 0) && (
                      <p className="text-xs text-gray-400">Belum ada diskusi.</p>
                    )}

                    <div className="relative">
                      <div className="flex gap-2">
                        <input
                          className="input text-sm"
                          placeholder="Tulis komentar... ketik @ untuk tag anggota"
                          value={commentText[task.id] || ''}
                          onChange={e => handleCommentChange(task.id, e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter' && !mentionBox) sendComment(task.id) }}
                        />
                        <button onClick={() => sendComment(task.id)} className="btn-primary text-sm shrink-0">Kirim</button>
                      </div>
                      {mentionBox?.taskId === task.id && (
                        <div className="absolute z-10 bg-white border border-gray-200 rounded-lg shadow-md mt-1 w-48 max-h-40 overflow-y-auto">
                          {[project.pic, ...(project.members?.map(m => m.user) || [])]
                            .filter(Boolean)
                            .filter(u => u.name.toLowerCase().includes(mentionBox.query))
                            .map(u => (
                              <button
                                key={u.id}
                                onClick={() => insertMention(task.id, u.name)}
                                className="block w-full text-left px-3 py-1.5 text-sm hover:bg-brand-50 text-gray-700"
                              >
                                {u.name}
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              </div>
            ))}

            {linkedPersonalTasks.length > 0 && (
              <div className="mt-2 space-y-1">
                <p className="text-xs font-semibold text-gray-400 px-1">Tugas Personal Tim</p>
                {linkedPersonalTasks.map(pt => {
                  const overdue = pt.dueDate && new Date(pt.dueDate) < new Date() && pt.status !== 'DONE'
                  const fmtD = d => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
                  return (
                    <div key={pt.id} className="card px-4 py-2.5 flex items-start gap-3">
                      <div className={`mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${pt.status === 'DONE' ? 'bg-green-500 border-green-500' : 'border-gray-300'}`}>
                        {pt.status === 'DONE' && <span className="text-white text-xs">✓</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm ${pt.status === 'DONE' ? 'line-through text-gray-400' : 'text-gray-800'}`}>{pt.title}</p>
                        <div className="flex flex-wrap gap-2 mt-0.5">
                          <span className="text-xs text-brand-500">{pt.user?.name}</span>
                          {isInvoiceTask(pt) && <span className="text-xs bg-brand-50 text-brand-700 border border-brand-100 px-1.5 py-0.5 rounded-full">Invoicing{pt.status === 'DONE' && pt.completedAt ? ` · selesai ${fmtD(pt.completedAt)}` : ''}</span>}
                          {categoryLabel(pt) && <span className="text-xs bg-brand-50 text-brand-700 border border-brand-100 px-1.5 py-0.5 rounded-full">{categoryLabel(pt)}</span>}
                          {pt.timing && <span className="text-xs bg-orange-50 text-orange-500 border border-orange-100 px-1.5 py-0.5 rounded-full">{{'daily':'Harian','weekly':'Mingguan','monthly':'Bulanan'}[pt.timing] || pt.timing}</span>}
                          {pt.dueDate && <span className={`text-xs ${overdue ? 'text-red-500 font-medium' : 'text-gray-400'}`}>{overdue ? '⚠ Terlambat · ' : ''}{fmtD(pt.dueDate)}</span>}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {(isManager || creativeCoord) && !showTaskForm && (
              <button onClick={() => setShowTaskForm(true)} className="w-full card px-4 py-3 text-sm text-gray-400 hover:text-brand-500 text-left hover:bg-brand-50 transition-colors">
                + Tambah task...
              </button>
            )}

            {showTaskForm && (
              <form onSubmit={addTask} className="card p-4 space-y-3">
                <div>
                  <label className="label">Nama Task *</label>
                  <input aria-label="Nama Task" className="input" value={taskForm.title} onChange={e => setTaskForm(f => ({...f, title: e.target.value}))} required placeholder="Deskripsi task..." autoFocus />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Assignee</label>
                    <select aria-label="Assignee" className="select" value={taskForm.assigneeId} onChange={e => setTaskForm(f => ({...f, assigneeId: e.target.value, categoryGroup: '', categoryDetail: '', categoryOther: ''}))}>
                      <option value="">Pilih anggota</option>
                      {(creativeCoord ? creativeOnly : x => x)([project.pic, ...(project.members?.map(m => m.user) || [])].filter(Boolean)).map(u => (
                        <option key={u.id} value={u.id}>{u.name}</option>
                      ))}
                    </select>
                    {creativeCoord && (
                      <p className="text-xs text-gray-500 mt-1">Sebagai Koordinator Creative, kamu bisa memberi task ke anggota Creative di tab Tim. Belum ada? Tambahkan dulu di tab Tim.</p>
                    )}
                  </div>
                  <div>
                    <label className="label">Prioritas</label>
                    <select aria-label="Prioritas" className="select" value={taskForm.priority} onChange={e => setTaskForm(f => ({...f, priority: e.target.value}))}>
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </div>
                </div>
                {(() => {
                  const a = taskForm.assigneeId ? [project.pic, ...(project.members?.map(m => m.user) || [])].find(u => u?.id === taskForm.assigneeId) : null
                  if (!a) return null
                  const key = taxonomyKeyFor(a)
                  if (!key) return <p className="text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2">Finance &amp; HRGA tidak perlu mengisi kategori.</p>
                  return (
                    <CategoryPicker taxonomyKey={key} title="Kategori tugas · wajib"
                      value={taskForm}
                      onChange={v => setTaskForm(f => ({ ...f, ...v }))} />
                  )
                })()}
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="label">Deadline {!taskForm.openEnded && <span className="text-red-500">*</span>}</label>
                    <input type="date" className="input" value={taskForm.dueDate} onChange={e => setTaskForm(f => ({...f, dueDate: e.target.value}))} disabled={taskForm.openEnded} />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-gray-600 mt-5 cursor-pointer">
                    <input type="checkbox" checked={taskForm.openEnded} onChange={e => setTaskForm(f => ({...f, openEnded: e.target.checked}))} className="rounded" />
                    Open-ended
                  </label>
                </div>
                <div className="flex gap-2">
                  <button type="submit" className="btn-primary">Simpan Task</button>
                  <button type="button" onClick={() => setShowTaskForm(false)} className="btn-secondary">Batal</button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TAB: Finance (Quotation + Profitabilitas) */}
        {activeTab === 'finance' && (
          <div className="space-y-4">
            <CatatNilaiFinalCard
              project={project}
              canEdit={isManager || ['OWNER','FINANCE','DIRECTOR'].includes(session?.user?.role)}
              canView={canSeeProjectFinance(session?.user)}
              fetchProject={fetchProject}
            />
            <QuotationInvoiceInfoSection
              project={project}
              isManager={isManager}
              canFinance={['OWNER','FINANCE','DIRECTOR'].includes(session?.user?.role)}
              fetchProject={fetchProject}
            />
            <QuotationProjectTab
              project={project}
              session={session}
              onProjectUpdated={fetchProject}
            />
            {isManager && (
              <ProjectProfitabilityTab project={project} />
            )}
          </div>
        )}

        {/* TAB: Team */}
        {activeTab === 'team' && (
          <div className="space-y-2">
            {project.pic && (
              <div className="card px-4 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-bold text-sm shrink-0">
                  {project.pic.name[0]}
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900">{project.pic.name}</p>
                  <p className="text-xs text-gray-500">{project.pic.jobTitle || project.pic.role}</p>
                </div>
                <span className="ml-auto text-xs font-medium bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full">PIC</span>
              </div>
            )}

            {sortProjectTeam((project.members || []).map(m => m.user)).map(user => (
              <div key={user.id} className="card px-4 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 font-bold text-sm shrink-0">
                  {user.name[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{user.name}</p>
                  <p className="text-xs text-gray-500">{user.jobTitle || user.role} · {user.divisi}</p>
                </div>
                {(isManager || (creativeCoord && user.divisi === 'CREATIVE')) && (
                  confirmRemoveMemberId === user.id ? (
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <button onClick={() => { removeMember(user.id); setConfirmRemoveMemberId(null) }} className="text-xs px-1.5 py-0.5 rounded bg-red-600 text-white">Ya</button>
                      <button onClick={() => setConfirmRemoveMemberId(null)} className="text-xs text-gray-400 hover:underline">Batal</button>
                    </span>
                  ) : (
                    <button aria-label="Hapus" onClick={() => setConfirmRemoveMemberId(user.id)} className="text-gray-300 hover:text-red-400 text-xs shrink-0">✕</button>
                  )
                )}
              </div>
            ))}

            {!project.pic && project.members?.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-8">Belum ada anggota tim</p>
            )}

            {(isManager || creativeCoord) && (
              <TeamMultiPicker
                team={creativeCoord ? creativeOnly(team) : team}
                excludeIds={[project.pic?.id, ...(project.members || []).map(m => m.user.id)].filter(Boolean)}
                onAdd={addMembers}
              />
            )}
          </div>
        )}

        {/* TAB: Ringkasan (Info + Aktivitas) */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-4">
            <div className="card p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <InfoRow label="Client" value={project.client?.name} />
                <InfoRow label="Industri" value={project.client?.industry} />
                <InfoRow label="PIC" value={project.pic?.name} />
                <InfoRow label="Kategori" value={CATEGORY_LABEL[project.category]} />
                <InfoRow label="Budget Tier" value={project.budgetTier} />
                <InfoRow label="Kompleksitas" value={project.eventComplexity} />
                <InfoRow label="Tanggal Brief" value={project.briefDate ? new Date(project.briefDate).toLocaleDateString('id-ID') : null} />
                <InfoRow label={project.submitDate2 ? 'Submit Proposal (Round 1)' : 'Tanggal Submit Proposal'} value={project.submitDate ? new Date(project.submitDate).toLocaleDateString('id-ID') : null} />
                {project.submitDate2 && <InfoRow label="Submit Proposal (Round 2)" value={new Date(project.submitDate2).toLocaleDateString('id-ID')} />}
                <InfoRow label="Durasi Pitch" value={project.pitchDuration ? `${project.pitchDuration} hari` : null} />
                <InfoRow label="Tanggal Event" value={project.startDate ? new Date(project.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : null} />
                <InfoRow label="Tanggal Selesai" value={project.endDate ? new Date(project.endDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : null} />
                <InfoRow label="Durasi" value={project.projectDuration ? `${project.projectDuration} hari` : null} />
                <InfoRow label="Hari Loading / GR" value={project.loadInDays ? `${project.loadInDays} hari` : null} />
                <InfoRow label="Divisi" value={DIVISION_LABEL[project.division] || project.division} />
                <InfoRow label="Pitch Status" value={project.pitchStatus?.replace('_', ' ')} />
                <InfoRow label="Hasil Pitch" value={project.pitchResult?.replace('_', ' ')} />
                <InfoRow label="Alasan Menang/Kalah" value={project.wonLossReason} />
                {project.vendorWinner && <InfoRow label="Vendor Pemenang" value={project.vendorWinner} />}
              </div>
              {project.notes && (
                <div className="pt-4 border-t border-gray-100">
                  <p className="text-xs text-gray-500 mb-1">Catatan</p>
                  <p className="text-sm text-gray-700">{project.notes}</p>
                </div>
              )}
              <EvaluationNote project={project} setProject={setProject} isManager={isManager} />
            </div>

            <ClientBriefSection project={project} setProject={setProject} isManager={isManager} fetchProject={fetchProject} />

            <ActivitySection projectId={id} />
          </div>
        )}

        {/* TAB: Bonus scoring */}
        {activeTab === 'bonus' && (
          <ProjectBonusTab project={project} session={session} />
        )}

        {activeTab === 'timeline' && (
          <ProjectTimelineTab project={project} session={session} team={team} onProjectUpdated={fetchProject} />
        )}

        {activeTab === 'vendors' && (
          <VendorShortlistTab project={project} readOnly={limited} />
        )}


      </main>
    </div>
  )
}

function ActivitySection({ projectId }) {
  const [activity, setActivity] = useState([])
  const [loaded, setLoaded] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !loaded) {
          fetch(`/api/projects/${projectId}/activity`)
            .then(r => r.ok ? r.json() : [])
            .then(data => { setActivity(Array.isArray(data) ? data : []); setLoaded(true) })
          observer.disconnect()
        }
      },
      { rootMargin: '200px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [projectId, loaded])

  return (
    <div ref={ref} className="card divide-y divide-gray-50">
      <div className="px-4 py-3">
        <p className="text-sm font-semibold text-gray-700">Aktivitas Project</p>
      </div>
      {!loaded && <p className="text-sm text-gray-400 text-center py-8">Memuat...</p>}
      {loaded && activity.length === 0 && (
        <p className="text-sm text-gray-400 text-center py-8">Belum ada aktivitas tercatat</p>
      )}
      {activity.map(log => (
        <div key={log.id} className="px-4 py-3">
          <p className="text-sm text-gray-800">{log.summary}</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {new Date(log.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
      ))}
    </div>
  )
}

function ClientBriefSection({ project, isManager, fetchProject }) {
  const [rows, setRows] = useState(project.briefItems?.length ? project.briefItems.map(b => ({ question: b.question, answer: b.answer || '' })) : [])
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setRows(project.briefItems?.length ? project.briefItems.map(b => ({ question: b.question, answer: b.answer || '' })) : [])
  }, [project.briefItems])

  function loadTemplate() {
    const template = CLIENT_BRIEF_TEMPLATES[project.division] || CLIENT_BRIEF_TEMPLATES.EVENT
    setRows(template.map(q => ({ question: q, answer: '' })))
    setEditing(true)
  }

  function addRow() {
    setRows(r => [...r, { question: '', answer: '' }])
  }

  function removeRow(i) {
    setRows(r => r.filter((_, idx) => idx !== i))
  }

  function updateRow(i, field, value) {
    setRows(r => r.map((row, idx) => idx === i ? { ...row, [field]: value } : row))
  }

  async function save() {
    setSaving(true)
    const items = rows.filter(r => r.question.trim() !== '')
    await fetch(`/api/projects/${project.id}/brief`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    })
    setSaving(false)
    setEditing(false)
    fetchProject()
  }

  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p className="text-sm font-bold text-gray-900">Brief Klien</p>
          <p className="text-xs text-gray-500">Dokumentasi kebutuhan klien, bisa ditambah/hapus barisnya sesuai kebutuhan project.</p>
        </div>
        {isManager && !editing && (
          <div className="flex items-center gap-2">
            {rows.length === 0 && (
              <button onClick={loadTemplate} className="text-xs text-brand-600 hover:underline font-medium">Pakai template {project.division === 'PH' ? 'Production House' : 'Event Organizer'}</button>
            )}
            <button onClick={() => setEditing(true)} className="text-xs text-brand-600 hover:underline font-medium">{rows.length === 0 ? 'Buat manual' : 'Edit'}</button>
          </div>
        )}
      </div>

      {rows.length === 0 && !editing && (
        <p className="text-sm text-gray-400">Belum ada brief klien untuk project ini.</p>
      )}

      {!editing && rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="border border-gray-100 rounded-lg p-2.5">
              <p className="text-xs font-semibold text-gray-700">{i + 1}. {r.question}</p>
              <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{r.answer || <span className="text-gray-300">belum diisi</span>}</p>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="space-y-2">
          {rows.length === 0 && (
            <div className="flex items-center gap-2 mb-2">
              <button onClick={loadTemplate} className="text-xs text-brand-600 hover:underline font-medium">Pakai template {project.division === 'PH' ? 'Production House' : 'Event Organizer'}</button>
            </div>
          )}
          {rows.map((r, i) => (
            <div key={i} className="border border-gray-100 rounded-lg p-2.5 space-y-2">
              <div className="flex items-start gap-2">
                <span className="text-xs text-gray-400 mt-2 shrink-0">{i + 1}.</span>
                <textarea
                  className="input text-xs flex-1"
                  rows={1}
                  placeholder="Pertanyaan / poin brief"
                  value={r.question}
                  onChange={e => updateRow(i, 'question', e.target.value)}
                />
                <button onClick={() => removeRow(i)} className="text-xs text-red-600 hover:text-red-600 shrink-0 mt-2">Hapus</button>
              </div>
              <textarea
                className="input text-sm"
                rows={2}
                placeholder="Jawaban / hasil diskusi dengan klien"
                value={r.answer}
                onChange={e => updateRow(i, 'answer', e.target.value)}
              />
            </div>
          ))}
          <div className="flex items-center gap-3">
            <button onClick={addRow} className="text-xs text-brand-600 hover:underline font-medium">+ Tambah baris</button>
            <div className="flex-1" />
            <button onClick={() => setEditing(false)} className="text-xs text-gray-400 hover:underline">Batal</button>
            <button onClick={save} disabled={saving} className="btn-primary text-xs px-3 py-1.5">{saving ? 'Menyimpan...' : 'Simpan'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

// evaluationNote is stored as a JSON string with a shape depending on project status:
// DONE (menang):    { type: 'WIN', clientFeedback: string[], internalFeedback: string[], crewVendorTalent: string[] }
// FAILED (kalah):   { type: 'LOSE', loseReasons: string[], loseReasonOther: string, competitors: string }
// other statuses:   { type: 'FREE', note: string }
function parseEvaluationNote(raw, project) {
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && parsed.type) return parsed
    } catch {
      // legacy plain-text note — surface as a free-form note regardless of status
      return { type: 'FREE', note: raw }
    }
  }
  if (project.status === 'DONE' || project.pitchResult === 'WIN') return { type: 'WIN', clientFeedback: [''], internalFeedback: [''], crewVendorTalent: [''] }
  if (project.status === 'FAILED' || project.pitchResult === 'LOSE') return { type: 'LOSE', loseReasons: [], loseReasonOther: '', competitors: '' }
  return { type: 'FREE', note: '' }
}

function MultiFieldList({ label, items, onChange, placeholder }) {
  return (
    <div>
      <p className="text-xs text-gray-600 font-medium mb-1">{label}</p>
      <div className="space-y-1.5">
        {items.map((v, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              className="input text-sm flex-1"
              value={v}
              placeholder={placeholder}
              onChange={e => onChange(items.map((x, j) => j === i ? e.target.value : x))}
            />
            {items.length > 1 && (
              <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-xs text-red-500 hover:underline">Hapus</button>
            )}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...items, ''])} className="text-xs text-brand-600 hover:underline mt-1">+ Tambah poin</button>
    </div>
  )
}

function EvaluationNote({ project, setProject, isManager = false }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(() => parseEvaluationNote(project.evaluationNote, project))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  async function uploadLoseDoc(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch(`/api/projects/${project.id}/lose-doc`, { method: 'POST', body: fd })
    setUploading(false)
    if (res.ok) {
      const data = await res.json()
      setProject(p => ({ ...p, loseDocUrl: data.loseDocUrl, loseDocName: data.loseDocName }))
    }
    e.target.value = ''
  }

  async function deleteLoseDoc() {
    if (!confirm('Hapus dokumen ini?')) return
    await fetch(`/api/projects/${project.id}/lose-doc`, { method: 'DELETE' })
    setProject(p => ({ ...p, loseDocUrl: null, loseDocName: null }))
  }

  const STATUS_HINT = {
    FAILED: 'Dokumentasikan alasan kalah dan kompetitor yang ikut serta, sebagai learning points untuk pitching berikutnya.',
    DONE: 'Dokumentasikan evaluasi dari klien, internal, dan crew/vendor/talent sebagai learning points project ini.',
    HOLD: 'Catatan evaluasi project ini untuk referensi ke depan.',
    CANCELED: 'Catatan evaluasi mengapa project ini dibatalkan.',
  }
  const hint = STATUS_HINT[project.status] || 'Learning points untuk didokumentasikan tim, untuk referensi project ke depan.'

  function startEdit() {
    setDraft(parseEvaluationNote(project.evaluationNote, project))
    setEditing(true)
  }

  async function save() {
    setSaving(true)
    // Drop empty trailing entries before saving
    const clean = { ...draft }
    if (clean.clientFeedback) clean.clientFeedback = clean.clientFeedback.filter(v => v.trim())
    if (clean.internalFeedback) clean.internalFeedback = clean.internalFeedback.filter(v => v.trim())
    if (clean.crewVendorTalent) clean.crewVendorTalent = clean.crewVendorTalent.filter(v => v.trim())
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evaluationNote: JSON.stringify(clean) }),
    })
    setSaving(false)
    if (res.ok) {
      setProject(p => ({ ...p, evaluationNote: JSON.stringify(clean) }))
      setEditing(false)
    }
  }

  const view = parseEvaluationNote(project.evaluationNote, project)
  const hasContent = project.evaluationNote && (
    (view.clientFeedback?.some(v => v.trim())) ||
    (view.internalFeedback?.some(v => v.trim())) ||
    (view.crewVendorTalent?.some(v => v.trim())) ||
    (view.loseReasons?.length) || view.loseReasonOther?.trim() || view.competitors?.trim() ||
    view.note?.trim()
  )

  return (
    <div className="pt-4 border-t border-gray-100">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs text-gray-500">Catatan Evaluasi Tim</p>
        {!editing && isManager && (
          <button onClick={startEdit} className="text-xs text-brand-600 hover:underline">
            {hasContent ? 'Edit' : 'Tambah catatan'}
          </button>
        )}
      </div>
      <p className="text-xs text-gray-400 mb-2">{hint}</p>
      {editing ? (
        <div className="space-y-3">
          {draft.type === 'WIN' && (
            <>
              <MultiFieldList label="Evaluasi dari Klien" items={draft.clientFeedback} placeholder="cth. Klien puas dengan eksekusi venue"
                onChange={v => setDraft(d => ({ ...d, clientFeedback: v }))} />
              <MultiFieldList label="Evaluasi Internal" items={draft.internalFeedback} placeholder="cth. Koordinasi tim H-1 perlu diperbaiki"
                onChange={v => setDraft(d => ({ ...d, internalFeedback: v }))} />
              <MultiFieldList label="Evaluasi Crew, Vendor & Talent" items={draft.crewVendorTalent} placeholder="cth. Vendor sound: responsif & on-time"
                onChange={v => setDraft(d => ({ ...d, crewVendorTalent: v }))} />
            </>
          )}
          {draft.type === 'LOSE' && (
            <>
              <div>
                <p className="text-xs text-gray-600 font-medium mb-1">Alasan Kalah</p>
                <div className="space-y-1.5">
                  {LOSE_REASON_OPTIONS.map(opt => (
                    <label key={opt} className="flex items-center gap-2 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={draft.loseReasons.includes(opt)}
                        onChange={e => setDraft(d => ({
                          ...d,
                          loseReasons: e.target.checked ? [...d.loseReasons, opt] : d.loseReasons.filter(r => r !== opt),
                        }))}
                      />
                      {opt}
                    </label>
                  ))}
                </div>
                <input
                  className="input text-sm w-full mt-2"
                  placeholder="Alasan lain (opsional, isi manual)"
                  value={draft.loseReasonOther}
                  onChange={e => setDraft(d => ({ ...d, loseReasonOther: e.target.value }))}
                />
              </div>
              <div>
                <p className="text-xs text-gray-600 font-medium mb-1">Kompetitor yang Menang & Turut Serta</p>
                <input
                  className="input text-sm w-full"
                  placeholder="cth. PT Kompetitor A (menang), PT Kompetitor B"
                  value={draft.competitors}
                  onChange={e => setDraft(d => ({ ...d, competitors: e.target.value }))}
                />
              </div>
            </>
          )}
          {draft.type === 'FREE' && (
            <textarea className="input text-sm w-full" rows={4} value={draft.note} onChange={e => setDraft(d => ({ ...d, note: e.target.value }))} placeholder={hint} />
          )}
          <div className="flex items-center gap-2">
            <button onClick={save} disabled={saving} className="btn-primary text-xs px-3 py-1.5">{saving ? 'Menyimpan...' : 'Simpan'}</button>
            <button onClick={() => setEditing(false)} className="text-xs text-gray-500 hover:underline">Batal</button>
          </div>
        </div>
      ) : !hasContent && view.type !== 'LOSE' ? (
        <p className="text-sm text-gray-400">Belum ada catatan evaluasi.</p>
      ) : view.type === 'WIN' ? (
        <div className="space-y-2 text-sm text-gray-700">
          {view.clientFeedback?.some(v => v.trim()) && (
            <div>
              <p className="font-medium text-gray-600">Evaluasi dari Klien</p>
              <ul className="list-disc list-inside">{view.clientFeedback.filter(v => v.trim()).map((v, i) => <li key={i}>{v}</li>)}</ul>
            </div>
          )}
          {view.internalFeedback?.some(v => v.trim()) && (
            <div>
              <p className="font-medium text-gray-600">Evaluasi Internal</p>
              <ul className="list-disc list-inside">{view.internalFeedback.filter(v => v.trim()).map((v, i) => <li key={i}>{v}</li>)}</ul>
            </div>
          )}
          {view.crewVendorTalent?.some(v => v.trim()) && (
            <div>
              <p className="font-medium text-gray-600">Evaluasi Crew, Vendor & Talent</p>
              <ul className="list-disc list-inside">{view.crewVendorTalent.filter(v => v.trim()).map((v, i) => <li key={i}>{v}</li>)}</ul>
            </div>
          )}
        </div>
      ) : view.type === 'LOSE' ? (
        <div className="space-y-2 text-sm text-gray-700">
          {(view.loseReasons?.length > 0 || view.loseReasonOther?.trim()) && (
            <div>
              <p className="font-medium text-gray-600">Alasan Kalah</p>
              <ul className="list-disc list-inside">
                {view.loseReasons?.map(r => <li key={r}>{r}</li>)}
                {view.loseReasonOther?.trim() && <li>{view.loseReasonOther}</li>}
              </ul>
            </div>
          )}
          {view.competitors?.trim() && (
            <div>
              <p className="font-medium text-gray-600">Kompetitor yang Menang & Turut Serta</p>
              <p>{view.competitors}</p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-700 whitespace-pre-wrap">{view.note}</p>
      )}
      {view.type === 'LOSE' && (
        <div className="mt-3 pt-3 border-t border-gray-100">
          <p className="text-xs text-gray-500 font-medium mb-1">Surat Pengumuman Klien (PDF)</p>
          {project.loseDocUrl ? (
            <div className="flex items-center gap-2">
              <a href={project.loseDocUrl} target="_blank" rel="noopener noreferrer"
                 className="flex items-center gap-1.5 text-xs text-brand-600 hover:underline">
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                {project.loseDocName || 'Dokumen'}
              </a>
              <label className={`text-xs text-gray-500 hover:text-brand-600 cursor-pointer ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                {uploading ? 'Mengupload...' : 'Ganti'}
                <input type="file" accept="application/pdf" className="hidden" onChange={uploadLoseDoc} />
              </label>
              <button onClick={deleteLoseDoc} className="text-xs text-red-500 hover:underline">Hapus</button>
            </div>
          ) : (
            <label className={`inline-flex items-center gap-1.5 text-xs text-brand-600 hover:underline cursor-pointer ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              {uploading ? 'Mengupload...' : 'Upload surat pengumuman (PDF)'}
              <input type="file" accept="application/pdf" className="hidden" onChange={uploadLoseDoc} />
            </label>
          )}
        </div>
      )}
    </div>
  )
}

function InfoRow({ label, value }) {
  if (!value) return null
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-medium text-gray-800 mt-0.5">{value}</p>
    </div>
  )
}

// Quotation & Invoice tracking section (editable, shown in Info tab)
// Shows the legacy quotation/invoice numbers from pre-system data,
// and lets Finance/Manager update them + fix pitchResult for DONE projects.
// Catat Nilai Final — quick entry untuk PM saat project WON
// Muncul sebagai prompt di atas QuotationInvoiceInfoSection selama projectValue
// belum diisi. Setelah diisi, hilang dan nilai langsung masuk ke dashboard.
function CatatNilaiFinalCard({ project, canEdit, canView = false, fetchProject }) {
  const WON_STATUSES = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']
  const isWon = WON_STATUSES.includes(project.status)
  const sudahAda = project.projectValue != null

  const [open, setOpen] = useState(false)
  const [nilai, setNilai] = useState('')
  const [estimasiBudget, setEstimasiBudget] = useState('')
  const [nomorQuotation, setNomorQuotation] = useState('')
  const [catatan, setCatatan] = useState('')
  const [saving, setSaving] = useState(false)
  const [linkInput, setLinkInput] = useState('')
  const [savingLink, setSavingLink] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileInputRef = useState(null)

  function formatRpInput(raw) {
    const digits = String(raw).replace(/\D/g, '')
    if (!digits) return ''
    return parseInt(digits, 10).toLocaleString('id-ID')
  }

  function bukaModeUbah() {
    setNilai(project.projectValue != null ? String(Math.round(project.projectValue)) : '')
    setEstimasiBudget(project.estimasiBudget != null ? String(Math.round(project.estimasiBudget)) : '')
    setNomorQuotation(project.quotationNumber || '')
    setCatatan(project.notes || '')
    setOpen(true)
  }

  async function simpan() {
    const angka = parseFloat(String(nilai).replace(/\D/g, ''))
    if (!angka || angka <= 0) { alert('Masukkan nilai project yang valid'); return }
    setSaving(true)
    const body = { projectValue: angka }
    const budgetAngka = parseFloat(String(estimasiBudget).replace(/\D/g, ''))
    body.estimasiBudget = budgetAngka > 0 ? budgetAngka : null
    if (nomorQuotation) body.quotationNumber = nomorQuotation
    if (catatan) body.notes = catatan
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    setSaving(false)
    if (res.ok) {
      setOpen(false)
      // Optimistic: update nilai di parent state langsung
      const updated = await res.json().catch(() => null)
      if (updated) fetchProject() // Finance data kompleks, tetap refetch tapi non-blocking
    }
    else alert('Gagal menyimpan')
  }

  async function uploadFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch(`/api/projects/${project.id}/quotation-file`, { method: 'POST', body: fd })
    setUploading(false)
    if (res.ok) fetchProject()
    else {
      const d = await res.json()
      alert(d.error || 'Gagal upload file')
    }
    e.target.value = ''
  }

  async function simpanLink() {
    if (!linkInput.trim()) return
    setSavingLink(true)
    const res = await fetch(`/api/projects/${project.id}/quotation-file`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: linkInput }),
    })
    setSavingLink(false)
    if (res.ok) { setLinkInput(''); fetchProject() }
    else { const d = await res.json().catch(() => ({})); alert(d.error || 'Gagal menyimpan link') }
  }

  async function hapusFile() {
    setDeleting(true)
    const res = await fetch(`/api/projects/${project.id}/quotation-file`, { method: 'DELETE' })
    setDeleting(false)
    setConfirmDelete(false)
    if (res.ok) fetchProject()
    else alert('Gagal menghapus file')
  }

  if (!canEdit) {
    // Lihat saja (mis. Finance Staff): nilai final + file/link quotation, tanpa tombol ubah
    if (!canView || !sudahAda) return null
    return (
      <div className="card p-4 space-y-2">
        <p className="text-sm font-semibold text-emerald-800">Nilai Final Project</p>
        <p className="text-lg font-bold text-gray-900">Rp {Number(project.projectValue).toLocaleString('id-ID')}</p>
        {project.estimasiBudget != null && <p className="text-xs text-gray-600">Estimasi budget belanja: Rp {Number(project.estimasiBudget).toLocaleString('id-ID')}</p>}
        {project.quotationFileUrl && (
          <a href={project.quotationFileUrl} target="_blank" rel="noopener noreferrer" className="inline-block text-xs text-brand font-medium hover:underline">
            {project.quotationFileUrl.includes('/storage/v1/') ? '↓ Download file quotation' : 'Buka link quotation'}
          </a>
        )}
      </div>
    )
  }

  const formModal = (title) => (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm space-y-4">
        <DialogKeyboard onClose={() => setOpen(false)} />
        <p className="font-semibold text-gray-800">{title}</p>
        <div>
          <label className="label">Nomor Quotation</label>
          <input aria-label="Nomor Quotation" className="input font-mono" placeholder="Contoh: WTM/EO/QUOT/2026/073"
            value={nomorQuotation} onChange={e => setNomorQuotation(e.target.value)} />
        </div>
        <div>
          <label className="label">Nilai yang disetujui klien (Rp) <span className="text-red-500">*</span></label>
          <input className="input text-lg font-bold" placeholder="Contoh: 150.000.000"
            value={formatRpInput(nilai)}
            onChange={e => setNilai(e.target.value.replace(/\D/g, ''))}
            autoFocus />
          <p className="text-xs text-gray-400 mt-1">Angka final setelah deal dengan klien. Ini yang jadi acuan invoice dan laporan keuangan.</p>
        </div>
        <div>
          <label className="label">Estimasi Total Budget Belanja (Rp)</label>
          <input aria-label="Estimasi Total Budget Belanja (Rp)" className="input text-lg font-bold" placeholder="Contoh: 120.000.000"
            value={formatRpInput(estimasiBudget)}
            onChange={e => setEstimasiBudget(e.target.value.replace(/\D/g, ''))} />
          <p className="text-xs text-gray-400 mt-1">Perkiraan total kebutuhan belanja project. Jadi acuan plafon budget untuk Finance & tim. Detail per komponen diisi di Forecast Budget.</p>
          {nilai && estimasiBudget && (() => {
            const rev = parseFloat(String(nilai).replace(/\D/g, ''))
            const bud = parseFloat(String(estimasiBudget).replace(/\D/g, ''))
            if (!rev || !bud) return null
            const margin = rev - bud
            const pct = Math.round((margin / rev) * 100)
            return (
              <p className={`text-xs mt-1 font-semibold ${margin >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                Estimasi margin: {margin >= 0 ? '+' : ''}Rp {Math.abs(Math.round(margin)).toLocaleString('id-ID')} ({pct}%)
                {margin < 0 && ' ⚠ Budget melebihi nilai project'}
              </p>
            )
          })()}
        </div>
        <div>
          <label className="label">Catatan (opsional)</label>
          <input aria-label="Catatan (opsional)" className="input" placeholder="Misal: sudah termasuk PPN, belum termasuk venue..."
            value={catatan} onChange={e => setCatatan(e.target.value)} />
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={simpan} disabled={saving || !nilai}
            className="btn-primary flex-1 disabled:opacity-50">
            {saving ? 'Menyimpan...' : '✓ Simpan & Catat ke Dashboard'}
          </button>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
        </div>
      </div>
    </div>
  )

  // Blok upload file quotation (muncul selalu setelah nilai ada)
  const fileSection = (
    <div className="mt-3 pt-3 border-t border-gray-100">
      <p className="text-xs font-semibold text-gray-600 mb-2">File Quotation</p>
      {project.quotationFileUrl ? (
        <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2">
          <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <span className="text-xs text-gray-700 truncate flex-1">{project.quotationFileName || 'File Quotation'}</span>
          <a href={project.quotationFileUrl} target="_blank" rel="noopener noreferrer"
            className="text-xs text-brand font-medium hover:underline shrink-0">
            {project.quotationFileUrl.includes('/storage/v1/') ? '↓ Download' : 'Buka link'}
          </a>
          {confirmDelete ? (
            <span className="inline-flex items-center gap-1 shrink-0">
              <button onClick={hapusFile} disabled={deleting}
                className="text-xs px-1.5 py-0.5 rounded bg-red-600 text-white disabled:opacity-50">
                {deleting ? '...' : 'Hapus'}
              </button>
              <button onClick={() => setConfirmDelete(false)} className="text-xs text-gray-400 hover:underline">Batal</button>
            </span>
          ) : (
            <button aria-label="Hapus" onClick={() => setConfirmDelete(true)}
              className="text-gray-300 hover:text-red-400 text-xs shrink-0 ml-1">✕</button>
          )}
        </div>
      ) : (
        <label className={`flex items-center gap-2 w-full cursor-pointer border-2 border-dashed border-gray-200 rounded-xl px-3 py-2.5 hover:border-brand-300 transition-colors ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
          <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span className="text-xs text-gray-500">
            {uploading ? 'Mengupload...' : 'Upload file quotation (PDF / Excel, maks. 1 MB)'}
          </span>
          <input type="file" accept=".pdf,.xls,.xlsx" className="hidden" onChange={uploadFile} disabled={uploading} />
        </label>
      )}
      {!project.quotationFileUrl && (
        <div className="mt-2">
          <p className="text-xs text-gray-500 mb-1">File lebih dari 1 MB? Tempel link Google Drive (pastikan akses link dibuka untuk tim):</p>
          <div className="flex gap-2">
            <input className="input text-xs flex-1 min-w-0" type="url" inputMode="url" placeholder="https://drive.google.com/…"
              value={linkInput} onChange={e => setLinkInput(e.target.value)} />
            <button type="button" onClick={simpanLink} disabled={savingLink || !linkInput.trim()} className="btn-primary text-xs shrink-0">
              {savingLink ? 'Menyimpan…' : 'Simpan link'}
            </button>
          </div>
        </div>
      )}
    </div>
  )

  // Sudah ada nilai → tampilkan banner ringkas dengan opsi ubah + file section
  if (sudahAda) {
    return (
      <div className="card p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-800">Nilai Final Project</p>
              <p className="text-sm font-bold text-gray-800 mt-0.5">
                Rp {Math.round(project.projectValue).toLocaleString('id-ID')}
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                {project.quotationNumber && (
                  <span className="text-xs text-gray-500">No. Quotation: <span className="font-mono font-medium">{project.quotationNumber}</span></span>
                )}
                <span className="text-xs text-gray-400">Klien: {project.client?.name || '-'}</span>
              </div>
              {project.estimasiBudget != null && (
                <div className="mt-1.5 space-y-0.5">
                  <p className="text-xs text-gray-500">
                    Estimasi Budget: <span className="font-semibold text-gray-700">Rp {Math.round(project.estimasiBudget).toLocaleString('id-ID')}</span>
                  </p>
                  {(() => {
                    const margin = project.projectValue - project.estimasiBudget
                    const pct = Math.round((margin / project.projectValue) * 100)
                    return (
                      <p className="text-xs">
                        Estimasi Margin: <span className={`font-semibold ${margin >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {margin >= 0 ? '+' : ''}Rp {Math.abs(Math.round(margin)).toLocaleString('id-ID')} ({pct}%)
                        </span>
                      </p>
                    )
                  })()}
                </div>
              )}
              <p className="text-xs text-gray-400 mt-0.5">Tercatat di dashboard Finance &amp; Management</p>
            </div>
          </div>
          <button onClick={bukaModeUbah} className="text-xs text-brand hover:underline shrink-0">Ubah</button>
        </div>
        {fileSection}
        {open && formModal('Ubah Nilai Final Project')}
      </div>
    )
  }

  // Belum ada nilai → prompt mencolok
  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-start gap-3">
        <div>
          <p className="text-sm font-semibold text-amber-800">Catat Nilai Penawaran & Estimasi Budget</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Masukkan nilai penawaran dan estimasi budget project ini, baik yang sedang berjalan, belum final,
            maupun yang tidak menang pitch. Data ini digunakan untuk laporan Finance &amp; analisis potential lost.
          </p>
        </div>
      </div>

      {!open ? (
        <button onClick={() => setOpen(true)}
          className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors">
          + Catat Nilai & Estimasi Budget
        </button>
      ) : formModal('Catat Nilai Penawaran & Estimasi Budget')}
      {fileSection}
    </div>
  )
}

function QuotationInvoiceInfoSection({ project, isManager, canFinance, fetchProject }) {
  const canEdit = isManager || canFinance
  const [editing, setEditing] = useState(false)
  const [form, setForm]       = useState({
    pitchResult:     project.pitchResult     || '',
    quotationNumber: project.quotationNumber || '',
    invoiceNumber:   project.invoiceNumber   || '',
    projectValue:    project.projectValue    != null ? String(project.projectValue) : '',
  })
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pitchResult:     form.pitchResult     || null,
        quotationNumber: form.quotationNumber  || null,
        invoiceNumber:   form.invoiceNumber    || null,
        projectValue:    form.projectValue ? parseFloat(form.projectValue) : null,
      }),
    })
    setSaving(false)
    if (res.ok) {
      setEditing(false)
      // Optimistic: update field di local state, hindari full refetch
      fetchProject()
    }
    else alert('Gagal menyimpan')
  }

  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-gray-700">Data Quotation & Invoice</p>
          <p className="text-xs text-gray-400 mt-0.5">Nomor quotation dan invoice dari sistem lama / sebelum launching</p>
        </div>
        {canEdit && !editing && (
          <button onClick={() => setEditing(true)} className="text-xs text-brand hover:underline">Edit</button>
        )}
      </div>

      {!editing ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-gray-400">Hasil Pitch</p>
            <p className={`text-sm font-semibold mt-0.5 ${
              project.pitchResult === 'WIN'  ? 'text-green-600' :
              project.pitchResult === 'LOSE' ? 'text-red-500'   : 'text-gray-500'
            }`}>
              {project.pitchResult === 'WIN' ? '✓ Menang' : project.pitchResult === 'LOSE' ? '✗ Kalah' : project.pitchResult || '-'}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Nilai Project</p>
            <p className="text-sm font-semibold text-gray-800 mt-0.5">
              {project.projectValue ? 'Rp ' + Math.round(project.projectValue).toLocaleString('id-ID') : '-'}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-400">No. Quotation</p>
            <p className="text-sm font-mono text-gray-700 mt-0.5">{project.quotationNumber || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">No. Invoice</p>
            <p className={`text-sm font-mono mt-0.5 ${project.invoiceNumber ? 'text-green-700 font-semibold' : 'text-gray-400'}`}>
              {project.invoiceNumber || 'belum ada'}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Hasil Pitch</label>
              <select aria-label="Hasil Pitch" className="select" value={form.pitchResult} onChange={e => setForm(f => ({ ...f, pitchResult: e.target.value }))}>
                <option value="">Belum ada</option>
                <option value="WIN">✓ Menang (WIN)</option>
                <option value="LOSE">✗ Kalah (LOSE)</option>
                <option value="NOT_FINAL">Belum final</option>
              </select>
            </div>
            <div>
              <label className="label">Nilai Project (Rp)</label>
              <input aria-label="Nilai Project (Rp)" type="number" className="input" value={form.projectValue}
                onChange={e => setForm(f => ({ ...f, projectValue: e.target.value }))}
                placeholder="0" />
            </div>
            <div>
              <label className="label">No. Quotation</label>
              <input aria-label="No. Quotation" className="input font-mono text-sm" value={form.quotationNumber}
                onChange={e => setForm(f => ({ ...f, quotationNumber: e.target.value }))}
                placeholder="WTM/EO/QUOT/2026/073" />
            </div>
            <div>
              <label className="label">
                No. Invoice
                <span className="ml-1 text-xs text-amber-600 font-medium">← isi ini = sudah diinvoice sebelum launching</span>
              </label>
              <input className="input font-mono text-sm" value={form.invoiceNumber}
                onChange={e => setForm(f => ({ ...f, invoiceNumber: e.target.value }))}
                placeholder="WTM/EO/INV/2026/073" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={saving} className="btn-primary text-sm">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button onClick={() => setEditing(false)} className="btn-secondary text-sm">Batal</button>
          </div>
        </div>
      )}
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="fixed inset-0 bg-surface flex items-center justify-center z-50">
      <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )
}
