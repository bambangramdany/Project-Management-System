'use client'
import Link from 'next/link'
import clsx from 'clsx'
import { PageHeading, Section } from '@/components/MyTasksLayout'
import RoomCard, { BackLink } from '@/components/RoomCard'
import { briefingPhase, clockWIB, dayTitle, dayWIB, nextBriefingDay } from '@/lib/meetingTime'

const SCHEDULE = [
  { clock: '07.30', title: 'Ruang dibuka', text: 'Masuk ruang otomatis tercatat sebagai check-in pagi.' },
  { clock: '08.00', title: 'Briefing mulai', text: 'Berhalangan hadir? Kabari HRD sebelum jam ini.' },
  { clock: '08.10', title: 'Ruang ditutup', text: 'Karyawan yang belum masuk dicatat mangkir.' },
  { clock: '08.30', title: 'Briefing selesai', text: 'Ruang ditutup untuk semua, termasuk Direksi.' },
]

const AGENDA = [
  'Rekap singkat kerjaan kemarin: apa yang sudah selesai dan yang belum.',
  'Cek rencana hari ini dan kendala yang perlu dibantu.',
  'Sepakati langkah berikutnya dan siapa yang mengerjakan.',
]

/** Halaman sebelum masuk ruang Morning Briefing. info = jawaban /api/briefing/status. */
export default function BriefingLobby({ info, loadError, onRetry, now, joinError, onJoin, waiting }) {
  // Yang masih tercatat di ruang tetap boleh masuk lagi setelah 08.30, jadi jadwalnya tetap hari ini.
  const day = info?.allowed ? dayWIB(now) : nextBriefingDay(now)
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
      <BackLink href="/meeting">Semua meeting</BackLink>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <PageHeading title="Morning Briefing WTM">Setiap hari kerja. Sabtu, Minggu, dan hari libur di kalender HRD tidak ada briefing.</PageHeading>
        {info?.canSeeRekap && (
          <Link href="/briefing/rekap" className="btn-secondary inline-flex min-h-[44px] items-center">Rekap kehadiran</Link>
        )}
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-12">
        <aside className="min-w-0 lg:order-last">
          <RoomCard day={dayTitle(day, now)} start="08.00" end="08.30">
            {loadError ? (
              <div role="alert" className="mt-4 border-t border-gray-200 pt-4 text-sm">
                <p className="font-medium text-red-700">{loadError}</p>
                <button type="button" onClick={onRetry} className="btn-secondary mt-3 min-h-[44px]">Coba lagi</button>
              </div>
            ) : !info ? (
              <p role="status" className="mt-4 border-t border-gray-200 pt-4 text-sm text-gray-600">Memeriksa status ruang…</p>
            ) : info.allowed ? (
              <>
                <button type="button" onClick={onJoin} className="btn-primary mt-4 min-h-[48px] w-full">Masuk ruang</button>
                <p className="mt-2.5 text-[13px] leading-5 text-gray-600">
                  {info.direksi ? 'Direksi bisa langsung masuk.' : 'Rencana kerja hari ini sudah terisi, kamu bisa masuk.'}
                </p>
              </>
            ) : (
              <div className="mt-4 border-t border-gray-200 pt-4"><Blocked info={info} waiting={waiting} /></div>
            )}
            {info && (info.allowed || info.onlineNow > 0) && (
              <p className="mt-1 text-[13px] leading-5 text-gray-600">
                {info.onlineNow > 0 ? `${info.onlineNow} orang sedang di ruang.` : 'Belum ada yang di ruang.'}
              </p>
            )}
            {joinError && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{joinError}</p>}
          </RoomCard>
        </aside>

        <div className="min-w-0 space-y-9">
          <Section title="Jam briefing">
            <Schedule now={now} />
          </Section>
          <Section title="Yang dibahas">
            <ol className="divide-y divide-gray-200 border-y border-gray-200">
              {AGENDA.map((text, i) => (
                <li key={text} className="flex gap-4 py-3 text-[15px] leading-6 text-gray-800">
                  <span className="w-4 shrink-0 font-bold tabular-nums text-brand-600" aria-hidden="true">{i + 1}</span>{text}
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>
    </main>
  )
}

// Jam yang sedang berjalan diberi tanda "Sekarang", hanya di hari kerja antara 07.30 dan 08.30.
function Schedule({ now }) {
  const phase = briefingPhase(now)
  const running = phase === 'open' || phase === 'closed'
  const clock = clockWIB(now)
  const current = running ? SCHEDULE.filter(s => s.clock <= clock).pop() : null
  return (
    <ol className="card divide-y divide-gray-100 overflow-hidden">
      {SCHEDULE.map(s => (
        <li key={s.clock} aria-current={s === current ? 'step' : undefined}
          className={clsx('grid grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-x-4 px-4 py-3.5 sm:px-5', s === current && 'bg-brand-50')}>
          <span className="text-xl font-extrabold leading-6 tracking-tight tabular-nums text-ink">{s.clock}</span>
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold leading-6 text-ink">{s.title}</span>
            <span className="block text-[13px] leading-5 text-gray-600">{s.text}</span>
          </span>
          {s === current && <span className="text-[13px] font-semibold leading-6 text-brand-600">Sekarang</span>}
        </li>
      ))}
    </ol>
  )
}

function Note({ title, tone = 'text-ink', children }) {
  return (
    <>
      <p className={clsx('text-sm font-semibold', tone)}>{title}</p>
      <div className="mt-1 text-sm leading-6 text-gray-600">{children}</div>
    </>
  )
}

// Alasan tombol masuk belum ada, sesuai `reason` dari checkBriefingGate di lib/briefing.js.
function Blocked({ info, waiting }) {
  switch (info.reason) {
    case 'NO_TASK':
      return <NoTask waiting={waiting} />
    case 'NOT_OPEN':
      return (
        <Note title="Ruang dibuka pukul 07.30 WIB">
          <p>Tombol masuk muncul sendiri di sini.</p>
          {!info.direksi && info.todayTasks < 1 && (
            <p className="mt-2">Sambil menunggu, tulis rencana kerja hari ini di <Link href="/my-tasks" className="font-semibold text-brand-600 underline">halaman Tugas</Link>. Kamu baru bisa masuk setelah rencananya terisi.</p>
          )}
        </Note>
      )
    case 'CLOSED':
      return <Note title="Ruang briefing sudah ditutup" tone="text-red-700">Ruang ditutup pukul 08.10 WIB. Bila berhalangan hadir, kabari HRD.</Note>
    case 'ENDED':
      return <Note title="Briefing hari ini sudah selesai">Jadwal di atas adalah briefing berikutnya.</Note>
    case 'HOLIDAY':
      return <Note title={`Hari ini libur${info.holiday ? `: ${info.holiday}` : ''}`}>Jadwal di atas adalah briefing berikutnya. Untuk meeting lain, pakai <Link href="/meeting" className="font-semibold text-brand-600 underline">menu Meeting</Link>.</Note>
    case 'IMPERSONATING':
      return <Note title="Mode pengawasan">Masuk briefing hanya bisa dari akun sendiri.</Note>
    case 'NOT_CONFIGURED':
      return <Note title="Meeting belum disetel">Kunci JaaS (JAAS_APP_ID, JAAS_KEY_ID, JAAS_PRIVATE_KEY) belum dipasang di Vercel. Sementara itu briefing tetap lewat Zoom.</Note>
    case 'KEY_FORMAT':
      return <Note title="Private key JaaS tidak terbaca" tone="text-red-700">Isi JAAS_PRIVATE_KEY di Vercel belum lengkap atau rusak. Salin ulang seluruh isi file private key, dari baris BEGIN sampai END, lalu deploy ulang.</Note>
    default:
      return <Note title="Belum bisa masuk ruang">Muat ulang halaman ini. Kalau masih sama, kabari admin aplikasi.</Note>
  }
}

function NoTask({ waiting }) {
  const { confirming, setConfirming, busy, error, onConfirm } = waiting
  if (confirming) {
    return (
      <Note title="Semua tugasmu sudah selesai?">
        <p>Hari ini kamu akan tercatat &quot;Menunggu brief&quot; di halaman Tugas, dan PM bisa melihatnya.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onConfirm} disabled={busy} className="btn-primary min-h-[44px]">{busy ? 'Menyimpan…' : 'Ya, menunggu brief'}</button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="btn-secondary min-h-[44px]">Batal</button>
        </div>
        {error && <p role="alert" className="mt-3 font-medium text-red-700">{error}</p>}
      </Note>
    )
  }
  return (
    <Note title="Isi rencana kerja hari ini dulu" tone="text-amber-800">
      <p>Tulis apa yang akan kamu kerjakan hari ini, supaya bisa dibahas saat briefing. Setelah terisi, kamu bisa masuk ruang.</p>
      <Link href="/my-tasks" className="btn-primary mt-4 flex min-h-[48px] items-center justify-center">Isi di halaman Tugas</Link>
      <button type="button" onClick={() => setConfirming(true)} className="mt-1 min-h-[44px] w-full text-sm font-semibold text-brand-600 hover:underline">Tugas habis, menunggu brief</button>
    </Note>
  )
}
