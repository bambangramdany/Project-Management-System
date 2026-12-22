import styles from './sop.module.css'
import { Bab, MapSop, Table, TumpukanSop } from './SopMap'

// Isi SOP. Tampilan map (buka/tutup, pencarian, daftar bab) ada di SopMap.jsx.
// `kepala`: judul halaman di samping kolom pencarian. `terbuka`: semua map langsung terbuka (halaman persetujuan).
export default function SopContent({ kepala, terbuka = false }) {
  return (
    <>
      <TumpukanSop kepala={kepala} terbuka={terbuka}>

        {/* ══════════════════════════════════════════════════════════════════
            PEDOMAN INDUK
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="A" nama="Pedoman Induk" kode="WM-SOP-000" ringkasan="Berlaku untuk semua: jam respons, check-in, penilaian, aset, penampilan">

          <Bab no="I" judul="Latar Belakang & Tujuan">
            <p>Dokumen ini adalah pedoman induk yang menaungi seluruh Standard Operating Procedure (SOP) di Watermark Indonesia. SOP turunan · Tim Creative, Tim Production House (PH), Tim Event, Tim Keuangan, Tim General Affairs (GA), dan Tim HRD, mengacu pada dokumen ini untuk hal-hal lintas divisi: prinsip kerja, kerangka metrik, standar pelaporan, dan mekanisme pengawasan.</p>
            <ul>
              <li>Menyatukan standar kerja seluruh divisi dalam satu bahasa dan satu sistem ukur.</li>
              <li>Menyediakan dasar objektif bagi atasan dan HRD untuk pengawasan, evaluasi, dan pengambilan keputusan.</li>
              <li>Memastikan seluruh progres kerja terlacak di <strong>Watermark PM</strong>, bukan hanya di grup WhatsApp.</li>
              <li>Menjadi rujukan tunggal saat terjadi perbedaan pendapat mengenai standar kerja.</li>
            </ul>
          </Bab>

          <Bab no="II" judul="Lima Prinsip Kerja">
            <ol>
              <li><strong>Terukur</strong>, setiap klaim "sudah selesai" harus bisa ditunjukkan datanya.</li>
              <li><strong>Tercatat</strong>, seluruh progres, kendala, dan keputusan penting didokumentasikan di Watermark PM.</li>
              <li><strong>Tepat Waktu</strong>, keterlambatan adalah risiko bisnis; setiap peran memiliki SLA yang eksplisit.</li>
              <li><strong>Tanggung Jawab Penuh</strong>, pemilik tugas bertanggung jawab dari awal hingga dampaknya ke klien/perusahaan.</li>
              <li><strong>Naik Kelas Bersama</strong>, evaluasi ditujukan untuk pengembangan, bukan semata mencari kesalahan.</li>
            </ol>
          </Bab>

          <Bab no="III" judul="Struktur Organisasi & Alur Eskalasi">
            <p>Alur eskalasi standar: <strong>Pelaksana → Lead/Manager Tim → Direktur</strong>. Eskalasi yang melompati jenjang hanya diperbolehkan untuk isu yang berdampak langsung pada keselamatan atau risiko hukum/keuangan material.</p>
            <ul>
              <li><strong>Lead/Manager</strong> wajib merespons eskalasi dari anggota tim maksimal dalam <strong>4 jam kerja</strong>.</li>
              <li><strong>Direktur</strong> merespons eskalasi dari Lead/Manager maksimal dalam <strong>1×24 jam kerja</strong>.</li>
            </ul>
          </Bab>

          <Bab no="IV" judul="Standar Respons Komunikasi (Berlaku untuk Seluruh Tim)">
            <p>Selama jam kerja <strong>09.00–18.00 WIB</strong>, setiap karyawan wajib merespons dalam batas waktu berikut:</p>
            <ul>
              <li><strong>WhatsApp</strong> (grup & pesan pribadi terkait pekerjaan): maksimal <strong>30 menit</strong>.</li>
              <li><strong>Email</strong> (internal maupun dari klien/vendor): maksimal <strong>1 jam</strong>.</li>
            </ul>
            <p>Respons minimal adalah acknowledgment ("Noted, sedang ditangani"). Pesan di luar jam kerja wajib direspons paling lambat pukul 08.00 WIB hari kerja berikutnya.</p>
          </Bab>

          <Bab no="V" judul="Kerangka Penilaian Kinerja">
            <p>Penilaian kinerja bulanan menggunakan sistem <strong>KPI Assessment</strong> di Watermark PM dengan tiga komponen utama:</p>
            <ul>
              <li><strong>KPI Assessment</strong>, penilaian oleh atasan/rekan per indikator kompetensi, skala 1–5 (1=Kurang, 2=Cukup, 3=Baik, 4=Sangat Baik, 5=Istimewa).</li>
              <li><strong>Project Score</strong>, penilaian kontribusi per proyek yang selesai, mencakup kualitas eksekusi, kerjasama tim, dan indikator spesifik role.</li>
              <li><strong>Disiplin Harian (Otomatis)</strong>, dihitung otomatis dari data check-in & EOD report di sistem.</li>
            </ul>
            <p>Setiap role memiliki indikator kompetensi inti (5 indikator, berlaku semua role) ditambah indikator spesifik jabatan yang berbeda-beda. Hasil penilaian bulanan dikalibrasi bersama oleh HRD setiap kuartal.</p>
            <Table headers={['Skor KPI', 'Predikat', 'Konsekuensi']} rows={[
              ['5 · Istimewa', 'Melampaui ekspektasi', 'Prioritas bonus tier tertinggi & pertimbangan promosi'],
              ['4 · Sangat Baik', 'Di atas standar', 'Memenuhi standar, layak bonus penuh'],
              ['3 · Baik', 'Sesuai standar', 'Bonus proporsional, dibahas di review bulanan'],
              ['2 · Cukup', 'Di bawah standar', 'Wajib rencana perbaikan tertulis, direview 30 hari'],
              ['1 · Kurang', 'Tidak memenuhi standar', 'Masuk Performance Improvement Plan (PIP), direview 60 hari'],
            ]} />
          </Bab>

          <Bab no="VI" judul="Standar Pelaporan & Check-In Harian">
            <p>Seluruh aktivitas harian wajib dicatat di Watermark PM, sistem otomatis menghitung skor disiplin dari data ini:</p>
            <ul>
              <li><strong>Check-in Pagi</strong>, wajib paling lambat pukul <strong>08.10 WIB</strong>. Check-in tepat waktu mendapat nilai penuh; terlambat mendapat 50% nilai; tidak check-in mendapat 0.</li>
              <li><strong>EOD Report / Check-out</strong>, wajib antara pukul <strong>17.00–21.00 WIB</strong>, disertai laporan progres singkat (tugas selesai, berjalan, kendala). Laporan di luar rentang waktu tersebut mendapat 50% nilai. Pengecualian: karyawan yang berstatus <strong>Event</strong> atau <strong>Shooting</strong> di Rekap Morning Briefing hari itu (diisi HRD, termasuk bagi yang hadir briefing lalu berangkat) boleh melapor sampai pukul <strong>07.00 WIB</strong> keesokan harinya dengan nilai penuh.</li>
              <li>Skor disiplin dihitung otomatis: <em>(jumlah tepat waktu × 100 + jumlah terlambat × 50) ÷ total hari kerja</em>. Skor ≥90% = Istimewa, ≥75% = Sangat Baik, ≥55% = Baik.</li>
              <li>Tidak perlu laporan terpisah, cukup gunakan fitur Check-in & EOD di Watermark PM.</li>
            </ul>
          </Bab>

          <Bab no="VIII" judul="Pemeliharaan & Pengembalian Aset Perusahaan">
            <p>Seluruh aset perusahaan (elektronik, kamera, peralatan produksi, furnitur, kendaraan operasional, dll.) adalah milik PT Sinematik Anak Bangsa dan wajib dijaga dengan standar berikut:</p>
            <ul>
              <li>Aset dikembalikan ke tempat penyimpanan setelah digunakan; tidak boleh dibawa pulang tanpa persetujuan tertulis atasan.</li>
              <li>Kerusakan atau kehilangan wajib dilaporkan ke Tim GA maksimal <strong>1×24 jam kerja</strong> setelah diketahui.</li>
              <li>Karyawan yang terbukti lalai menyebabkan kerusakan atau kehilangan aset bertanggung jawab atas penggantian/perbaikan.</li>
              <li>Kondisi aset dipantau berkala oleh Tim GA dan dicatat dalam inventarisasi Watermark PM.</li>
            </ul>
            <p><strong>Pengembalian aset saat keluar (resign atau PHK):</strong> Seluruh aset wajib dikembalikan kepada Tim GA pada hari terakhir kerja. Pembayaran akhir baru diproses setelah konfirmasi pengembalian aset selesai.</p>
          </Bab>

          <Bab no="IX" judul="Standar Penampilan & Perilaku Profesional">
            <Table headers={['Situasi', 'Standar']} rows={[
              ['Kerja harian di kantor', 'Kaos nyaman & rapi, celana/rok panjang rapi, sepatu kasual (hindari sandal)'],
              ['Di lokasi event/lapangan', 'Kaos tim berlogo perusahaan, celana panjang/kargo, sepatu tertutup'],
              ['Bertemu klien', 'Kaos berkerah/kemeja, celana/rok profesional, sepatu formal/kasual rapi'],
              ['Event formal', 'Kemeja hitam, jas/blazer hitam disarankan, celana/rok formal, sepatu formal'],
            ]} />
            <p>Grooming: bersih dan rapi, rambut panjang diikat, makeup natural, parfum tidak menyengat. Perilaku di media sosial pribadi tidak boleh merugikan nama baik perusahaan.</p>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            SOP EVENT  (urutan: D → B → C → E → F → G)
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="B" nama="Tim Event" kode="WM-EV-SOP-01" ringkasan="AE/PM, Production & Logistics Officer, Event Officer">

          <Bab no="I" judul="SOP Account Executive/Project Manager (AE/PM)">
            <Table headers={['Aktivitas', 'Target Waktu']} rows={[
              ['Pertemuan awal klien baru sejak lead masuk', '≤ 2×24 jam kerja'],
              ['Konfirmasi rangkuman kebutuhan klien', '≤ 1×24 jam kerja setelah pertemuan'],
              ['Pembaruan rutin progres ke klien', 'Min. 1 kali per minggu'],
              ['Respons awal keluhan klien', '≤ 4 jam kerja'],
              ['Solusi/rencana tindak lanjut keluhan', '≤ 1×24 jam kerja sejak keluhan diterima'],
              ['Kick-off meeting internal sejak kontrak diteken', '≤ 1×24 jam kerja'],
              ['Dokumentasi instruksi klien ke Watermark PM', '≤ 4 jam kerja sejak instruksi diterima'],
            ]} />
          </Bab>

          <Bab no="II" judul="SOP Production & Logistics Officer">
            <ul>
              <li>Seleksi vendor: ≤ 3 hari kerja sejak kebutuhan ditetapkan.</li>
              <li>Kontrak vendor selesai: <strong>H-5 sebelum event</strong>.</li>
              <li>Pemasangan peralatan selesai: <strong>H-1 pukul 18.00 WIB</strong>.</li>
              <li>Technical check akhir: minimal <strong>2 jam sebelum acara dimulai</strong>; 100% peralatan harus berfungsi.</li>
            </ul>
          </Bab>

          <Bab no="III" judul="SOP Event Officer">
            <ul>
              <li>Kontak talent/artis/MC: ≤ 2 hari kerja sejak kebutuhan ditetapkan.</li>
              <li>Finalisasi kontrak & raider talent: <strong>H-7 sebelum event</strong>.</li>
              <li>Dealing venue: <strong>H-14 sebelum event</strong>.</li>
              <li>Koordinasi meals/logistik tim: <strong>H-2 sebelum event</strong>.</li>
              <li>Seluruh kontrak, approval, dan raider wajib terdokumentasi di Watermark PM sebelum event: <strong>kepatuhan 100%</strong>.</li>
            </ul>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            SOP CREATIVE
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="C" nama="Tim Creative" kode="WM-CR-SOP-01" ringkasan="Peran, proses pitching, standar revisi dan kualitas">

          <Bab no="I" judul="Ruang Lingkup">
            <p>Berlaku untuk: <strong>Creative Lead, 2D Designer, 3D Designer, Motion Graphics/Multimedia Designer</strong>. Dalam aktivitas: pitching, pengembangan konsep, produksi, revisi, dan evaluasi proyek.</p>
          </Bab>

          <Bab no="II" judul="Tanggung Jawab per Peran">
            <ul>
              <li><strong>Creative Lead</strong>, arah konsep, big idea, main moodboard, quality control, approval internal sebelum pitch, evaluasi tim. KPI utama: konsep kreatif disetujui klien di percobaan pertama & konsistensi kualitas/branding tim.</li>
              <li><strong>2D Designer / Graphic Designer</strong>, key visual, layout deck, visual asset/collateral. KPI utama: ketepatan waktu desain, revisi minimal (≤2× per deliverable), kesesuaian brand guideline.</li>
              <li><strong>3D Designer / Stage Designer</strong>, visualisasi ruang/panggung, presisi ukuran, render realistis, file teknis build-ready. KPI utama: desain sesuai brief & budget, ketepatan waktu delivery file produksi.</li>
              <li><strong>Motion Graphics/Multimedia Designer</strong>, animasi grafis, konten video promosi/bumper, material multimedia untuk presentasi dan media sosial, file siap tayang sesuai spesifikasi platform. KPI khusus: kualitas animasi sesuai brief &amp; brand, ketepatan waktu delivery file video/animasi, revisi minimal (≤2× per deliverable), kesiapan format file sesuai platform (sosmed, tayang, presentasi).</li>
            </ul>
          </Bab>

          <Bab no="III" judul="Proses Pitching">
            <Table headers={['Tahap', 'Target Waktu']} rows={[
              ['Brief Clarification (5 hal wajib terpenuhi sebelum desain dimulai)', '≤ 1×24 jam kerja sejak brief diterima'],
              ['Insight & Big Idea', '≤ 1 hari kerja setelah Brief Clarification'],
              ['Concept Lock (approval Creative Lead)', '≤ 4 jam kerja setelah draf konsep diajukan'],
              ['Visual Development', '≤ 2 hari kerja (Tier 1) sejak Concept Lock'],
              ['Internal Review per level', '≤ 4 jam kerja'],
            ]} />
          </Bab>

          <Bab no="IV" judul="Standar Revisi">
            <ul>
              <li><strong>Minor</strong> (warna, layout kecil): selesai ≤ 4 jam kerja.</li>
              <li><strong>Major</strong> (konsep berubah): selesai ≤ 1 hari kerja, wajib diskusi ulang dengan Creative Lead.</li>
              <li>Setiap revisi major dicatat di Watermark PM dan menjadi komponen Skor Kualitas Output.</li>
            </ul>
          </Bab>

          <Bab no="V" judul="Standar Kualitas (Non-Negotiable)">
            <p>Pekerjaan dianggap tidak memenuhi standar jika: visual generik/tidak orisinal, ada typo, layout berantakan, hasil 3D tidak realistis/tidak feasible, atau deadline molor tanpa eskalasi sebelumnya. "Deadline mepet" bukan alasan yang sah untuk menurunkan standar kualitas.</p>
            <p>Setiap output dicatat dalam Watermark PM sebagai project task. Jumlah revisi dan ketepatan waktu delivery tercatat otomatis dan masuk ke KPI Assessment bulanan.</p>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            SOP PH
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="D" nama="Tim Production House" kode="WM-PH-SOP-01" ringkasan="Produser dan Editor">

          <Bab no="I" judul="SOP Produser">
            <ul>
              <li>Briefing awal & dokumen rencana produksi rinci diunggah ke Watermark PM: <strong>≤ 1×24 jam kerja</strong> setelah proyek di-assign.</li>
              <li>Pertemuan mingguan tim proyek: minimal 1 kali per minggu, didokumentasikan.</li>
              <li>Toleransi budget variance: <strong>≤ 5%</strong>. Proyeksi lewat 5% wajib approval Direktur/Keuangan ≤ 1×24 jam kerja sebelum pengeluaran.</li>
            </ul>
          </Bab>

          <Bab no="II" judul="SOP Editor">
            <Table headers={['Tahapan', 'Target Waktu']} rows={[
              ['Import & organize footage', '≤ 1 hari kerja sejak footage diterima'],
              ['Rough cut pertama', '≤ 3 hari kerja sejak footage lengkap'],
              ['Revisi minor per putaran', '≤ 1 hari kerja'],
              ['Revisi major per putaran', '≤ 2 hari kerja'],
              ['Final cut', '≤ 2 hari kerja sejak rough cut disetujui'],
            ]} />
            <p>Pengecekan & update software/hardware: minimal <strong>1 kali per bulan</strong>. Insiden kegagalan akibat hardware/software wajib dilaporkan di Watermark PM maksimal 1 hari kerja.</p>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            SOP KEUANGAN
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="E" nama="Tim Keuangan" kode="WM-FN-SOP-01" ringkasan="Anggaran proyek, pembayaran, pelaporan">

          <Bab no="I" judul="Pengelolaan Anggaran Proyek">
            <ul>
              <li>Briefing anggaran proyek ke Tim Keuangan: ≤ 1×24 jam kerja sejak proyek di-assign.</li>
              <li>Toleransi variance anggaran: <strong>≤ 5%</strong>. Selisih &gt;5% wajib dilaporkan ke Direktur ≤ 1×24 jam kerja sejak diketahui.</li>
            </ul>
          </Bab>

          <Bab no="II" judul="Pembayaran">
            <ul>
              <li>Dokumen lengkap (invoice, kontrak, approval) diproses: <strong>≤ 1×24 jam kerja</strong> sejak diterima.</li>
              <li>Ketepatan waktu pembayaran ke vendor/staf sesuai jatuh tempo kontrak: target <strong>100%</strong>, tanpa toleransi keterlambatan.</li>
              <li>Potensi keterlambatan wajib dieskalasi ke Direktur minimal <strong>3 hari kerja</strong> sebelum jatuh tempo.</li>
            </ul>
          </Bab>

          <Bab no="III" judul="Pelaporan Keuangan">
            <Table headers={['Laporan', 'Target Waktu']} rows={[
              ['Laporan keuangan sementara proyek', 'Mingguan selama persiapan & pelaksanaan'],
              ['Laporan keuangan final proyek', '≤ 5 hari kerja setelah proyek closing'],
              ['Laporan keuangan bulanan perusahaan', '≤ tanggal 5 bulan berikutnya'],
              ['Laporan keuangan tahunan', '≤ akhir Februari tahun berikutnya'],
            ]} />
            <p>Selisih laporan vs rekonsiliasi akhir: toleransi <strong>≤ 1%</strong>. Selisih &gt;1% wajib diinvestigasi dan didokumentasikan sebelum laporan difinalisasi.</p>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            SOP GA
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="F" nama="Tim General Affairs / GA" kode="WM-GA-SOP-01" ringkasan="Fasilitas, inventaris aset, pengadaan, konsumsi, keamanan">

          <Bab no="I" judul="Ruang Lingkup">
            <p>Berlaku untuk seluruh anggota Tim GA: pengelolaan fasilitas kantor, inventarisasi aset, pengadaan kebutuhan operasional, keamanan, dan layanan pendukung umum (termasuk konsumsi/makan siang tim).</p>
          </Bab>

          <Bab no="II" judul="Tanggung Jawab Utama">
            <ul>
              <li><strong>Fasilitas & kebersihan</strong>, inspeksi visual seluruh area kantor setiap pagi sebelum 08.30 WIB; pelaporan kerusakan ke atasan ≤ 1×24 jam kerja.</li>
              <li><strong>Inventarisasi aset</strong>, seluruh aset tercatat di Watermark PM; pemeriksaan kondisi minimal <strong>1 kali per bulan</strong>; koordinasi pengembalian aset saat offboarding pada hari terakhir kerja karyawan.</li>
              <li><strong>Pengadaan</strong>, pengadaan &gt; Rp 500.000 wajib min. 2 penawaran & persetujuan tertulis. Bukti pembelian diserahkan ke Keuangan ≤ 1×24 jam kerja setelah transaksi.</li>
              <li><strong>Konsumsi tim</strong>, konfirmasi jumlah porsi makan siang paling lambat pukul <strong>09.30 WIB</strong> setiap hari kerja.</li>
              <li><strong>Keamanan</strong>, akses tamu tercatat; insiden keamanan dilaporkan ke Direktur ≤ 2 jam kerja sejak diketahui.</li>
            </ul>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            SOP HRD
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="G" nama="Tim HRD" kode="WM-HR-SOP-01" ringkasan="Rekrutmen, offboarding, manajemen kinerja, pelatihan">

          <Bab no="I" judul="Rekrutmen">
            <Table headers={['Tahapan', 'Target Waktu']} rows={[
              ['Posting lowongan sejak permintaan disetujui', '≤ 2 hari kerja'],
              ['Screening CV awal', '≤ 3 hari kerja sejak lowongan ditutup'],
              ['Penjadwalan wawancara', '≤ 5 hari kerja setelah screening'],
              ['Total Time to Hire', '≤ 30 hari kalender'],
              ['Kesiapan materi onboarding', 'Selesai H-1 sebelum hari pertama kerja'],
            ]} />
          </Bab>

          <Bab no="II" judul="Prosedur Offboarding">
            <p>Checklist offboarding wajib diselesaikan pada hari terakhir kerja:</p>
            <ul>
              <li>Pengembalian seluruh aset perusahaan ke Tim GA dengan konfirmasi tertulis kondisi aset.</li>
              <li>Pencabutan akses sistem (Watermark PM, email perusahaan, akses cloud).</li>
              <li>Exit interview, didokumentasikan di Watermark PM.</li>
              <li>Serah terima pekerjaan dan dokumen proyek yang masih berjalan.</li>
            </ul>
            <p>Pembayaran akhir baru diproses setelah seluruh checklist offboarding selesai dan dikonfirmasi HRD.</p>
          </Bab>

          <Bab no="III" judul="Manajemen Kinerja">
            <ul>
              <li>Kalibrasi Skor Kinerja lintas tim: setiap kuartal.</li>
              <li>Hasil evaluasi kinerja disampaikan ke karyawan: ≤ 5 hari kerja setelah kalibrasi.</li>
              <li>Karyawan dengan Skor &lt; 60 masuk PIP dalam ≤ 5 hari kerja setelah skor diketahui.</li>
            </ul>
          </Bab>

          <Bab no="IV" judul="Pelatihan & Pengembangan">
            <ul>
              <li>Survei kebutuhan pelatihan: minimal 1 kali per kuartal.</li>
              <li>Program pelatihan per divisi: minimal 1 kali per kuartal.</li>
              <li>Target skor kepuasan pelatihan: ≥ 4,0 (skala 1–5).</li>
            </ul>
          </Bab>
        </MapSop>

        {/* ══════════════════════════════════════════════════════════════════
            PEMBINAAN & PHK
        ══════════════════════════════════════════════════════════════════ */}
        <MapSop huruf="H" nama="Ketentuan Pembinaan & Pemutusan Hubungan Kerja" kode="WM-HR-SOP-02" ringkasan="PIP, SP-1 sampai SP-3, kondisi PHK, dasar hukum">

          <Bab no="I" judul="Dasar Hukum">
            <p>Seluruh ketentuan dalam bagian ini mengacu pada <strong>UU No. 6 Tahun 2023 tentang Cipta Kerja</strong> dan <strong>PP No. 35 Tahun 2021 tentang Perjanjian Kerja Waktu Tertentu, Alih Daya, Waktu Kerja dan Waktu Istirahat, dan Pemutusan Hubungan Kerja</strong>. PHK adalah langkah terakhir yang ditempuh setelah proses pembinaan bertahap tidak menghasilkan perbaikan yang dibutuhkan.</p>
          </Bab>

          <Bab no="II" judul="Tahapan Pembinaan (Sebelum PHK)">
            <p>Perusahaan berkomitmen menjalankan proses pembinaan yang adil dan terdokumentasi sebelum keputusan PHK diambil. Seluruh dokumen pembinaan dicatat di sistem Watermark PM.</p>
            <Table headers={['Tahap', 'Kondisi', 'Durasi Pantau', 'Tindakan Perusahaan']} rows={[
              ['Performance Improvement Plan (PIP)', 'Skor KPI bulanan < 60 atau rata-rata akumulasi < 2 (Cukup)', '60 hari kalender', 'Rencana perbaikan tertulis bersama atasan langsung & HRD; target spesifik per indikator KPI yang lemah'],
              ['Surat Peringatan 1 (SP-1)', 'Tidak ada perbaikan signifikan setelah PIP, atau pelanggaran ringan berulang (≥3×)', '30 hari kalender', 'SP-1 tertulis, ditandatangani karyawan, atasan, dan HRD; target perbaikan spesifik ditetapkan'],
              ['Surat Peringatan 2 (SP-2)', 'Tidak ada perbaikan setelah SP-1, atau pelanggaran sedang', '30 hari kalender', 'SP-2 tertulis; evaluasi ulang posisi; HRD & Direktur terlibat langsung'],
              ['Surat Peringatan 3 (SP-3)', 'Tidak ada perbaikan setelah SP-2, atau pelanggaran berat', '30 hari kalender', 'SP-3 tertulis; perusahaan mempersiapkan proses PHK sesuai ketentuan hukum yang berlaku'],
              ['PHK', 'Tidak ada perbaikan setelah SP-3, atau kondisi khusus di bawah', '-', 'PHK dengan hak-hak karyawan sesuai ketentuan UU Cipta Kerja (pesangon, UPMK, UPH)'],
            ]} />
          </Bab>

          <Bab no="III" judul="Kondisi yang Dapat Menyebabkan PHK">
            <p className={styles.sub}>A. Dari Sisi Perusahaan</p>
            <ul>
              <li><strong>Efisiensi</strong>, perusahaan melakukan efisiensi untuk mencegah atau mengatasi kerugian; karyawan menerima pesangon sesuai ketentuan.</li>
              <li><strong>Perusahaan tutup</strong>, akibat kerugian berturut-turut ≥2 tahun, keadaan memaksa (<em>force majeure</em>), PKPU, atau pailit.</li>
              <li><strong>Aksi korporasi</strong>, penggabungan, peleburan, pengambilalihan, atau pemisahan perusahaan yang mengubah struktur hubungan kerja.</li>
            </ul>
            <p className={styles.sub}>B. Dari Sisi Karyawan (Terkait Kinerja & Disiplin)</p>
            <ul>
              <li><strong>Performa tidak memenuhi standar secara berkelanjutan</strong>, skor KPI akumulasi di bawah standar minimum (rata-rata &lt;2 atau nilai akumulasi &lt;50%) setelah melalui PIP, SP-1, SP-2, dan SP-3 tanpa perbaikan nyata.</li>
              <li><strong>Disiplin harian yang diabaikan secara konsisten</strong>, check-in &amp; EOD report tidak diisi selama ≥10 hari kerja dalam 1 bulan tanpa alasan yang sah, setelah mendapat peringatan lisan dan SP-1.</li>
              <li><strong>Pelanggaran SOP berulang</strong>, melanggar perjanjian kerja, peraturan perusahaan, atau ketentuan dalam dokumen SOP ini, dan telah mendapat SP-1, SP-2, dan SP-3 secara berturut-turut.</li>
              <li><strong>Mangkir</strong>, tidak hadir kerja selama <strong>5 hari kerja berturut-turut</strong> tanpa keterangan tertulis yang sah dan telah dipanggil 2 kali secara patut dan tertulis; dikategorikan sebagai mengundurkan diri sesuai UU.</li>
              <li><strong>Ditahan karena tindak pidana</strong>, tidak dapat bekerja selama ≥6 bulan akibat penahanan pihak berwajib terkait dugaan tindak pidana.</li>
              <li><strong>Pelanggaran berat</strong> (tanpa melalui SP), penipuan, penggelapan aset perusahaan, tindak kekerasan di lingkungan kerja, atau tindakan yang secara langsung merugikan perusahaan secara material.</li>
              <li><strong>Mengundurkan diri atas kemauan sendiri (resign)</strong>, diproses sesuai prosedur offboarding (bagian G.II).</li>
            </ul>
          </Bab>

          <Bab no="IV" judul="Pelanggaran Ringan & Sedang (Tidak Langsung PHK)">
            <p>Pelanggaran berikut diproses melalui tahapan SP, bukan langsung PHK:</p>
            <Table headers={['Kategori', 'Contoh', 'Tahap Awal']} rows={[
              ['Disiplin Harian', 'Tidak check-in ≥3× dalam 1 bulan, tidak submit EOD report ≥5× dalam 1 bulan', 'Peringatan lisan → SP-1 jika berulang'],
              ['Kinerja', 'Skor KPI < 60 dalam 1 bulan, sering miss deadline tanpa eskalasi', 'PIP → SP-1 jika tidak ada perbaikan'],
              ['Komunikasi', 'Tidak merespons dalam SLA yang ditetapkan ≥3× tanpa alasan sah', 'Peringatan lisan → SP-1 jika berulang'],
              ['Penggunaan Aset', 'Membawa aset perusahaan pulang tanpa izin, lalai menjaga aset', 'SP-1 (dengan tuntutan penggantian jika ada kerusakan)'],
              ['Profesionalisme', 'Perilaku tidak profesional di hadapan klien, konten media sosial yang mencemarkan nama perusahaan', 'SP-1 hingga SP-3 tergantung dampak'],
            ]} />
          </Bab>

          <Bab no="V" judul="Catatan Penting">
            <div className={styles.catatan}>
              <p><strong>Tidak semua kondisi di atas berarti perusahaan bisa langsung mem-PHK karyawan.</strong></p>
              <ul>
                <li>Setiap kasus PHK wajib melalui proses yang sesuai hukum ketenagakerjaan yang berlaku.</li>
                <li>Hak-hak karyawan (pesangon, uang penghargaan masa kerja, uang penggantian hak) dihitung sesuai UU No. 6 Tahun 2023 dan PP No. 35 Tahun 2021.</li>
                <li>Alasan PHK yang berbeda menghasilkan hak karyawan yang berbeda pula · HRD wajib berkonsultasi dengan penasihat hukum sebelum proses PHK dijalankan.</li>
                <li>Seluruh dokumen pembinaan (PIP, SP-1, SP-2, SP-3) wajib terdokumentasi di sistem Watermark PM dan ditandatangani semua pihak.</li>
              </ul>
            </div>
          </Bab>
        </MapSop>
      </TumpukanSop>

      <section className={styles.tutup}>
        <h2>Pernyataan Kesepakatan</h2>
        <div>
          <p>
            Seluruh ketentuan dalam dokumen ini berlaku sebagai <strong>kontrak kerja digital</strong> antara karyawan dan PT Sinematik Anak Bangsa. Dengan menyetujui dokumen ini, karyawan menyatakan telah membaca, memahami, dan berkomitmen untuk menjalankan seluruh standar dan prosedur yang tercantum. Pelanggaran terhadap ketentuan ini dapat mengakibatkan tindakan disipliner sesuai kebijakan perusahaan. Dokumen ini ditinjau dan dapat diperbarui secara berkala; karyawan akan diminta menyetujui ulang setiap kali ada pembaruan.
          </p>
          <small>PT Sinematik Anak Bangsa · Watermark Indonesia · 2026</small>
        </div>
      </section>
    </>
  )
}
