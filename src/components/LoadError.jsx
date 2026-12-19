'use client'

export default function LoadError({ what = 'data', onRetry, className = 'py-10' }) {
  return (
    <div role="alert" className={`${className} px-5 text-center`}>
      <p className="text-sm font-semibold text-gray-800">Gagal memuat {what}.</p>
      <p className="text-sm text-gray-600 mt-1">Cek koneksi internet lalu coba lagi. Kalau masih gagal, kabari admin aplikasi.</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary mt-3">Coba lagi</button>
      )}
    </div>
  )
}
