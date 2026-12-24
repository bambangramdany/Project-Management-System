'use client'
import WaMessageEditor from '@/components/WaMessageEditor'

const fmtLast = iso => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })

// Daftar semua pesan WA lewat Fonnte (isi dari lib/waCatalog.js). Pesan grup bisa diubah teksnya atau dimatikan.
export default function WaCatalog({ sections, logOk, messages, post, onConfig }) {
  return (
    <div className="card p-4 sm:p-5 space-y-2">
      <div>
        <h2 className="text-base font-semibold text-gray-900">Semua pesan WA lewat Fonnte</h2>
        <p className="text-sm text-gray-500">Jam dalam WIB. Tap satu bagian untuk melihat isinya.</p>
        {!logOk && <p className="text-sm text-red-600">Riwayat kirim belum bisa dibaca, jadi waktu terakhir terkirim tidak ditampilkan.</p>}
      </div>
      <div className="divide-y divide-gray-100">
        {sections.map((s, i) => (
          <details key={s.key} open={i === 0}>
            <summary className="cursor-pointer py-3 text-sm font-semibold text-gray-900">
              {s.label} <span className="font-normal text-gray-500">({s.items.length})</span>
            </summary>
            <p className="text-sm text-gray-500">{s.note}</p>
            <ul className="divide-y divide-gray-100 pb-2">
              {s.items.map(m => (
                <li key={m.name} className="py-3 text-sm space-y-0.5">
                  <p className="font-semibold text-gray-900">{m.name}</p>
                  <p className="text-gray-700">{m.when}</p>
                  <p className="text-gray-600">Ke: {m.to}</p>
                  <p className="text-gray-600">Isi: {m.about}</p>
                  {messages[m.edit] && <WaMessageEditor id={m.edit} message={messages[m.edit]} post={post} onConfig={onConfig} />}
                  {logOk && <p className="text-xs text-gray-500">{m.lastSent ? `Terakhir terkirim ${fmtLast(m.lastSent)}` : 'Belum ada catatan terkirim'}</p>}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </div>
  )
}
