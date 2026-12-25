// Daftar semua pesan WhatsApp yang dikirim aplikasi lewat Fonnte, untuk ditampilkan di halaman Notifikasi WA.
// Hanya keterangan: jadwal sebenarnya di vercel.json, isi dan penerima di file masing-masing pesan.
// Bila menambah, mengubah, atau menghapus kiriman WA, perbarui juga daftar ini.
// `types` = kolom type di WaLog, dipakai untuk mencari kapan pesan terakhir terkirim.
// `personal` = kunci di PERSONAL_MESSAGES (lib/waPersonalDefs.js): jam, penerima, dan isinya bisa diubah.
// {jam} di `when` diganti jam yang sedang dipakai.
// `edit` = kunci di EDITABLE_MESSAGES (lib/waConfig.js) bila teksnya bisa diubah.

export const WA_CATALOG = [
  {
    key: 'group', label: 'Ke grup WA', note: 'Otomatis, ke grup terpilih di atas.',
    items: [
      { name: 'Morning Briefing', when: 'Hari kerja, 08.00', to: 'Grup', about: 'Ajakan isi to-do list lalu masuk briefing. Kalimatnya bergilir per hari dan pekan.', types: ['WA_GROUP_DAILY_MORNING'], edit: 'morning' },
      { name: 'Status Mangkir', when: 'Hari kerja, 13.00', to: 'Grup', about: 'Nama yang status briefing-nya masih Mangkir. Tidak dikirim bila tidak ada.', types: ['WA_GROUP_BRIEFING_MANGKIR'], edit: 'mangkir' },
      { name: 'Update progres', when: 'Hari kerja, 17.00', to: 'Grup', about: 'Ajakan update progres di halaman Tugas. Kalimatnya bergilir per hari dan pekan.', types: ['WA_GROUP_DAILY_EVENING'], edit: 'evening' },
      { name: 'Laporan malam semua divisi', when: 'Hari kerja, 21.00', to: 'Grup', about: 'Yang belum laporan sore, yang cuti, dan angka pekerjaan per tim.', types: ['WA_GROUP_EVENING_SUMMARY'], edit: 'eveningSummary' },
      { name: 'Pengingat Penilaian Diri dan KPI', when: 'Sebulan sekali, 09.00, 5 hari sebelum batas pengisian', to: 'Grup', about: 'Batas pengisian dan akibat bila terlambat.', types: ['WA_GROUP_KPI_REMINDER'], edit: 'kpi' },
    ],
  },
  {
    key: 'personal', label: 'Ke WA pribadi, terjadwal', note: 'Otomatis, ke nomor di profil masing-masing. Jam, penerima, dan isinya bisa diubah.',
    items: [
      { name: 'Ringkasan pagi tim', when: 'Hari kerja, {jam}', to: 'Direktur Event, Creative, PH, dan Finance & HRGA, PM Event, leader tim Event, tim PH', about: 'Beban kerja tim. Untuk atasan, ditambah daftar yang belum check-in.', types: ['TEAM_DIGEST', 'TEAM_CAPACITY', 'CREATIVE_DIGEST'], personal: 'digest' },
      { name: 'Rekap belum check-in', when: 'Hari kerja, {jam}', to: 'Atasan yang tidak menerima ringkasan pagi', about: 'Nama yang belum check-in pagi.', types: ['CHECKIN_MORNING_MISSING'], personal: 'recapMorning' },
      { name: 'Project selesai, siapkan report dan invoice', when: 'Hari kerja, {jam}, setelah project selesai', to: 'PIC project, Direktur divisi, Direktur Finance & HRGA', about: 'Daftar project yang baru selesai.', types: ['INVOICE_PROJECT_DONE'], personal: 'projectDone' },
      { name: 'Data Finance project belum diisi', when: 'Hari kerja, {jam}', to: 'PIC, PM, Produser, dan Direksi di project itu', about: 'Project aktif lebih dari 3 hari tanpa nilai dan estimasi budget.', types: ['FINANCE_REMINDER'], personal: 'finance' },
      { name: 'Pengingat Penilaian Diri dan KPI', when: 'Sebulan sekali, {jam}, atau saat tombol pengingat KPI ditekan', to: 'Yang penilaiannya belum lengkap', about: 'Penilaian apa saja yang belum diisi.', types: ['KPI_REMINDER'], personal: 'kpi' },
      { name: 'Pengingat laporan sore', when: 'Hari kerja, {jam}', to: 'Staf yang belum laporan sore', about: 'Rincian pekerjaannya hari itu dan batas jam 21.00.', types: ['CHECKIN_EVENING_REMINDER'], personal: 'eveningReminder' },
      { name: 'Laporan malam tim', when: 'Hari kerja, {jam}', to: 'Direktur Event, Creative, PH, dan Finance & HRGA, PM Event, leader tim Event', about: 'Rincian pekerjaan per orang hari itu.', types: ['TEAM_EVENING_REPORT'], personal: 'eveningReport' },
      { name: 'Rekap belum laporan sore', when: 'Hari kerja, {jam}', to: 'Atasan yang tidak menerima laporan malam', about: 'Nama yang belum laporan sore.', types: ['CHECKIN_EVENING_MISSING'], personal: 'recapEvening' },
    ],
  },
  {
    key: 'event', label: 'Ke WA pribadi, saat ada kejadian', note: 'Langsung terkirim ketika hal ini terjadi di aplikasi.',
    items: [
      { name: 'Task baru', when: 'Saat task diberikan', to: 'Penerima task', about: 'Judul task dan nama project.', types: ['TASK_ASSIGNED'] },
      { name: 'Komentar task', when: 'Saat Direksi, PM, atau Produser berkomentar', to: 'Pemilik task, yang disebut, dan yang ikut berkomentar', about: 'Isi komentar. Komentar staf hanya muncul di aplikasi.', types: ['TASK_COMMENT', 'TASK_COMMENT_REPLY', 'TASK_COMMENT_MENTION'] },
      { name: 'Anggota project baru', when: 'Saat ditambahkan ke project yang sudah ada', to: 'Anggota baru', about: 'Nama project dan siapa yang menambahkan.', types: ['PROJECT_MEMBER_ADDED'] },
      { name: 'Status project berubah', when: 'Saat status jadi hari event, selesai, gagal, atau batal', to: 'PIC dan anggota project', about: 'Status lama dan status baru.', types: ['PROJECT_STATUS_CHANGE'] },
      { name: 'Project untuk tim Creative', when: 'Saat project Event atau PH dibuat, atau masuk Preparation', to: 'Direktur Creative', about: 'Ajakan cek kebutuhan desain.', types: ['CREATIVE_PROJECT'] },
      { name: 'Pekerjaan Creative tersendat', when: 'Saat statusnya Terlambat, Hold, atau Bermasalah', to: 'Direktur Creative', about: 'Nama, pekerjaan, dan kendalanya.', types: ['CREATIVE_TASK_BLOCKED'] },
      { name: 'Masalah event', when: 'Saat ada laporan masalah event', to: 'PIC, anggota project, dan Direksi', about: 'Tingkat urgensi dan masalahnya.', types: ['EVENT_ISSUE'] },
      { name: 'Notulen meeting (MoM)', when: 'Saat MoM disimpan', to: 'Yang mendapat tugas dan peserta', about: 'Tugas dari MoM atau ringkasannya.', types: ['MOM_ACTION_ITEM', 'MOM_TAGGED'] },
      { name: 'Pengajuan pembayaran', when: 'Saat diajukan, disetujui, ditolak, atau dibayar', to: 'Pemberi persetujuan, Finance, dan pengaju', about: 'Project, nominal, dan vendor.', types: ['PAYMENT_APPROVAL', 'PAYMENT_APPROVED', 'PAYMENT_REJECTED', 'PAYMENT_PAID'] },
      { name: 'Persetujuan quotation', when: 'Saat diajukan, disetujui, atau dikembalikan', to: 'Direksi, pembuat quotation, dan pemeriksa', about: 'Nomor quotation dan statusnya.', types: ['QUOTATION_PENDING_DIRECTOR', 'QUOTATION_APPROVED', 'QUOTATION_REVISION'] },
    ],
  },
  {
    key: 'unscheduled', label: 'Belum dijadwalkan', note: 'Pesannya sudah dibuat, tetapi tidak ada di jadwal otomatis aplikasi.',
    items: [
      { name: 'Pengingat event H-7, H-3, H-1', when: 'Belum ada jadwal', to: 'PIC dan anggota project', about: 'Event sudah dekat.', types: ['EVENT_REMINDER'] },
      { name: 'Pengingat milestone', when: 'Belum ada jadwal', to: 'PIC dan anggota project', about: 'Milestone H-3, besok, dan hari ini.', types: ['MILESTONE_REMINDER'] },
      { name: 'Kebutuhan dana vendor', when: 'Belum ada jadwal', to: 'PIC, Finance, Owner, dan Direktur divisi', about: 'Dana yang dibutuhkan 3 hari lagi dan hari ini.', types: ['BUDGET_REMINDER'] },
    ],
  },
]

/** Katalog dengan `lastSent` (ISO, null bila belum pernah tercatat). `logs`: [{ type, at }] dari WaLog yang berhasil. */
export function catalogWithLastSent(logs) {
  const at = new Map(logs.map(l => [l.type, new Date(l.at).getTime()]))
  return WA_CATALOG.map(({ items, ...s }) => ({
    ...s,
    items: items.map(({ types, ...i }) => {
      const times = types.map(t => at.get(t)).filter(Boolean)
      return { ...i, lastSent: times.length ? new Date(Math.max(...times)).toISOString() : null }
    }),
  }))
}
