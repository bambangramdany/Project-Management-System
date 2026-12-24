'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Navbar from '@/components/Navbar'

const formatRupiah = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
const DEAL_LABEL = { pitching: 'Pitching', win: 'Win', lost: 'Lost' }

function Amount({ label, value, warn }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className={`text-sm font-semibold ${warn ? 'text-red-600' : 'text-gray-900'}`}>{value == null ? '-' : formatRupiah(value)}</dd>
    </div>
  )
}

export default function DaftarQuotationPage() {
  const { status } = useSession()
  const router = useRouter()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status !== 'authenticated') return
    fetch('/api/hrd-projects')
      .then(async r => {
        const body = await r.json()
        if (!r.ok) throw new Error(body.error || 'Gagal memuat')
        setData(body)
      })
      .catch(e => setError(e.message))
  }, [status, router])

  const q = search.trim().toLowerCase()
  const items = (data?.items || []).filter(i => !q ||
    [i.quotationNumber, i.clientName, i.projectName].some(v => v.toLowerCase().includes(q)))
  const opexPaid = (data?.opex || []).reduce((s, o) => s + o.paid, 0)
  const opexUsed = (data?.opex || []).reduce((s, o) => s + o.used, 0)

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <main className="max-w-3xl mx-auto px-3 sm:px-6 py-4 space-y-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Daftar Quotation</h1>
          <p className="text-xs text-gray-500">
            Data dari aplikasi HRD, hanya untuk dilihat.
            {data?.syncedAt && ` Terakhir diterima ${new Date(data.syncedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' })} WIB.`}
          </p>
        </div>

        {error && <p role="alert" className="card p-4 text-sm text-red-600">{error}</p>}
        {!error && !data && <p className="card p-4 text-sm text-gray-500">Memuat...</p>}

        {data && (
          <>
            <input type="search" aria-label="Cari quotation" className="input" placeholder="Cari nomor, client, atau project..."
              value={search} onChange={e => setSearch(e.target.value)} />

            {data.opex?.length > 0 && (
              <div className="card p-4">
                <p className="text-sm font-bold text-gray-900">Opex sejak 2027</p>
                <p className="text-xs text-gray-500">Pengajuan budget dan reimburse Opex.</p>
                <dl className="mt-2 grid grid-cols-2 gap-3">
                  <Amount label="Terpakai" value={opexUsed} />
                  <Amount label="Sudah dibayar" value={opexPaid} />
                </dl>
              </div>
            )}

            {items.length === 0 && (
              <p className="card p-6 text-center text-sm text-gray-500">
                {data.items.length ? 'Tidak ada yang cocok.' : 'Belum ada data dari HRD.'}
              </p>
            )}

            <ul className="space-y-2">
              {items.map(i => (
                <li key={i.id} className="card p-4">
                  <p className="text-xs font-bold text-brand-700 break-all">{i.quotationNumber}</p>
                  <p className="text-sm font-semibold text-gray-900 break-words">{i.projectName}</p>
                  <p className="text-xs text-gray-500">
                    {i.clientName}
                    {i.money?.dealStatus && ` · ${DEAL_LABEL[i.money.dealStatus] || i.money.dealStatus}`}
                    {i.money?.locked && ' · Terkunci'}
                    {i.addCostOf && ` · Add cost: ${i.addCostOf}`}
                    {!i.isActive && ' · Nonaktif'}
                  </p>
                  {i.money && (
                    <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <Amount label="Penawaran (sebelum PPN)" value={i.money.offerValue} />
                      <Amount label="HPP" value={i.money.hppValue} />
                      <Amount label="Terpakai" value={i.money.used} warn={i.money.hppValue > 0 && i.money.used > i.money.hppValue} />
                      <Amount label="Sudah dibayar" value={i.money.paid} />
                    </dl>
                  )}
                  <p className="mt-2 text-xs">
                    {i.pmProject
                      ? <Link href={`/projects/${i.pmProject.id}`} className="text-brand-600 font-medium hover:underline">Project di PM: {i.pmProject.name}</Link>
                      : <span className="text-amber-700">Belum terhubung ke project di PM</span>}
                    {i.pmMatchCount > 1 && <span className="text-amber-700"> · nomor ini dipakai {i.pmMatchCount} project</span>}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  )
}
