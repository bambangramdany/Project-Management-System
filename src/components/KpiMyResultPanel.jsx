'use client'
import { useEffect, useState } from 'react'
import { getKpiByRole, KPI_GROUPS, MASUKAN_PREFIX, isScoredKpi, resolveKpiPeriod } from '@/lib/constants'
import KpiEvaluationCard from '@/components/KpiEvaluationCard'
import LoadError from '@/components/LoadError'

const GROUP_ORDER = ['individu', 'tim', 'leadership', 'role']

// Satu kolom di HP: nama kriteria di baris sendiri, grafik dan angka di bawahnya.
const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_2rem_3rem_3rem] sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_2.5rem_3.5rem_3.5rem] items-center gap-x-2 sm:gap-x-3 px-3'

// Posisi nilai 1–5 pada garis skala, dalam persen
const scalePos = v => ((v - 1) / 4) * 100

const fmtScore = v => (v == null ? '-' : String(Math.round(v * 10) / 10))

// Isi samaran untuk nilai yang terkunci. Angka aslinya tidak dikirim server.
const Blurred = ({ children }) => <span aria-hidden="true" className="inline-block blur-[5px] select-none">{children}</span>

const average = values => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

function monthLabel(period) {
  const [y, m] = period.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

// Grafik titik: atasan = bulatan penuh, diri sendiri = lingkaran, garis = selisih.
// Angkanya sudah tertulis di kolom sebelah, jadi grafik disembunyikan dari pembaca layar.
function ScoreTrack({ self, sup, locked }) {
  return (
    <div aria-hidden="true" className="relative h-5 mx-2.5">
      <span className="absolute inset-x-0 top-[9px] h-0.5 bg-gray-200" />
      {[1, 2, 3, 4, 5].map(n => (
        <span key={n} className="absolute top-[7px] w-px h-1.5 bg-gray-300" style={{ left: `${scalePos(n)}%` }} />
      ))}
      {self != null && sup != null && (
        <span className="absolute top-2 h-1 bg-brand-200" style={{ left: `${scalePos(Math.min(self, sup))}%`, width: `${(Math.abs(self - sup) / 4) * 100}%` }} />
      )}
      {sup != null && (
        <span className="absolute top-1 w-3 h-3 -translate-x-1/2 rounded-full bg-brand" style={{ left: `${scalePos(sup)}%` }} />
      )}
      {locked && <span className="absolute top-1 w-3 h-3 -translate-x-1/2 rounded-full bg-brand blur-[3px]" style={{ left: '50%' }} />}
      {self != null && (
        <span className="absolute top-px w-[18px] h-[18px] -translate-x-1/2 rounded-full border-[3px] border-amber-600" style={{ left: `${scalePos(self)}%` }} />
      )}
    </div>
  )
}

function Stat({ label, value, unit, note, color = 'text-ink' }) {
  return (
    <div className="bg-white px-3 py-2">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${color}`}>
        {value}{unit && <span className="text-xs font-medium text-gray-500"> {unit}</span>}
      </p>
      {note && <p className="text-xs text-gray-500">{note}</p>}
    </div>
  )
}

function priorityFromGaps(selfData, supData, kpiDefs) {
  let maxAbsGap = 0
  let compared = 0
  kpiDefs.forEach(def => {
    const s = selfData[def.key]
    const v = supData[def.key]
    if (s != null && v != null) {
      compared += 1
      maxAbsGap = Math.max(maxAbsGap, Math.abs(s - v))
    }
  })
  if (!compared) return null
  if (maxAbsGap >= 2) return { level: 'Tinggi', color: 'text-red-700' }
  if (maxAbsGap >= 1) return { level: 'Sedang', color: 'text-amber-700' }
  return { level: 'Rendah', color: 'text-green-700' }
}

export default function KpiMyResultPanel({ session, period: periodProp, onSelfAssess }) {
  const period = periodProp || resolveKpiPeriod()
  // Hasil disimpan bersama bulan yang diminta, supaya bulan lama tidak tampil di bawah bulan yang baru dipilih
  const [result, setResult] = useState(null) // { requested, shown, assessments, error }
  const [reloadKey, setReloadKey] = useState(0)
  const [showEvaluation, setShowEvaluation] = useState(false)

  useEffect(() => {
    if (!session?.user?.id) return
    let cancelled = false

    const fetchPeriod = async p => {
      const r = await fetch(`/api/kpi?userId=${session.user.id}&period=${p}`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const data = await r.json()
      return Array.isArray(data) ? data : []
    }

    // Bulan yang dipilih belum ada datanya: cari mundur sampai 6 bulan
    const load = async () => {
      const [yr, mo] = period.split('-').map(Number)
      for (let i = 0; i <= 6; i++) {
        const d = new Date(Date.UTC(yr, mo - 1 - i, 1))
        const p = d.toISOString().slice(0, 7)
        const data = await fetchPeriod(p)
        if (cancelled) return
        if (data.length) return setResult({ requested: period, shown: p, assessments: data })
      }
      setResult({ requested: period, shown: period, assessments: [] })
    }

    setResult(null)
    // Kolom bulan yang dikosongkan tidak punya periode untuk diambil
    if (!/^\d{4}-\d{2}$/.test(period)) return
    load().catch(() => { if (!cancelled) setResult({ requested: period, error: true }) })
    return () => { cancelled = true }
  }, [session?.user?.id, period, reloadKey])

  if (!result || result.requested !== period) return <p className="text-sm text-gray-500 text-center py-6">Memuat...</p>
  if (result.error) return <LoadError what="penilaian" className="py-6" onRetry={() => setReloadKey(k => k + 1)} />

  const { assessments, shown } = result
  if (!assessments.length) return (
    <div className="text-center py-6 text-gray-500 space-y-1">
      <p className="text-sm font-medium">Belum ada penilaian untuk periode ini</p>
      {onSelfAssess
        ? <button onClick={() => onSelfAssess(period)} className="text-xs text-brand-600 underline hover:text-brand-800">Isi self-assessment sekarang</button>
        : <p className="text-xs">Isi self-assessment di tab "Penilaian Performa" dan tunggu supervisor mengisi penilaian mereka.</p>
      }
    </div>
  )

  const kpiDefs = getKpiByRole(session.user.role).filter(it => !it.auto && !it.key.startsWith(MASUKAN_PREFIX))

  // Split by evaluator: self vs supervisors
  const selfRecords = assessments.filter(a => a.evaluatorId === session.user.id)
  const othersRecords = assessments.filter(a => a.evaluatorId !== session.user.id && isScoredKpi(a))
  const supRecords  = othersRecords.filter(a => !a.locked)
  const lockedRecords = othersRecords.filter(a => a.locked)
  const locked = lockedRecords.length > 0
  const lockedKeys = new Set(lockedRecords.map(a => a.kpiKey))
  const selfProgress = lockedRecords[0]?.selfProgress
  const masukanRecords = assessments.filter(a => a.kpiKey.startsWith(MASUKAN_PREFIX) && a.evaluatorId !== session.user.id)

  // Build score maps: key → score
  const selfMap = {}
  selfRecords.filter(isScoredKpi).forEach(a => { selfMap[a.kpiKey] = a.score })

  // Average supervisor scores per key
  const supSum = {}, supCnt = {}
  supRecords.forEach(a => {
    supSum[a.kpiKey] = (supSum[a.kpiKey] || 0) + a.score
    supCnt[a.kpiKey] = (supCnt[a.kpiKey] || 0) + 1
  })
  const supMap = {}
  Object.keys(supSum).forEach(k => { supMap[k] = supSum[k] / supCnt[k] })

  const hasSelf = selfRecords.some(isScoredKpi)
  const hasSup  = supRecords.length > 0
  const hasRating = hasSup || locked

  const priority = priorityFromGaps(selfMap, supMap, kpiDefs)

  // Group defs
  const grouped = {}
  kpiDefs.forEach(it => {
    const g = it.group || 'role'
    if (!grouped[g]) grouped[g] = []
    grouped[g].push(it)
  })

  const supervisorNames = [...new Set(othersRecords.map(a => a.evaluator?.name).filter(Boolean))]

  const selfValues = kpiDefs.map(d => selfMap[d.key]).filter(v => v != null)
  const supValues = kpiDefs.map(d => supMap[d.key]).filter(v => v != null)
  const gaps = kpiDefs
    .filter(d => selfMap[d.key] != null && supMap[d.key] != null)
    .map(d => selfMap[d.key] - supMap[d.key])
  const widestGap = gaps.reduce((widest, g) => (widest == null || Math.abs(g) > Math.abs(widest) ? g : widest), null)
  const signed = g => (g == null ? '-' : `${g > 0 ? '+' : ''}${fmtScore(g)}`)

  return (
    <div className="space-y-3">
      {shown !== period && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Belum ada penilaian untuk {monthLabel(period)}. Yang tampil di bawah adalah penilaian <strong>{monthLabel(shown)}</strong>.
        </p>
      )}

      {locked && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <p>
            <strong>Nilai atasan masih tertutup.</strong> Lengkapi Penilaian Diri {monthLabel(shown)} untuk membukanya
            {selfProgress && ` (${selfProgress.missing} dari ${selfProgress.total} kriteria belum diisi)`}.
          </p>
          {onSelfAssess && (
            <button type="button" onClick={() => onSelfAssess(shown)} className="btn-primary text-xs shrink-0">
              Isi Penilaian Diri
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden">
        <Stat label="Nilai atasan (rata-rata)" value={locked ? <Blurred>3.0</Blurred> : average(supValues)?.toFixed(1) ?? '-'} unit="/ 5" note={locked ? 'Terkunci' : `${supValues.length} dari ${kpiDefs.length} kriteria`} />
        <Stat label="Nilai diri (rata-rata)" value={average(selfValues)?.toFixed(1) ?? '-'} unit="/ 5" note={`${selfValues.length} dari ${kpiDefs.length} kriteria`} />
        <Stat label="Selisih terbesar" value={signed(widestGap)} color={Math.abs(widestGap) >= 2 ? 'text-red-700' : 'text-ink'} />
        <Stat label="Prioritas evaluasi" value={priority?.level ?? '-'} color={priority?.color} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-500">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full border-2 border-amber-600" />Diri sendiri</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-brand" />Atasan</span>
        {hasRating
          ? <span>Dinilai oleh: <span className="font-medium text-gray-700">{supervisorNames.join(', ')}</span></span>
          : <span>Menunggu penilaian atasan</span>}
        {!hasSelf && !locked && (
          onSelfAssess
            ? <button onClick={() => onSelfAssess(shown)} className="text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5 hover:bg-amber-100 transition-colors">
                ⚠ Belum isi self-assessment, klik untuk mengisi
              </button>
            : <span className="text-amber-800">⚠ Belum isi self-assessment</span>
        )}
        <span className="sm:ml-auto">Skala 1–5 · Selisih = diri − atasan</span>
      </div>

      <div className={`${ROW_GRID} text-xs font-bold text-gray-500`}>
        <span>Kriteria</span>
        <div aria-hidden="true" className="hidden sm:block relative h-4 mx-2.5">
          {[1, 2, 3, 4, 5].map(n => (
            <span key={n} className="absolute -translate-x-1/2" style={{ left: `${scalePos(n)}%` }}>{n}</span>
          ))}
        </div>
        <span className="text-center">Diri</span>
        <span className="text-center">Atasan</span>
        <span className="text-center">Selisih</span>
      </div>

      {GROUP_ORDER.filter(g => grouped[g]).map(groupKey => {
        const meta = KPI_GROUPS[groupKey]
        const groupDefs = grouped[groupKey]
        const masukanKey = `${MASUKAN_PREFIX}${groupKey}`
        const masukanList = masukanRecords.filter(a => a.kpiKey === masukanKey && (a.comment || a.locked))

        return (
          <div key={groupKey}>
            <p className="text-xs font-bold text-brand-700 bg-brand-50 rounded-md px-3 py-1">{meta?.label || groupKey}</p>
            <div className="divide-y divide-gray-100">
              {groupDefs.map(def => {
                const selfScore = selfMap[def.key]
                const supScore  = supMap[def.key]
                const gap = (selfScore != null && supScore != null) ? selfScore - supScore : null
                const isHighGap = gap != null && Math.abs(gap) >= 2
                const isLocked = lockedKeys.has(def.key)
                const supComments = supRecords.filter(a => a.kpiKey === def.key && a.comment)

                return (
                  <div key={def.key} className={`py-1.5 ${isHighGap ? 'bg-red-50' : ''}`}>
                    <div className={ROW_GRID}>
                      <p className="col-span-full sm:col-span-1 text-xs text-gray-700 leading-snug">{def.label}</p>
                      <ScoreTrack self={selfScore} sup={supScore} locked={isLocked} />
                      <span className="text-center text-sm tabular-nums text-gray-600">{fmtScore(selfScore)}</span>
                      <span className="text-center text-sm tabular-nums font-bold text-ink">{isLocked ? <><Blurred>3</Blurred><span className="sr-only">terkunci</span></> : fmtScore(supScore)}</span>
                      <span className={`text-center text-sm tabular-nums ${isHighGap ? 'font-bold text-red-700' : gap ? 'font-bold text-ink' : 'text-gray-500'}`}>{signed(gap)}</span>
                    </div>

                    {supComments.length > 0 && (
                      <div className="mt-1 px-3 space-y-1">
                        {supComments.map(a => (
                          <p key={a.id} className="text-xs text-gray-500 pl-2 border-l-2 border-gray-200">
                            {a.evaluator?.name}: {a.comment}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {masukanList.some(a => a.locked) && (
              <div className="px-3 py-2 bg-brand-50 border border-brand-100 rounded-md">
                <p className="text-xs font-semibold text-brand-700 mb-0.5">Masukan Atasan</p>
                <p className="text-xs text-gray-700"><Blurred>Masukan dari atasan untuk bagian ini masih tertutup.</Blurred><span className="sr-only">terkunci</span></p>
              </div>
            )}

            {masukanList.some(a => !a.locked) && (
              <div className="px-3 py-2 bg-brand-50 border border-brand-100 rounded-md">
                <p className="text-xs font-semibold text-brand-700 mb-0.5">Masukan Atasan</p>
                {masukanList.filter(a => !a.locked).map(a => (
                  <p key={a.id} className="text-xs text-gray-700">
                    {a.evaluator?.name && <span className="font-medium">{a.evaluator.name}: </span>}
                    {a.comment}
                  </p>
                ))}
              </div>
            )}
          </div>
        )
      })}

      {(() => {
        const selfMasukan = selfRecords.filter(a => a.kpiKey.startsWith(MASUKAN_PREFIX) && a.comment)
        if (!selfMasukan.length) return null
        return (
          <div className="border border-brand-100 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-brand-50 border-b border-brand-100">
              <p className="text-xs font-bold text-brand-700">Catatan dari Kamu (Self-Assessment)</p>
            </div>
            <div className="px-3 py-2.5 space-y-1.5">
              {selfMasukan.map(a => (
                <p key={a.id} className="text-xs text-gray-700">
                  <span className="text-xs text-gray-400 font-medium uppercase mr-1.5">
                    {a.kpiKey.replace(MASUKAN_PREFIX, '')}:
                  </span>
                  {a.comment}
                </p>
              ))}
            </div>
          </div>
        )
      })()}

      {/* Evaluation & recommendations — visible to member for their own data */}
      {hasSup && !locked && (
        <div className="border border-brand-100 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowEvaluation(v => !v)}
            aria-expanded={showEvaluation}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-brand-50 text-left text-xs font-bold text-brand-700 hover:bg-brand-100 transition-colors"
          >
            Evaluasi & Rekomendasi Pengembangan
            <span aria-hidden="true">{showEvaluation ? '▲' : '▼'}</span>
          </button>
          {showEvaluation && (
            <div className="px-3 py-3">
              <KpiEvaluationCard
                user={session.user}
                assessments={assessments}
                canEdit={false}
                session={session}
                hideTitle
              />
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-gray-500 text-center pt-1">
        Periode {monthLabel(shown)} · Diri = penilaian diri sendiri · Atasan = rata-rata penilaian dari supervisor
      </p>
    </div>
  )
}
