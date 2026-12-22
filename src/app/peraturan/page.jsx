'use client'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import Navbar from '@/components/Navbar'
import SopContent from '@/components/SopContent'

export default function PeraturanPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  if (status === 'loading') return null

  return (
    <>
      <Navbar />
      <main className="max-w-[1040px] mx-auto px-4 md:px-6 pt-6 pb-10 md:pt-10 md:pb-16">
        <SopContent
          kepala={
            <>
              <h1 className="text-3xl md:text-[2.5rem] md:leading-[1.1] font-extrabold tracking-tight text-brand-900 text-balance">
                SOP & Peraturan Perusahaan
              </h1>
              <p className="mt-3 max-w-[56ch] text-[15px] text-gray-500">
                Pedoman kerja untuk seluruh karyawan PT Sinematik Anak Bangsa, Watermark Indonesia.
                Versi 1.0, 2026. Status: Berlaku. Internal use only.
              </p>
              {session && <AgreementBadge />}
            </>
          }
        />
      </main>
    </>
  )
}

function AgreementBadge() {
  const [agreed, setAgreed] = useState(null)
  const [agreedAt, setAgreedAt] = useState(null)

  useEffect(() => {
    fetch('/api/sop-agreement')
      .then(r => r.json())
      .then(d => { setAgreed(d.agreed); setAgreedAt(d.agreedAt) })
      .catch(() => {})
  }, [])

  if (agreed === null) return null

  if (agreed) {
    const date = agreedAt
      ? new Date(agreedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
      : '-'
    return (
      <div className="mt-3 flex items-center gap-2 text-[15px] font-medium text-green-800">
        <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>Kamu telah menyetujui dokumen ini pada <strong>{date}</strong></span>
      </div>
    )
  }

  return (
    <div className="mt-3 flex items-center gap-2 text-[15px] font-medium text-amber-800">
      <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      Belum menyetujui dokumen ini.
    </div>
  )
}
