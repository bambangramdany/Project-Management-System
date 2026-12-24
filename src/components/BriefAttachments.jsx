'use client'
import { useEffect, useState } from 'react'
import { BRIEF_FILE_ACCEPT, BRIEF_FILE_MAX_BYTES, BRIEF_FILE_MAX_COUNT, briefFileError } from '@/lib/briefFiles'

const fmtSize = b => b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
const fmtDate = d => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

async function callApi(url, options) {
  const res = await fetch(url, options)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Permintaan gagal (${res.status})`)
  return data
}

const postJson = (url, body) => callApi(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

async function uploadOne(base, file) {
  const meta = { name: file.name, size: file.size }
  const sign = await postJson(base, { action: 'sign', ...meta })
  const body = new FormData()
  body.append('cacheControl', '3600')
  body.append('', file)
  const put = await fetch(sign.signedUrl, { method: 'PUT', headers: { 'x-upsert': 'false' }, body })
  if (!put.ok) throw new Error(`${file.name}: upload gagal (${put.status})`)
  return postJson(base, { action: 'confirm', path: sign.path, ...meta })
}

export default function BriefAttachments({ projectId, canEdit, onChange }) {
  const base = `/api/projects/${projectId}/brief/files`
  const [files, setFiles] = useState(null) // null = belum termuat
  const [loadError, setLoadError] = useState('')
  const [progress, setProgress] = useState('')
  const [confirmId, setConfirmId] = useState(null)

  useEffect(() => {
    callApi(base).then(setFiles).catch(err => setLoadError(err.message))
  }, [base])

  async function handlePick(e) {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''
    const failed = []
    const ok = picked.filter(f => {
      const invalid = briefFileError(f.name, f.size)
      if (invalid) failed.push(invalid)
      return !invalid
    })
    for (let i = 0; i < ok.length; i++) {
      setProgress(`Mengupload ${i + 1} dari ${ok.length}...`)
      try { setFiles(await uploadOne(base, ok[i])); onChange?.() }
      catch (err) { failed.push(err.message) }
    }
    setProgress('')
    if (failed.length) alert(failed.join('\n'))
  }

  async function remove(fileId) {
    setConfirmId(null)
    try { setFiles(await callApi(`${base}/${fileId}`, { method: 'DELETE' })); onChange?.() }
    catch (err) { alert(err.message) }
  }

  return (
    <div className="pt-3 border-t border-gray-100">
      <p className="text-xs font-semibold text-gray-700">Lampiran brief dari klien</p>

      {loadError && <p className="text-sm text-red-700 mt-1">Lampiran gagal dimuat: {loadError}</p>}
      {!loadError && files === null && <p className="text-sm text-gray-500 mt-1">Memuat lampiran...</p>}
      {files?.length === 0 && <p className="text-sm text-gray-500 mt-1">Belum ada lampiran.</p>}

      {files?.length > 0 && (
        <ul className="mt-1 divide-y divide-gray-100">
          {files.map(f => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 py-1">
              <a href={`${base}/${f.id}`} target="_blank" rel="noopener noreferrer"
                className="flex-1 min-w-[12rem] min-h-[44px] flex flex-col justify-center group">
                <span className="text-sm font-semibold text-brand-700 break-all group-hover:underline">{f.name}</span>
                <span className="text-xs text-gray-500">
                  {fmtSize(f.size)}, {fmtDate(f.createdAt)}{f.uploadedByName ? ` oleh ${f.uploadedByName}` : ''}
                </span>
              </a>
              {canEdit && (confirmId === f.id ? (
                <span className="flex items-center">
                  <button type="button" onClick={() => remove(f.id)} className="min-h-[44px] px-2 text-sm font-semibold text-red-700 hover:underline">Ya, hapus</button>
                  <button type="button" onClick={() => setConfirmId(null)} className="min-h-[44px] px-2 text-sm text-gray-500 hover:underline">Batal</button>
                </span>
              ) : (
                <button type="button" aria-label={`Hapus ${f.name}`} onClick={() => setConfirmId(f.id)} className="min-h-[44px] px-2 text-sm font-semibold text-red-700 hover:underline">Hapus</button>
              ))}
            </li>
          ))}
        </ul>
      )}

      {canEdit && files && files.length < BRIEF_FILE_MAX_COUNT && (
        <>
          <label className={`mt-2 flex items-center justify-center min-h-[44px] border border-dashed border-brand-300 rounded-xl px-3 text-sm font-semibold text-brand-700 cursor-pointer hover:bg-brand-50 focus-within:ring-2 focus-within:ring-brand-500 ${progress ? 'opacity-60 pointer-events-none' : ''}`}>
            <input type="file" multiple accept={BRIEF_FILE_ACCEPT} className="sr-only" onChange={handlePick} disabled={!!progress} />
            {progress || '+ Upload lampiran'}
          </label>
          <p className="text-xs text-gray-500 mt-1">PDF, Word, Excel, PowerPoint, Keynote, gambar, atau ZIP/RAR. Maksimal {BRIEF_FILE_MAX_BYTES / 1024 / 1024} MB per file.</p>
        </>
      )}
    </div>
  )
}
