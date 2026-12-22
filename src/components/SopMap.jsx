'use client'
import { Children, createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import styles from './sop.module.css'

const LACI = 'cubic-bezier(.3,.5,.12,1)'
const KELUAR = 'cubic-bezier(.68,0,.28,1)'
const SopContext = createContext(null)
const useEfekLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

const idBab = (huruf, no) => `sop-${huruf}-${no}`.toLowerCase()
const gerakDikurangi = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Halaman /peraturan digulir lewat window, halaman /sop lewat kotak di tengah layar.
function penggulir(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  }
  return document.scrollingElement
}

// Tepi atas area baca di layar, yaitu posisi judul map saat menempel.
function tepiAtas(gulir) {
  return gulir === document.scrollingElement
    ? document.querySelector('[data-app-header]')?.getBoundingClientRect().height ?? 0
    : gulir.getBoundingClientRect().top
}

// Geser halaman seirama dengan map yang membuka; berhenti kalau pengguna menggulir sendiri.
function geserHalus(gulir, jarak, ms) {
  const awal = gulir.scrollTop
  const mulai = performance.now()
  let batal = false
  const stop = () => { batal = true }
  const kejadian = ['wheel', 'touchstart', 'keydown', 'mousedown']
  kejadian.forEach(k => window.addEventListener(k, stop, { passive: true }))
  requestAnimationFrame(function langkah(t) {
    const p = Math.min(1, Math.max(0, (t - mulai) / ms))
    if (!batal) gulir.scrollTop = awal + jarak * (1 - (1 - p) ** 4)
    if (!batal && p < 1) requestAnimationFrame(langkah)
    else kejadian.forEach(k => window.removeEventListener(k, stop))
  })
}

export function TumpukanSop({ kepala, terbuka, children }) {
  const semua = Children.toArray(children).map(m => m.props.huruf)
  const [buka, setBuka] = useState(() => new Set(terbuka ? semua : []))
  const [cari, setCari] = useState('')
  const [indeks, setIndeks] = useState([])
  const akarRef = useRef(null)
  const gerakRef = useRef(false)

  // Header aplikasi bisa lebih tinggi (banner mode pengawasan, notch iPhone), jadi tingginya diukur.
  useEffect(() => {
    const header = document.querySelector('[data-app-header]')
    const akar = akarRef.current
    if (!header || penggulir(akar) !== document.scrollingElement) return
    const amati = new ResizeObserver(() => akar.style.setProperty('--sop-atas', `${header.offsetHeight}px`))
    amati.observe(header)
    return () => amati.disconnect()
  }, [])

  function atur(huruf, jadiBuka, gerak) {
    gerakRef.current = gerak
    setBuka(lama => {
      const baru = new Set(lama)
      if (jadiBuka) baru.add(huruf)
      else baru.delete(huruf)
      return baru
    })
  }

  function aturSemua() {
    gerakRef.current = false
    setBuka(new Set(buka.size === semua.length ? [] : semua))
  }

  function keBab(huruf, no) {
    flushSync(() => { setCari(''); atur(huruf, true, false) })
    const judul = document.querySelector(`#${idBab(huruf, no)} h3`)
    if (!judul) return
    judul.scrollIntoView()
    judul.focus({ preventScroll: true })
    judul.animate([{ background: '#FFE9A8' }, { background: '#FFE9A8', offset: 0.4 }, { background: 'transparent' }], 1800)
  }

  function siapkanIndeks() {
    if (indeks.length) return
    setIndeks([...akarRef.current.querySelectorAll('article')].flatMap(bab => {
      const { huruf, no, judul, map } = bab.dataset
      const asal = `${map}, bab ${no}`
      return [
        { huruf, no, asal, teks: judul },
        ...[...bab.querySelectorAll('p, li, tbody tr')].map(el => ({
          huruf, no,
          asal: `${asal} ${judul}`,
          teks: (el.cells ? [...el.cells].map(c => c.textContent).join(': ') : el.textContent).trim(),
        })),
      ]
    }))
  }

  const kunci = cari.trim().toLowerCase()
  const mencari = kunci.length > 1

  return (
    <SopContext.Provider value={{ buka, atur, keBab, gerakRef }}>
      <div ref={akarRef} className={styles.akar}>
        <div className={styles.kepala}>
          <div>{kepala}</div>
          <div className={styles.alat}>
            <label htmlFor="cari-sop">Cari di seluruh SOP</label>
            <input
              id="cari-sop"
              type="search"
              autoComplete="off"
              placeholder="Misalnya: revisi, invoice, check-in"
              value={cari}
              onFocus={siapkanIndeks}
              onChange={e => { siapkanIndeks(); setCari(e.target.value) }}
              onKeyDown={e => { if (e.key === 'Escape') setCari('') }}
            />
            <button type="button" onClick={aturSemua} style={mencari ? { visibility: 'hidden' } : undefined}>
              {buka.size === semua.length ? 'Tutup semua' : 'Buka semua'}
            </button>
          </div>
        </div>

        <div aria-live="polite">
          {mencari && <Hasil kunci={kunci} indeks={indeks} onPilih={keBab} />}
        </div>
        <div hidden={mencari}>{children}</div>
      </div>
    </SopContext.Provider>
  )
}

function Hasil({ kunci, indeks, onPilih }) {
  const hasil = indeks.filter(x => x.teks.toLowerCase().includes(kunci))
  return (
    <div className={styles.hasil}>
      <p>{hasil.length ? `${hasil.length} hasil. Pilih untuk membuka babnya.` : 'Tidak ada yang cocok. Coba kata lain atau yang lebih pendek.'}</p>
      {hasil.length > 0 && (
        <ol>
          {hasil.map((x, i) => {
            const mulai = x.teks.toLowerCase().indexOf(kunci)
            const akhir = mulai + kunci.length
            const dari = mulai > 90 ? x.teks.indexOf(' ', mulai - 70) + 1 : 0
            return (
              <li key={i}>
                <button type="button" onClick={() => onPilih(x.huruf, x.no)}>
                  <small>{x.asal}</small>
                  {dari > 0 && '… '}{x.teks.slice(dari, mulai)}<mark>{x.teks.slice(mulai, akhir)}</mark>
                  {x.teks.slice(akhir, akhir + 130)}{x.teks.length > akhir + 130 && ' …'}
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

export function MapSop({ huruf, nama, kode, ringkasan, children }) {
  const { buka: daftarBuka, atur, keBab, gerakRef } = useContext(SopContext)
  const buka = daftarBuka.has(huruf)
  const bab = Children.toArray(children).map(b => b.props)
  const mapRef = useRef(null)
  const isiRef = useRef(null)
  const kertasRef = useRef(null)
  const animasiRef = useRef(null)
  const bukaRef = useRef(buka)
  // Atribut hidden setelah render pertama diatur langsung di DOM: React 18 belum mengenal "until-found".
  const tutupAwal = useRef(!buka).current
  const [babAktif, setBabAktif] = useState(bab[0]?.no)
  const idIsi = `sop-isi-${huruf}`.toLowerCase()

  // hidden="until-found": isi map tertutup tetap ketemu lewat Ctrl+F di browser yang mendukung.
  useEffect(() => {
    const isi = isiRef.current
    if (!bukaRef.current) isi.setAttribute('hidden', 'until-found')
    const ketemu = () => atur(huruf, true, false)
    isi.addEventListener('beforematch', ketemu)
    return () => isi.removeEventListener('beforematch', ketemu)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [huruf])

  useEfekLayout(() => {
    if (bukaRef.current === buka) return
    bukaRef.current = buka
    const isi = isiRef.current
    const kertas = kertasRef.current
    const bersihkan = () => {
      animasiRef.current?.forEach(a => a.cancel())
      animasiRef.current = null
      if (!bukaRef.current) isi.setAttribute('hidden', 'until-found')
    }

    const gerak = gerakRef.current && !gerakDikurangi()
    if (animasiRef.current) {
      // Ditekan lagi di tengah gerakan: balik arah dari posisi sekarang.
      if (gerak) { animasiRef.current.forEach(a => a.reverse()); return }
      bersihkan()
    }
    if (buka) isi.removeAttribute('hidden')

    const gulir = penggulir(isi)
    const tepi = tepiAtas(gulir)
    const atasMap = () => mapRef.current.getBoundingClientRect().top - tepi
    // Map ditutup saat judulnya menempel: gulir balik ke awal map supaya posisinya tidak hilang.
    if (!buka && gerakRef.current && atasMap() < 0) gulir.scrollTop += atasMap()

    if (!gerak) {
      if (buka) kertas.animate([{ opacity: 0 }, { opacity: 1 }], 160)
      else bersihkan()
      return
    }

    // Tinggi hanya dianimasikan sebatas yang terlihat di layar; sisanya di bawah layar langsung penuh.
    const atasIsi = isi.getBoundingClientRect().top
    const naik = buka && atasIsi > window.innerHeight * 0.62 ? atasMap() - window.innerHeight * 0.12 : 0
    const tinggi = Math.min(isi.offsetHeight, Math.max(240, window.innerHeight - atasIsi + naik))
    const opsi = { duration: buka ? 540 : 280, easing: buka ? LACI : KELUAR, direction: buka ? 'normal' : 'reverse', fill: 'both' }
    const animasi = [
      isi.animate([{ height: '0px' }, { height: `${tinggi}px` }], opsi),
      kertas.animate([
        { transform: 'translateY(-10px) rotateX(-68deg)', opacity: 0.35 },
        { opacity: 1, offset: 0.6 },
        { transform: 'none', opacity: 1 },
      ], opsi),
    ]
    animasiRef.current = animasi
    animasi[0].onfinish = bersihkan
    if (naik) geserHalus(gulir, naik, 540)
  }, [buka])

  // Tandai bab yang sedang dibaca di daftar bab.
  useEffect(() => {
    if (!buka) return
    const terlihat = new Set()
    const artikel = [...mapRef.current.querySelectorAll('article')]
    const amati = new IntersectionObserver(daftar => {
      daftar.forEach(d => (d.isIntersecting ? terlihat.add(d.target) : terlihat.delete(d.target)))
      const aktif = artikel.find(a => terlihat.has(a))
      if (aktif) setBabAktif(aktif.dataset.no)
    }, { rootMargin: '-150px 0px -45% 0px' })
    artikel.forEach(a => amati.observe(a))
    return () => amati.disconnect()
  }, [buka])

  return (
    <section ref={mapRef} className={`${styles.map} ${buka ? styles.buka : ''}`} data-huruf={huruf}>
      <h2>
        {/* e.detail 0 berarti ditekan lewat keyboard: langsung terbuka tanpa gerakan. */}
        <button type="button" aria-expanded={buka} aria-controls={idIsi} onClick={e => atur(huruf, !buka, e.detail > 0)}>
          <b>{huruf}</b>
          <span className={styles.nama}>
            <span>{nama}</span>
            <small>{ringkasan}</small>
          </span>
          <span className={styles.kode}>{kode}<br />{bab.length} bab</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7.5l5 5 5-5" /></svg>
        </button>
      </h2>
      <div ref={isiRef} id={idIsi} className={styles.isi} hidden={tutupAwal}>
        <div className={styles.dalam}>
          <div ref={kertasRef} className={styles.kertas}>
            <nav aria-label={`Daftar bab ${nama}`}>
              <ol>
                {bab.map(b => (
                  <li key={b.no}>
                    <a
                      href={`#${idBab(huruf, b.no)}`}
                      aria-current={babAktif === b.no ? 'true' : undefined}
                      onClick={e => { e.preventDefault(); keBab(huruf, b.no) }}
                    >
                      <i>{b.no}</i>{b.judul.replace(/ \(.*\)$/, '')}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className={styles.teks}>
              {bab.map(b => (
                <article key={b.no} id={idBab(huruf, b.no)} data-huruf={huruf} data-no={b.no} data-judul={b.judul} data-map={nama}>
                  <h3 tabIndex={-1}><i>{b.no}</i>{b.judul}</h3>
                  {b.children}
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// Hanya wadah data: isinya dirender oleh MapSop.
export function Bab() {
  return null
}

export function Table({ headers, rows }) {
  return (
    <table className={headers.length > 2 ? styles.tabelLebar : styles.tabelDua}>
      <thead>
        <tr>{headers.map(h => <th key={h} scope="col">{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map(baris => (
          <tr key={baris[0]}>
            {baris.map((sel, i) => <td key={i} data-label={headers[i]}>{sel}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
