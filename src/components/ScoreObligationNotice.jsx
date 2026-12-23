import { kpiDeadlineYmd } from '@/lib/constants'

const fmt = (ymd, opts) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { ...opts, timeZone: 'UTC' })

/** Kewajiban penilaian bulan berjalan: batas pengisian dan akibat bila terlambat. */
export default function ScoreObligationNotice({ period }) {
  const deadline = kpiDeadlineYmd(period)
  return (
    <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900 space-y-2">
      <div>
        <p className="font-semibold">Wajib dilengkapi: penilaian bulan {fmt(`${period}-01`, { month: 'long' })}</p>
        <p>
          Batas pengisian: <span className="font-semibold">{fmt(deadline, { weekday: 'long', day: 'numeric', month: 'long' })}, pukul 23.59 WIB</span>
        </p>
      </div>
      <ul className="list-disc pl-5 space-y-0.5">
        <li><span className="font-semibold">Penilaian Performa:</span> isi Penilaian Diri. Jika ada anggota tim yang Anda nilai, lengkapi juga KPI mereka.</li>
        <li><span className="font-semibold">Penilaian Project:</span> nilai anggota tim di project yang selesai bulan ini. Project yang selesai pada atau sesudah batas ikut batas bulan depan.</li>
      </ul>
      <div>
        <p className="font-semibold">Jika terlambat atau tidak diisi:</p>
        <ul className="list-disc pl-5 space-y-0.5">
          <li>Status Anda menjadi <span className="font-semibold text-red-700">Rapor Merah</span> dan terlihat oleh atasan serta management.</li>
          <li>Penilaian Project yang tidak diisi berpotensi membuat Anda tidak menerima bonus project tersebut.</li>
          <li>Selama Penilaian Diri belum lengkap, nilai dan komentar atasan belum bisa Anda lihat.</li>
        </ul>
      </div>
    </div>
  )
}
