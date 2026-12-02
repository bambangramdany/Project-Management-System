'use client'
import { Suspense, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { STATUS_LABEL, THRESHOLDS } from '@/lib/workHistory'

const DIVISI_LABEL = {
  EVENT: 'Event Organizer', CREATIVE: 'Creative', PH: 'Production House', FINANCE_HRGA: 'Finance & HRGA',
}

const FLAG = {
  mixed:        { label: 'Kendala + kurang tanggap', short: 'Campuran',       cls: 'bg-red-50 text-red-700 border-red-200',       dot: 'bg-red-500' },
  unresponsive: { label: 'Indikasi kurang tanggap',  short: 'Kurang tanggap', cls: 'bg-orange-50 text-orange-700 border-orange-200', dot: 'bg-orange-500' },
  blocked:      { label: 'Ada kendala (dilaporkan)', short: 'Kendala',        cls: 'bg-amber-50 text-amber-700 border-amber-200',  dot: 'bg-amber-500' },
  overdue:      { label: 'Lewat deadline, tanpa catatan kendala', short: 'Lewat deadline', cls: 'bg-gray-100 text-gray-700 border-gray-200', dot: 'bg-gray-500' },
  smooth:       { label: 'Lancar',                   short: 'Lancar',         cls: 'bg-green-50 text-green-700 border-green-200',  dot: 'bg-green-500' },
}

const STATUS_CLS = {
  ON_TRACK: 'bg-blue-50 text-blue-700', DELAYED: 'bg-orange-50 text-orange-700',
  HOLD: 'bg-amber-50 text-amber-700', PROBLEM: 'bg-red-50 text-red-700', DONE: 'bg-green-50 text-green-700',
}

function fmtDate(ymd) {
  if (!ymd) return '—'
  return new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function Stat({ label, value, sub, tone = 'text-gray-900' }) {
  return (
    <div className="bg-white rounded-2xl px-4 py-3 border border-gray-100">
      <p className="text-[11px] text-gray-400 font-medium">{label}</p>
      <p className={`text-xl font-black mt-0.5 tabular-nums ${tone}`}>{value ?? '—'}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  )
}

function ItemCard({ a }) {
  const [open, setOpen] = useState(false)
  const f = FLAG[a.flag]
  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full text-left px-4 py-3 hover:bg-gray-50/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 break-words">{a.title}</p>
            {a.category && <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-100">{a.category}</span>}
            <p className="text-[11px] text-gray-400 mt-0.5">
              {a.projectName || (a.kind === 'personal' ? 'Tugas pribadi' : 'Tanpa project')}
              {' · '}{a.isDone ? `Selesai ${fmtDate(a.doneDate)}${a.doneApprox ? ' (perkiraan)' : ''}` : 'Masih berjalan'}
            </p>
          </div>
          <span className={`shrink-0 text-[11px] font-semibold px-2 py-1 rounded-lg border ${f.cls}`}>{f.short}</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-gray-500">
          <span>Lama: <b className="text-gray-800">{a.actualDays} hari</b>{a.plannedDays ? ` / rencana ${a.plannedDays}` : ''}</span>
          {a.overdueDays > 0 && <span className="text-red-600">Lewat deadline {a.overdueDays} hari</span>}
          {a.responseDays !== null && <span>Respons: {a.responseDays} hari</span>}
          {a.trackedDays > 0 && <span>Tanpa update: {a.gapDays}/{a.trackedDays} hari</span>}
          {a.lateUpdates > 0 && <span>Update telat: {a.lateUpdates}×</span>}
        </div>
        {a.reasons.length > 0 && (
          <ul className="mt-2 space-y-0.5">
            {a.reasons.map((r, i) => <li key={i} className="text-[11px] text-gray-600">• {r}</li>)}
          </ul>
        )}
      </button>
      {open && (
        <div className="border-t border-gray-100 px-4 py-3 bg-gray-50/50">
          <p className="text-[11px] text-gray-400 mb-2">
            Diberikan {fmtDate(a.assignedDate)} · Mulai {fmtDate(a.startDate)} · Deadline {fmtDate(a.dueDate)}
          </p>
          {a.timeline.length === 0 ? (
            <p className="text-xs text-gray-400">Belum ada update progress.</p>
          ) : (
            <ol className="space-y-1.5">
              {a.timeline.map((u, i) => (
                <li key={i} className="flex items-start gap-2 text-xs">
                  <span className="w-14 shrink-0 text-gray-400 tabular-nums">{fmtDate(u.date)}</span>
                  <span className={`shrink-0 px-1.5 py-0.5 rounded font-semibold text-[10px] ${STATUS_CLS[u.status] || 'bg-gray-100'}`}>
                    {STATUS_LABEL[u.status] || u.status}
                  </span>
                  <span className="text-gray-700 break-words min-w-0">
                    {u.reason && <b className="text-gray-800">{u.reason}: </b>}
                    {u.note || <span className="text-gray-300">—</span>}
                    {u.late && <span className="ml-1 text-[10px] text-orange-600">(telat)</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}

function RiwayatKerja() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const params = useSearchParams()
  const [users, setUsers] = useState([])
  const [overview, setOverview] = useState(null)
  const [userId, setUserId] = useState(params.get('userId') || '')
  const [days, setDays] = useState(90)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    if (status === 'authenticated' && !['OWNER', 'DIRECTOR'].includes(session.user.role)) router.push('/my-tasks')
  }, [status, session, router])

  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/work-history').then(r => r.ok ? r.json() : { users: [] }).then(d => { setUsers(d.users || []); setOverview(d.overview || null) })
  }, [status])

  useEffect(() => {
    if (!userId) { setData(null); return }
    setLoading(true); setError(''); setFilter('all')
    fetch(`/api/work-history?userId=${encodeURIComponent(userId)}&days=${days}`)
      .then(async r => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || 'Gagal memuat data')
        return d
      })
      .then(setData)
      .catch(e => { setData(null); setError(e.message) })
      .finally(() => setLoading(false))
    const url = new URL(window.location.href)
    url.searchParams.set('userId', userId)
    window.history.replaceState(null, '', url)
  }, [userId, days])

  const s = data?.summary
  const items = (data?.items || []).filter(a => filter === 'all' || a.flag === filter)

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1 text-sm">
              <Link href="/reports" className="text-gray-400 hover:text-gray-600">Laporan Kinerja</Link>
              <span className="text-gray-300">/</span>
              <span className="text-gray-700 font-medium">Riwayat Kerja</span>
            </div>
            <h1 className="text-xl font-bold text-gray-900">Riwayat Kerja</h1>
            <p className="text-sm text-gray-500 mt-0.5">Lama pengerjaan, respons, dan kendala per tugas</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select className="select text-sm" value={userId} onChange={e => setUserId(e.target.value)}>
              <option value="">Pilih anggota tim…</option>
              {Object.entries(users.reduce((g, u) => { (g[u.divisi || 'LAINNYA'] ||= []).push(u); return g }, {})).map(([div, us]) => (
                <optgroup key={div} label={DIVISI_LABEL[div] || div}>
                  {us.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </optgroup>
              ))}
            </select>
            <select className="select text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>
              <option value={30}>30 hari terakhir</option>
              <option value={90}>90 hari terakhir</option>
              <option value={180}>180 hari terakhir</option>
              <option value={365}>1 tahun terakhir</option>
            </select>
          </div>
        </div>

        {!userId && (
          <div className="bg-white rounded-2xl border border-gray-100 px-6 py-8 text-center text-sm text-gray-500">
            Pilih anggota tim untuk melihat riwayat kerjanya.
          </div>
        )}
        {!userId && overview && (overview.completeness.length > 0 || overview.others.length > 0) && (
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
              <p className="text-xs font-semibold text-gray-700 mb-2">Kelengkapan kategori tugas (berjalan + 90 hari terakhir)</p>
              {overview.completeness.map(c => (
                <div key={c.divisi} className="flex items-center justify-between text-xs py-1">
                  <span className="text-gray-700">{DIVISI_LABEL[c.divisi] || c.divisi}</span>
                  <span className={`font-semibold tabular-nums ${c.pct >= 90 ? 'text-green-600' : c.pct >= 60 ? 'text-amber-600' : 'text-red-500'}`}>{c.pct ?? '—'}% <span className="font-normal text-gray-500">({c.filled}/{c.total})</span></span>
                </div>
              ))}
              <p className="text-[11px] text-gray-500 mt-1.5">Finance &amp; HRGA tidak dihitung. Tugas lama terisi saat update berikutnya.</p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
              <p className="text-xs font-semibold text-gray-700 mb-2">Isian “Lainnya” yang sering muncul</p>
              {overview.others.length === 0
                ? <p className="text-xs text-gray-500">Belum ada.</p>
                : overview.others.map(o => (
                  <p key={o.group + o.text} className="text-xs text-gray-700 py-0.5">{o.group} › “{o.text}” <span className={o.count >= 3 ? 'font-semibold text-violet-700' : 'text-gray-500'}>— {o.count}×{o.count >= 3 ? ' · usulkan jadi kategori resmi' : ''}</span></p>
                ))}
            </div>
          </div>
        )}
        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm">{error}</div>}
        {loading && <div className="bg-white rounded-2xl border border-gray-100 px-6 py-12 text-center text-sm text-gray-400 animate-pulse">Memuat…</div>}

        {!loading && data && (
          <>
            <div>
              <p className="text-base font-bold text-gray-900">{data.user.name}</p>
              <p className="text-xs text-gray-400">
                {data.user.jobTitle || data.user.role} · {DIVISI_LABEL[data.user.divisi] || data.user.divisi || '—'} · {fmtDate(data.period.from)} – {fmtDate(data.period.to)}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <Stat label="Tugas dianalisis" value={s.total} sub={`${s.done} selesai · ${s.open} berjalan`} />
              <Stat label="Selesai tepat waktu" value={s.onTimeRate !== null ? `${s.onTimeRate}%` : null}
                sub={s.onTimeBase ? `dari ${s.onTimeBase} tugas ber-deadline` : 'tidak ada deadline'}
                tone={s.onTimeRate === null ? 'text-gray-300' : s.onTimeRate >= 80 ? 'text-green-600' : s.onTimeRate >= 60 ? 'text-amber-600' : 'text-red-500'} />
              <Stat label="Rata-rata lama selesai" value={s.avgActualDays !== null ? `${s.avgActualDays} hari` : null} sub="hari kerja" />
              <Stat label="Median respons" value={s.medianResponseDays !== null ? `${s.medianResponseDays} hari` : null} sub="dibuat → update pertama" />
              <Stat label="Hari tanpa update" value={s.totalGapDays} sub="total semua tugas" tone={s.totalGapDays > 10 ? 'text-orange-600' : 'text-gray-900'} />
              <Stat label="Update telat" value={s.totalLateUpdates} sub="setelah 21:00 WIB" />
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={() => setFilter('all')}
                className={`text-xs px-3 py-1.5 rounded-full border ${filter === 'all' ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-gray-600 border-gray-200'}`}>
                Semua ({s.total})
              </button>
              {Object.entries(FLAG).map(([k, f]) => (
                <button key={k} onClick={() => setFilter(k)} disabled={!s.flags[k]}
                  className={`text-xs px-3 py-1.5 rounded-full border flex items-center gap-1.5 disabled:opacity-40 ${filter === k ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-gray-600 border-gray-200'}`}>
                  <span className={`w-2 h-2 rounded-full ${f.dot}`} />{f.short} ({s.flags[k]})
                </button>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
                <p className="text-xs font-semibold text-green-700 mb-1.5">⚡ Paling cepat dibanding rencana</p>
                {s.fastest.length ? s.fastest.map(t => (
                  <p key={t.id} className="text-xs text-gray-700 py-0.5">{t.title} <span className="text-gray-400">— {t.actualDays}/{t.plannedDays} hari</span></p>
                )) : <p className="text-xs text-gray-400">Belum ada tugas selesai sesuai/lebih cepat dari rencana.</p>}
              </div>
              <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
                <p className="text-xs font-semibold text-red-600 mb-1.5">🐢 Paling molor dibanding rencana</p>
                {s.slowest.length ? s.slowest.map(t => (
                  <p key={t.id} className="text-xs text-gray-700 py-0.5">{t.title} <span className="text-gray-400">— {t.actualDays}/{t.plannedDays} hari</span></p>
                )) : <p className="text-xs text-gray-400">Tidak ada tugas selesai yang melebihi rencana.</p>}
              </div>
            </div>

            {data.byCategory?.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-xs font-semibold text-gray-700">Per kategori — dibanding rata-rata tim</p>
                  <p className="text-[11px] text-gray-500">rata-rata tim = anggota lain, kategori sama, selesai dalam periode ini</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[640px]">
                    <thead><tr className="text-gray-500 border-b border-gray-100">
                      <th className="text-left px-4 py-2 font-medium">Kategori</th>
                      <th className="px-2 py-2 font-medium">Tugas</th>
                      <th className="px-2 py-2 font-medium">Rata-rata {data.user.name}</th>
                      <th className="px-2 py-2 font-medium">Rata-rata tim</th>
                      <th className="px-2 py-2 font-medium">Tepat waktu</th>
                      <th className="text-left px-2 py-2 font-medium">Catatan kendala terakhir</th>
                    </tr></thead>
                    <tbody>{data.byCategory.map(c => {
                      const slower = c.avgDays !== null && c.teamAvgDays !== null && c.avgDays > c.teamAvgDays * 1.25
                      const faster = c.avgDays !== null && c.teamAvgDays !== null && c.avgDays < c.teamAvgDays * 0.8
                      return (
                        <tr key={c.key} className="border-b border-gray-50 text-center align-top">
                          <td className="text-left px-4 py-2 text-gray-800">
                            <span className={c.key === 'Tanpa kategori' ? 'text-gray-500 italic' : 'font-semibold'}>{c.key}</span>
                            {c.others.length > 0 && <span className="block text-[10px] text-gray-500">{c.others.join(', ')}</span>}
                          </td>
                          <td className="py-2">{c.total}<span className="text-gray-500"> ({c.done} selesai)</span></td>
                          <td className={`py-2 font-semibold ${slower ? 'text-red-600' : faster ? 'text-green-600' : 'text-gray-800'}`}>{c.avgDays !== null ? `${c.avgDays} hari` : '—'}</td>
                          <td className="py-2 text-gray-700">{c.teamAvgDays !== null ? `${c.teamAvgDays} hari` : '—'}{c.teamN ? <span className="text-gray-500"> (n={c.teamN})</span> : ''}</td>
                          <td className="py-2">{c.onTimeRate !== null ? `${c.onTimeRate}%` : '—'}</td>
                          <td className="text-left px-2 py-2 text-gray-600">{c.recentNotes.length ? c.recentNotes.map((n, i) => <span key={i} className="block">“{n}”</span>) : '—'}</td>
                        </tr>
                      )
                    })}</tbody>
                  </table>
                </div>
                <p className="px-4 py-2 text-[11px] text-gray-500">Merah = &gt;25% lebih lama dari rata-rata tim; hijau = &gt;20% lebih cepat. Pembanding dengan n kecil (1–2 tugas) belum bisa dijadikan patokan.</p>
              </div>
            )}

            {s.byProject.length > 1 && (
              <details className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <summary className="px-4 py-2.5 text-xs font-semibold text-gray-600 cursor-pointer select-none">Per project ({s.byProject.length})</summary>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[520px]">
                    <thead><tr className="text-gray-400 border-b border-gray-100">
                      <th className="text-left px-4 py-2 font-medium">Project</th>
                      <th className="px-2 py-2 font-medium">Tugas</th><th className="px-2 py-2 font-medium">Selesai</th>
                      <th className="px-2 py-2 font-medium">Rata-rata lama</th><th className="px-2 py-2 font-medium">Lewat deadline</th>
                      <th className="px-2 py-2 font-medium">Kendala</th><th className="px-2 py-2 font-medium">Kurang tanggap</th>
                    </tr></thead>
                    <tbody>{s.byProject.map(p => (
                      <tr key={p.name} className="border-b border-gray-50 text-center">
                        <td className="text-left px-4 py-2 text-gray-800">{p.name}</td>
                        <td>{p.total}</td><td>{p.done}</td><td>{p.avgDays !== null ? `${p.avgDays} hari` : '—'}</td>
                        <td className={p.overdue ? 'text-red-600' : ''}>{p.overdue}</td>
                        <td className={p.blocked ? 'text-amber-600' : ''}>{p.blocked}</td>
                        <td className={p.unresponsive ? 'text-orange-600' : ''}>{p.unresponsive}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            )}

            <div className="space-y-2">
              {items.length === 0
                ? <div className="bg-white rounded-2xl border border-gray-100 px-6 py-10 text-center text-sm text-gray-400">Tidak ada tugas pada periode/filter ini.</div>
                : items.map(a => <ItemCard key={`${a.kind}-${a.id}`} a={a} />)}
            </div>

            <details className="bg-white rounded-2xl border border-gray-100 px-4 py-3 text-[11px] text-gray-500">
              <summary className="cursor-pointer select-none font-semibold text-gray-600">Cara membaca & keterbatasan data</summary>
              <ul className="mt-2 space-y-1 list-disc pl-4">
                <li>Semua hitungan hari = <b>hari kerja</b> (Senin–Jumat). Tugas diurutkan dari yang paling perlu perhatian.</li>
                <li><b>Kendala</b>: ada update berstatus Terlambat/Hold/Bermasalah (catatan wajib diisi) — klik tugas untuk membaca catatannya.</li>
                <li><b>Kurang tanggap</b> jika salah satu: update pertama ≥{THRESHOLDS.slowResponseDays} hari kerja setelah tugas dibuat;
                  ≥{Math.round(THRESHOLDS.gapRatio * 100)}% hari kerja tanpa update (tugas ≥{THRESHOLDS.minTrackedDays} hari);
                  atau ≥{THRESHOLDS.onTrackOverdue}× lapor &quot;Berjalan&quot; padahal sudah lewat deadline.</li>
                <li>&quot;Diberikan&quot; = tanggal tugas ditugaskan ke orang ini (dicatat sejak Des 2026; data lama memakai tanggal tugas dibuat).</li>
                <li>Tanggal selesai bertanda <i>(perkiraan)</i> = data lama yang ditandai selesai tanpa update progress.</li>
                <li>Tugas pribadi rutin mingguan/bulanan/tahunan tidak dianalisis; tugas harian dianalisis jika sudah diberi kategori.</li>
                <li>Angka ini bahan diskusi, bukan vonis: tugas yang lebih rumit dari perkiraan wajar memakan waktu lebih lama.</li>
              </ul>
            </details>
          </>
        )}
      </main>
    </div>
  )
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <RiwayatKerja />
    </Suspense>
  )
}
