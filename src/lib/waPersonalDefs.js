// Pesan WA pribadi terjadwal yang bisa diatur dari halaman Notifikasi WA: jam, penerima, dan isi.
// Dipakai juga di browser, jadi tanpa akses database. Pengirimannya di lib/waPersonal.js.

const pad = n => String(n).padStart(2, '0')
const toMin = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
/** Jam WIB tiap 30 menit, kedua ujung ikut. */
const range = (from, to) => {
  const out = []
  for (let m = toMin(from); m <= toMin(to); m += 30) out.push(`${pad(Math.floor(m / 60))}.${pad(m % 60)}`)
  return out
}

// Setiap jam di sini punya cron /api/cron/wa-slot/HHMM di vercel.json. Paket Vercel Hobby hanya
// mengizinkan jadwal sekali sehari, jadi satu cron per jam (maksimal 100 per project).
export const SLOT_GRID = range('07.00', '22.00')

export const MORNING_SLOT = '08.11' // tepat setelah batas check-in 08.10
export const EVENING_SLOT = '21.00' // batas laporan sore

const EXTRA = {
  opening: { label: 'Kalimat pembuka (opsional)', default: '' },
  closing: { label: 'Kalimat penutup (opsional)', default: '' },
}

// slot: jam bawaan, dikirim oleh cron aslinya. slots: pilihan lain, dikirim cron wa-slot.
// fields: teks yang bisa diubah; `required` = isian otomatis yang wajib tetap ada.
// sections: bagian isi yang bisa dihilangkan.
// groups: penerima. `rule`: penerimanya tergantung data hari itu, jadi tidak bisa didaftar namanya.
export const PERSONAL_MESSAGES = {
  digest: {
    slot: MORNING_SLOT, slots: range('07.00', '17.00'),
    slotHint: 'Sebelum 08.11, daftar yang belum check-in tidak ikut karena batas check-in belum lewat.',
    fields: EXTRA,
    sections: { missing: 'Belum check-in (untuk atasan)', overdue: 'Lewat deadline', dueToday: 'Deadline hari ini', blocked: 'Tertahan', idle: 'Belum ada pekerjaan' },
    sectionsHint: 'Jumlah pekerjaan aktif per orang selalu ada.',
    groups: {
      event: { label: 'Tim Event', add: true },
      creative: { label: 'Tim Creative', add: true },
      ph: { label: 'Tim PH', add: true },
      finance: { label: 'Tim Finance & HRGA', add: true },
      leaders: { label: 'Leader tim Event (pekerjaan timnya sendiri)' },
      peers: { label: 'Antar rekan tim PH (beban kerja masing-masing)' },
    },
    groupsHint: 'Atasan yang tidak dicentang mendapat Rekap belum check-in secara terpisah. Penerimanya diatur di pesan itu.',
  },
  recapMorning: {
    slot: MORNING_SLOT, slots: range('08.30', '17.00'),
    fields: {
      opening: { label: 'Kalimat pembuka', default: 'Belum check-in pagi (batas 08:10 WIB) per pukul {jam} WIB hari ini:', hint: '{jam} otomatis diganti jam kirimnya.' },
      closing: EXTRA.closing,
    },
    groups: { all: { label: 'Atasan', add: true } },
    groupsHint: 'Penerima tambahan mendapat daftar semua divisi.',
  },
  projectDone: {
    slot: MORNING_SLOT, slots: SLOT_GRID,
    slotHint: 'To-do tahapan invoice untuk Finance dibuat pada jam yang sama.',
    fields: {
      opening: { label: 'Kalimat pembuka', default: 'Project berikut sudah selesai. Mohon report dan invoicing segera diproses agar tagihan ke klien bisa diterbitkan:' },
      closing: {
        label: 'Kalimat penutup', hint: '{finance} otomatis diganti nama staf Finance.',
        default: '{finance} (Finance) sudah mendapat to-do tahapan invoicing. Progresnya (terbit, dikirim, diterima klien, perkiraan bayar) bisa dipantau di halaman Invoice → Tracking Invoice.',
      },
    },
    groups: { all: { label: 'Penerima', rule: 'PIC project, Direktur divisi, dan Direktur Finance & HRGA', add: true } },
    groupsHint: 'Penerima tambahan mendapat semua project yang baru selesai.',
  },
  finance: {
    slot: MORNING_SLOT, slots: SLOT_GRID,
    fields: {
      text: {
        label: 'Isi pesan', required: '{project}', hint: '{project} otomatis diganti nama project-nya.',
        default: 'Harap isi tab Finance (Nilai & Estimasi Budget) untuk: {project}. Data ini dibutuhkan untuk laporan keuangan.',
      },
    },
    groups: { all: { label: 'Penerima', rule: 'PIC, PM, Produser, dan Direksi di project itu', add: true } },
    groupsHint: 'Penerima tambahan mendapat semua project yang datanya belum diisi.',
  },
  kpi: {
    slot: '09.00', slots: range('07.00', '21.00'),
    slotHint: 'Tanggalnya tetap, 5 hari sebelum batas pengisian.',
    fields: EXTRA,
    groups: { all: { label: 'Penerima', rule: 'Yang penilaiannya belum lengkap' } },
  },
  eveningReminder: {
    slot: '20.00', slots: range('17.30', '20.30'),
    slotHint: 'Paling lambat 20.30, karena batas laporan sore 21.00.',
    fields: {
      text: {
        label: 'Kalimat pembuka', hint: '{batas} otomatis diganti batas jamnya. Yang sedang event atau syuting tetap mendapat kalimat khusus.',
        default: 'Kamu belum mengirim laporan progress sore hari ini. Mohon update progress pekerjaanmu dan kirim laporan *sebelum pukul {batas} WIB*, karena ringkasan pekerjaanmu akan dibagikan ke atasanmu.',
      },
      closing: EXTRA.closing,
    },
    groups: { all: { label: 'Penerima', rule: 'Staf yang belum laporan sore' } },
  },
  eveningReport: {
    slot: EVENING_SLOT, slots: range('17.30', '22.00'),
    slotHint: 'Sebelum 21.00, daftar yang belum laporan sore tidak ikut karena batasnya belum lewat. Laporan ke grup WA tetap 21.00.',
    fields: EXTRA,
    sections: { missing: 'Belum laporan sore (untuk atasan)', done: 'Selesai hari ini', blocked: 'Tertahan', stale: 'Deadline lewat atau hari ini, belum diupdate', idle: 'Tidak ada pekerjaan' },
    sectionsHint: 'Jumlah pekerjaan per orang selalu ada.',
    groups: {
      event: { label: 'Tim Event', add: true },
      creative: { label: 'Tim Creative', add: true },
      ph: { label: 'Tim PH', add: true },
      finance: { label: 'Tim Finance & HRGA', add: true },
      leaders: { label: 'Leader tim Event (pekerjaan timnya sendiri)' },
    },
    groupsHint: 'Atasan yang tidak dicentang mendapat Rekap belum laporan sore secara terpisah. Penerimanya diatur di pesan itu.',
  },
  recapEvening: {
    slot: EVENING_SLOT, slots: range('21.30', '22.00'),
    fields: {
      opening: { label: 'Kalimat pembuka', default: 'Belum submit laporan progress sore (batas 21:00 WIB) per pukul {jam} WIB:', hint: '{jam} otomatis diganti jam kirimnya.' },
      closing: EXTRA.closing,
    },
    groups: { all: { label: 'Atasan', add: true } },
    groupsHint: 'Penerima tambahan mendapat daftar semua divisi.',
  },
}

/** Tambahan orang per kelompok dibatasi supaya semua pesan selesai terkirim sebelum batas waktu cron. */
export const MAX_ADDED = 5

export const slotOptions = key => [...new Set([PERSONAL_MESSAGES[key].slot, ...PERSONAL_MESSAGES[key].slots])].sort()

/** Gabungan pengaturan tersimpan dan bawaan: { key, enabled, slot, text, hide, groups }. */
export function resolvePersonal(key, saved = {}) {
  const def = PERSONAL_MESSAGES[key]
  return {
    key,
    enabled: saved.enabled !== false,
    slot: slotOptions(key).includes(saved.slot) ? saved.slot : def.slot,
    text: Object.fromEntries(Object.entries(def.fields).map(([f, d]) => [f, saved.text?.[f] ?? d.default])),
    hide: (saved.hide || []).filter(s => def.sections?.[s]),
    groups: Object.fromEntries(Object.keys(def.groups).map(g => [g, { off: saved.groups?.[g]?.off || [], add: saved.groups?.[g]?.add || [] }])),
  }
}

/** Dikirim ke WA orang ini? Notifikasi di aplikasi tidak terpengaruh. */
export const waAllowed = (cfg, group, userId) => cfg.enabled && !cfg.groups[group]?.off.includes(userId)
