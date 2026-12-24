'use client'
import { useState } from 'react'

const rupiah = n => 'Rp ' + Math.round(n).toLocaleString('id-ID')

/** Quotation yang sudah ada di HRD (hanya baca), termasuk tombol melihat file penawarannya. */
export default function HrdQuotationInfo({ projectId, link, fileUrl, fileName, buttonOnly }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [blockedUrl, setBlockedUrl] = useState('')

  async function openOfferFile() {
    setError('')
    setBlockedUrl('')
    setLoading(true)
    // Tab dibuka saat klik, sebelum menunggu server, supaya tidak diblokir browser
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    const res = await fetch(`/api/projects/${projectId}/offer-file`, { method: 'POST' }).catch(() => null)
    const data = await res?.json().catch(() => null)
    setLoading(false)
    if (res?.ok && data?.url) {
      if (tab) tab.location.replace(data.url)
      else setBlockedUrl(data.url)
      return
    }
    tab?.close()
    setError(data?.error || 'Gagal mengambil file penawaran')
  }

  return (
    <div className={buttonOnly ? 'mt-3.5 space-y-2' : 'bg-gray-50 rounded-xl px-3 py-2.5 space-y-2'}>
      {!buttonOnly && <dl className="flex flex-wrap gap-x-6 gap-y-1">
        <div>
          <dt className="text-xs text-gray-500">No. Quotation (HRD)</dt>
          <dd className="text-sm font-mono text-gray-800 break-all">{link.quotationNumber}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Nilai penawaran (sebelum PPN)</dt>
          <dd className={`text-sm font-semibold ${link.offerValue ? 'text-gray-800' : 'text-amber-700'}`}>
            {link.offerValue ? rupiah(link.offerValue) : 'Penawaran belum diisi di HRD'}
          </dd>
        </div>
      </dl>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={openOfferFile} disabled={loading} className={buttonOnly ? 'btn-secondary w-full min-h-[44px]' : 'btn-secondary text-xs'}>
          {loading ? 'Mengambil file…' : 'Lihat File Penawaran'}
        </button>
        {fileUrl && (
          <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-600 hover:underline break-all">
            {buttonOnly ? 'File lama di PM' : `File lama di PM: ${fileName || 'File Quotation'}`}
          </a>
        )}
      </div>
      {blockedUrl && (
        <a href={blockedUrl} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-brand-600 underline">
          Buka file penawaran (link berlaku 10 menit)
        </a>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
