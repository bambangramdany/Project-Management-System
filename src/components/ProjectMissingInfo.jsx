'use client'
import { useEffect, useState } from 'react'

const CLOSED_STATUSES = ['DONE', 'FAILED', 'CANCELED']

/**
 * Kotak di atas tab Ringkasan: hanya menampilkan hal yang belum ada di project.
 * Hilang sendiri kalau semuanya sudah lengkap atau project sudah ditutup.
 */
export default function ProjectMissingInfo({ project, refreshKey, showQuotation, canEdit, canEditTeam, onOpenTab, onOpenBrief }) {
  const [counts, setCounts] = useState(null) // null = belum termuat
  const closed = CLOSED_STATUSES.includes(project.status)

  useEffect(() => {
    if (closed) return
    fetch(`/api/projects/${project.id}/completeness`)
      .then(r => (r.ok ? r.json() : {}))
      .then(setCounts)
      .catch(() => setCounts({}))
  }, [project.id, closed, refreshKey])

  if (closed || !counts) return null

  const hasQuotation = !!(project.quotations?.length || project.quotationFileUrl || project.hrdLink?.offerValue)
  // Baris template yang belum dijawab belum dihitung sebagai brief
  const hasBriefAnswer = project.briefItems?.some(b => b.answer?.trim())
  const hasTeam = project.members?.some(m => m.user.id !== project.pic?.id)

  // counts.x === 0, bukan !counts.x: kalau gagal dimuat, jangan menyebut datanya belum ada
  const missing = [
    showQuotation && !hasQuotation && {
      key: 'quotation', title: 'Penawaran', note: quotationNote(project.quotationDeadline),
      action: canEdit ? 'Tambah penawaran' : 'Lihat', onClick: () => onOpenTab('finance'),
    },
    !hasBriefAnswer && counts.briefFiles === 0 && {
      key: 'brief', title: 'Brief awal dari klien', note: 'Belum ada jawaban brief atau lampiran.',
      action: canEdit ? 'Isi brief' : 'Lihat', onClick: onOpenBrief,
    },
    !hasTeam && {
      key: 'team', title: 'Tim', note: 'Belum ada anggota selain PIC.',
      action: canEditTeam ? 'Tambah tim' : 'Lihat', onClick: () => onOpenTab('team'),
    },
    !project.tasks?.length && {
      key: 'tasks', title: 'Task', note: 'Belum ada task yang dibagikan.',
      action: canEditTeam ? 'Tambah task' : 'Lihat', onClick: () => onOpenTab('tasks'),
    },
    counts.milestones === 0 && {
      key: 'timeline', title: 'Timeline project', note: 'Belum ada milestone.',
      action: canEdit ? 'Susun timeline' : 'Lihat', onClick: () => onOpenTab('timeline'),
    },
    counts.vendors === 0 && {
      key: 'vendors', title: 'Vendor', note: 'Belum ada vendor yang terlibat.',
      action: canEdit ? 'Tambah vendor' : 'Lihat', onClick: () => onOpenTab('vendors'),
    },
  ].filter(Boolean)

  if (!missing.length) return null

  return (
    <section aria-labelledby="judul-belum-lengkap" className="card attention-blink">
      <h2 id="judul-belum-lengkap" className="px-4 sm:px-5 pt-4 pb-2 text-base font-bold text-gray-900">
        <span aria-hidden="true">⚠ </span>Belum lengkap: {missing.length} hal
      </h2>
      <ul className="divide-y divide-gray-100">
        {missing.map(item => (
          <li key={item.key} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">{item.title}</p>
              <p className="text-xs text-gray-500">{item.note}</p>
            </div>
            <button type="button" onClick={item.onClick} className="shrink-0 min-h-[44px] px-3 rounded-lg text-sm font-semibold text-brand-700 hover:bg-brand-50">
              {item.action}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function quotationNote(deadline) {
  const base = 'Belum ada quotation atau file penawaran.'
  if (!deadline) return base
  const diff = Math.ceil((new Date(deadline) - new Date()) / 86400000)
  return diff < 0 ? `${base} Target kirim sudah lewat ${-diff} hari!` : `${base} ${diff} hari lagi target kirim.`
}
