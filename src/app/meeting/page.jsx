'use client'
import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import MeetingAgenda, { AgendaSkeleton } from '@/components/MeetingAgenda'
import MeetingForm from '@/components/MeetingForm'
import { PageHeading } from '@/components/MyTasksLayout'
import { useNow } from '@/components/useNow'
import { briefingPhase, dayWIB, meetingPhase } from '@/lib/meetingTime'

export const dynamic = 'force-dynamic'

function summary(meetings, now, canCreate) {
  const active = meetings.filter(m => meetingPhase(m, now) !== 'ended')
  if (active.length === 0) {
    return canCreate
      ? 'Selain Morning Briefing, belum ada meeting terjadwal. Buat meeting untuk mengundang tim.'
      : 'Selain Morning Briefing, belum ada undangan meeting untukmu.'
  }
  const today = active.filter(m => dayWIB(m.startAt) <= dayWIB(now)).length
  const later = active.length - today
  const parts = [today > 0 && `${today} meeting hari ini`, later > 0 && `${later} meeting di hari berikutnya`].filter(Boolean)
  return `Selain Morning Briefing, ada ${parts.join(' dan ')}.`
}

export default function MeetingPage() {
  const { status: authStatus } = useSession()
  const router = useRouter()
  const now = useNow()
  const [data, setData] = useState(null)
  const [briefing, setBriefing] = useState(null)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    if (authStatus === 'unauthenticated') router.push('/login')
  }, [authStatus, router])

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/meetings')
      if (!r.ok) throw new Error()
      setData(await r.json())
      setError('')
    } catch {
      setError('Daftar meeting gagal dimuat.')
    }
  }, [])

  const loadBriefing = useCallback(async () => {
    const d = await fetch('/api/briefing/status').then(r => (r.ok ? r.json() : null)).catch(() => null)
    setBriefing(d)
  }, [])

  useEffect(() => {
    if (authStatus !== 'authenticated') return
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') { load(); loadBriefing() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [authStatus, load, loadBriefing])

  // Status briefing berubah menurut jam (07.30, 08.10, 08.30), jadi dimuat ulang tiap ganti tahap.
  const phase = briefingPhase(now)
  useEffect(() => { if (authStatus === 'authenticated') loadBriefing() }, [authStatus, phase, loadBriefing])

  if (authStatus !== 'authenticated') return null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <PageHeading title="Meeting">{data ? summary(data.meetings, now, data.canCreate) : 'Jadwal meeting dan Morning Briefing.'}</PageHeading>
          {data?.canCreate && !showForm && (
            <button type="button" onClick={() => setShowForm(true)} className="btn-primary min-h-[44px]">Buat meeting</button>
          )}
        </div>
        <div className="mt-6 space-y-6">
          {showForm && <MeetingForm onCancel={() => setShowForm(false)} onCreated={() => { setShowForm(false); load() }} />}
          {error && (
            <p role="alert" className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-red-700">
              {error}
              <button type="button" onClick={load} className="min-h-[44px] font-semibold text-brand-600 underline">Coba lagi</button>
            </p>
          )}
          {data ? <MeetingAgenda meetings={data.meetings} briefing={briefing} now={now} /> : !error && <AgendaSkeleton />}
        </div>
      </main>
    </div>
  )
}
