'use client'
import { useEffect, useState } from 'react'
import WaCatalog from '@/components/WaCatalog'

// Pengaturan › Grup WA: grup yang menerima pengingat 08.00 & 17.00, daftar Mangkir 13.00, ringkasan laporan malam 21.00, dan pengingat Penilaian Diri & KPI lewat Fonnte.
export default function WaGroupPanel() {
  const [selected, setSelected] = useState(undefined)
  const [catalog, setCatalog] = useState(null) // { sections, logOk }
  const [list, setList] = useState(null) // { ok, groups, reason, device }
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [confirmTest, setConfirmTest] = useState(false)
  const [evening, setEvening] = useState('') // pratinjau laporan malam

  useEffect(() => {
    fetch('/api/admin/wa-group').then(r => r.json()).then(d => {
      setSelected(d.selected || null)
      if (d.catalog) setCatalog({ sections: d.catalog, logOk: d.logOk })
    }).catch(() => setSelected(null))
  }, [])

  async function post(body) {
    const res = await fetch('/api/admin/wa-group', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Gagal')
    return data
  }

  async function loadGroups() {
    setBusy('list'); setMsg('')
    try { setList(await post({ action: 'list' })) } catch (e) { setMsg(e.message) }
    setBusy('')
  }

  async function choose(g) {
    setBusy(g.id); setMsg('')
    try { const d = await post({ action: 'select', id: g.id }); setSelected(d.selected); setMsg(`Grup "${g.name}" dipilih.`) } catch (e) { setMsg(e.message) }
    setBusy('')
  }

  async function clear() {
    setBusy('clear'); setMsg('')
    try { await post({ action: 'clear' }); setSelected(null); setMsg('Pengingat ke grup WA dimatikan.') } catch (e) { setMsg(e.message) }
    setBusy('')
  }

  async function sendTest() {
    setConfirmTest(false); setBusy('test'); setMsg('')
    try {
      const d = await post({ action: 'test' })
      setMsg(d.ok ? 'Pesan tes terkirim, cek grupnya.' : `Belum terkirim: ${d.detail || d.skipped || 'gagal'}`)
    } catch (e) { setMsg(e.message) }
    setBusy('')
  }

  async function previewEvening() {
    setBusy('evening-preview'); setMsg('')
    try { setEvening((await post({ action: 'evening-preview' })).text) } catch (e) { setMsg(e.message) }
    setBusy('')
  }

  async function sendEvening() {
    setBusy('evening-send'); setMsg('')
    try {
      const d = await post({ action: 'evening-send' })
      setEvening('')
      setMsg(d.ok ? 'Laporan malam terkirim ke grup.' : `Belum terkirim: ${d.detail || d.skipped || 'gagal'}`)
    } catch (e) { setMsg(e.message) }
    setBusy('')
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Pengingat ke grup WA</h2>
          <p className="text-sm text-gray-500">
            Pengingat Morning Briefing jam 08.00 dan update progres jam 17.00 dikirim juga ke satu grup WhatsApp, setiap hari kerja.
            Jam 13.00 dikirim daftar nama yang status briefing-nya masih Mangkir, supaya HRD diingatkan bila ada yang sedang event atau shooting.
            Ringkasan Laporan Malam semua divisi jam 21.00 (rekap belum laporan sore dan angka per tim) juga dikirim ke grup ini. Rincian per orang tetap ke WA pribadi atasan.
            5 hari sebelum batas pengisian (atau hari kerja sebelumnya) dikirim pengingat mengisi Penilaian Diri dan KPI. Batasnya 3 hari kerja sebelum akhir bulan; Desember 7 hari kerja sebelum tanggal 25.
          </p>
        </div>

        <div className="text-sm">
          <span className="text-gray-500">Grup terpilih: </span>
          {selected === undefined ? <span className="text-gray-400">memuat...</span>
            : selected ? <span className="font-semibold text-gray-900">{selected.name}</span>
            : <span className="text-gray-700">belum ada, pengingat hanya lewat push dan ringkasan malam tetap ke WA pribadi</span>}
        </div>

        {selected && (
          <div className="flex flex-wrap items-center gap-2">
            {confirmTest ? (
              <>
                <span className="text-sm text-gray-700">Kirim pesan tes ke grup &quot;{selected.name}&quot;?</span>
                <button type="button" onClick={sendTest} className="btn-primary text-sm">Ya, kirim tes</button>
                <button type="button" onClick={() => setConfirmTest(false)} className="btn-secondary text-sm">Batal</button>
              </>
            ) : (
              <>
                <button type="button" disabled={!!busy} onClick={() => setConfirmTest(true)} className="btn-secondary text-sm">
                  {busy === 'test' ? 'Mengirim...' : 'Kirim tes ke grup'}
                </button>
                <button type="button" disabled={!!busy} onClick={previewEvening} className="btn-secondary text-sm">
                  {busy === 'evening-preview' ? 'Menyusun...' : 'Kirim laporan malam sekarang'}
                </button>
                <button type="button" disabled={!!busy} onClick={clear} className="text-sm text-red-600 px-2 py-2 hover:underline">
                  Matikan grup
                </button>
              </>
            )}
          </div>
        )}

        {selected && evening && (
          <div className="space-y-3 border-t border-gray-100 pt-3">
            <p className="text-sm text-gray-700">Kirim laporan ini ke grup &quot;{selected.name}&quot;? Datanya diperbarui lagi saat dikirim. WA pribadi atasan tidak dikirim ulang.</p>
            <pre className="whitespace-pre-wrap break-words font-sans text-sm text-gray-800 bg-gray-50 rounded-xl p-3">{evening}</pre>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!!busy} onClick={sendEvening} className="btn-primary text-sm">{busy === 'evening-send' ? 'Mengirim...' : 'Ya, kirim ke grup'}</button>
              <button type="button" disabled={!!busy} onClick={() => setEvening('')} className="btn-secondary text-sm">Batal</button>
            </div>
          </div>
        )}
      </div>

      <div className="card p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-semibold text-gray-900">Pilih grup</h3>
        <ol className="text-sm text-gray-600 list-decimal pl-5 space-y-1">
          <li>Masukkan nomor WhatsApp Fonnte ke grupnya{list?.device?.number ? <> (nomor: <span className="font-semibold text-gray-900">{list.device.number}</span>)</> : null}.</li>
          <li>Tap Muat daftar grup.</li>
          <li>Pilih grupnya, lalu kirim tes.</li>
        </ol>
        <button type="button" disabled={!!busy} onClick={loadGroups} className="btn-primary text-sm">
          {busy === 'list' ? 'Memuat...' : 'Muat daftar grup'}
        </button>

        {list && !list.ok && (
          <p className="text-sm text-red-600">Daftar grup belum bisa diambil: {list.reason}. Pastikan nomor Fonnte sudah masuk grup, lalu coba lagi.</p>
        )}
        {list?.ok && list.groups.length === 0 && (
          <p className="text-sm text-gray-600">Nomor Fonnte belum ada di grup mana pun.</p>
        )}
        {list?.ok && list.groups.length > 0 && (
          <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
            {list.groups.map(g => (
              <li key={g.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="text-sm text-gray-900 min-w-0 truncate">{g.name}</span>
                {selected?.id === g.id
                  ? <span className="text-xs font-semibold text-green-700 shrink-0">Terpilih</span>
                  : <button type="button" disabled={!!busy} onClick={() => choose(g)} className="text-sm font-semibold text-brand-700 px-2 py-1 shrink-0">
                      {busy === g.id ? 'Menyimpan...' : 'Pilih'}
                    </button>}
              </li>
            ))}
          </ul>
        )}
        {list?.device?.package && <p className="text-xs text-gray-500">Paket Fonnte: {list.device.package}</p>}
      </div>

      {msg && <p className="text-sm text-gray-700" role="status">{msg}</p>}

      {catalog && <WaCatalog {...catalog} />}
    </div>
  )
}
