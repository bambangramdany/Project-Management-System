const rupiah = n => 'Rp ' + Math.round(n).toLocaleString('id-ID')

function deadlineText(date) {
  const days = Math.ceil((new Date(date) - new Date()) / 86400000)
  if (days < 0) return `Lewat ${-days} hari`
  return days === 0 ? 'Hari ini' : `${days} hari lagi`
}

/** Tab Finance saat penawaran belum ada di HRD: tidak ada yang perlu diisi di PM. */
export default function HrdWaitingCard({ project }) {
  const number = project.hrdLink?.quotationNumber || project.quotationNumber
  const showDeadline = project.quotationDeadline && ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT'].includes(project.status)
  // Catatan yang terlanjur dibuat di PM tetap bisa dilihat
  const hasOldData = project.projectValue > 0 || project.quotationFileUrl || project.invoiceNumber
  return (
    <section aria-label="Data penawaran" className="card px-6 py-10 flex flex-col items-center text-center">
      <span className="rounded-full bg-amber-100 px-3.5 py-1.5 text-[13px] font-bold text-amber-800">Menunggu data HRD</span>
      <h2 className="mt-4 text-xl font-extrabold text-ink">Data penawaran belum tersedia</h2>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-gray-500">
        Nilai project, HPP, dan pemakaian budget akan tampil otomatis setelah penawaran dilengkapi di aplikasi HRD.
      </p>
      <dl className="mt-7 flex w-full max-w-xl flex-wrap justify-center gap-x-14 gap-y-4 border-t border-gray-200 pt-6">
        <div>
          <dt className="text-[13px] text-gray-500">Nomor quotation</dt>
          <dd className="mt-1 text-[15px] font-bold text-ink break-all">{number || 'Belum terbit'}</dd>
        </div>
        {showDeadline && (
          <div>
            <dt className="text-[13px] text-gray-500">Target kirim penawaran</dt>
            <dd className="mt-1 text-[15px] font-bold text-ink">{deadlineText(project.quotationDeadline)}</dd>
          </div>
        )}
      </dl>
      {hasOldData && (
        <p className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-gray-500">
          <span>Catatan lama di PM:</span>
          {project.projectValue > 0 && <span>Nilai {rupiah(project.projectValue)}</span>}
          {project.invoiceNumber && <span>Invoice {project.invoiceNumber}</span>}
          {project.quotationFileUrl && (
            <a href={project.quotationFileUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
              File quotation
            </a>
          )}
        </p>
      )}
    </section>
  )
}
