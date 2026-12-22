'use client'
import Link from 'next/link'
import clsx from 'clsx'
import { briefingPhase, clockWIB, dayTitle, dayWIB, durationLabel, endOf, meetingPhase, meetingWindow, nextBriefingDay } from '@/lib/meetingTime'

const PHASE_NOTE = { ready: 'Segera mulai', live: 'Sedang berlangsung', over: 'Lewat jadwal, ruang masih dibuka' }

// Keterangan di baris Morning Briefing. status = jawaban /api/briefing/status (null bila gagal dimuat).
function briefingState(status, now) {
  if (dayWIB(now) !== nextBriefingDay(now)) return {}
  const phase = briefingPhase(now)
  if (phase === 'before') return { wait: 'Ruang dibuka 07.30' }
  if (status?.allowed) return { enter: true, note: status.onlineNow > 0 ? `${status.onlineNow} orang di ruang` : '' }
  if (status?.reason === 'NO_TASK') return { note: 'Isi rencana kerja hari ini dulu', warn: true }
  if (status?.reason === 'CLOSED') return { wait: 'Ruang sudah ditutup' }
  return {}
}

/** Agenda per hari: Morning Briefing berikutnya dan semua meeting milik user, urut jam. */
export default function MeetingAgenda({ meetings, briefing, now }) {
  const items = [
    { key: 'briefing', day: nextBriefingDay(now), clock: '08.00', isBriefing: true },
    ...meetings
      .filter(m => meetingPhase(m, now) !== 'ended')
      .map(m => ({ key: m.id, day: dayWIB(m.startAt), clock: clockWIB(m.startAt), meeting: m })),
  ].sort((a, b) => a.day.localeCompare(b.day) || a.clock.localeCompare(b.clock))
  const today = dayWIB(now)
  const days = [...new Set([today, ...items.map(i => i.day)])].sort()

  return (
    <div className="card overflow-hidden divide-y divide-gray-200">
      {days.map(day => {
        const title = dayTitle(day, now)
        const list = items.filter(i => i.day === day)
        return (
          <section key={day} aria-labelledby={`hari-${day}`} className="md:grid md:grid-cols-[12rem_minmax(0,1fr)]">
            <h2 id={`hari-${day}`} className="flex items-baseline gap-x-2 px-4 pb-2 pt-4 sm:px-5 md:block md:py-3.5">
              <span className="text-base font-bold text-ink md:block">{title.name}</span>
              <span className="text-[13px] font-normal text-gray-500 md:mt-0.5 md:block">{title.date}</span>
            </h2>
            {list.length === 0 ? (
              <p className="px-4 pb-4 text-sm leading-6 text-gray-600 sm:px-5 md:py-3.5">
                {briefingPhase(now) === 'ended' ? 'Morning Briefing sudah selesai. Tidak ada meeting lagi hari ini.' : 'Tidak ada meeting hari ini.'}
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 pb-1.5 md:pb-0">
                {list.map(i => (
                  <li key={i.key}>
                    {i.isBriefing ? <BriefingRow {...briefingState(briefing, now)} /> : <MeetingRow meeting={i.meeting} now={now} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function MeetingRow({ meeting: m, now }) {
  const phase = meetingPhase(m, now)
  const people = `${m.participantCount} peserta, dibuat ${m.isCreator ? 'kamu' : m.createdByName}`
  return (
    <Row
      href={`/meeting/${m.id}`}
      start={clockWIB(m.startAt)}
      length={durationLabel(m.durationMin)}
      until={clockWIB(endOf(m))}
      title={m.title}
      detail={m.presentasi ? `${people}, Mode Presentasi` : people}
      note={PHASE_NOTE[phase]}
      enter={phase !== 'soon'}
      wait={`Ruang dibuka ${clockWIB(meetingWindow(m).opensAt)}`}
    />
  )
}

function BriefingRow(state) {
  return (
    <Row href="/briefing" start="08.00" length="30 menit" until="08.30" title="Morning Briefing WTM" detail="setiap hari kerja, semua tim" {...state} />
  )
}

function Row({ href, start, length, until, title, detail, note, warn, enter, wait }) {
  return (
    <Link
      href={href}
      className={clsx(
        'group grid min-h-[76px] grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 px-4 py-3.5 transition-colors sm:grid-cols-[4rem_minmax(0,1fr)_auto] sm:px-5',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
        enter ? 'bg-brand-50 hover:bg-brand-100' : 'hover:bg-gray-50 active:bg-gray-100'
      )}
    >
      <span className="self-start sm:self-center">
        <span className="block text-xl font-extrabold leading-6 tracking-tight tabular-nums text-ink">{start}</span>
        <span className="block text-[13px] leading-5 tabular-nums text-gray-500"><span className="sr-only">sampai </span><span aria-hidden="true">s.d. </span>{until}</span>
      </span>
      <span className="min-w-0">
        <span className="block break-words text-[15px] font-semibold leading-snug text-ink group-hover:underline">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-5 text-gray-500">{length}, {detail}</span>
        {note && <span className={clsx('block text-[13px] font-semibold leading-5', warn ? 'text-amber-800' : 'text-brand-600')}>{note}</span>}
      </span>
      <span className="col-start-2 sm:col-start-3">
        {enter
          ? <span className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white group-hover:bg-brand-700 sm:min-h-[40px]">Masuk ruang</span>
          : wait
            ? <span className="text-[13px] tabular-nums text-gray-600">{wait}</span>
            : <span className="text-sm font-semibold text-brand-600">Buka</span>}
      </span>
    </Link>
  )
}

export function AgendaSkeleton() {
  return (
    <div className="card divide-y divide-gray-200" role="status">
      <span className="sr-only">Memuat jadwal meeting</span>
      {[0, 1].map(i => (
        <div key={i} className="flex animate-pulse gap-4 px-4 py-5 sm:px-5" aria-hidden="true">
          <span className="h-9 w-28 rounded-lg bg-gray-100 md:mr-12" />
          <span className="h-9 w-16 rounded-lg bg-gray-100" />
          <span className="h-9 flex-1 rounded-lg bg-gray-100" />
        </div>
      ))}
    </div>
  )
}
