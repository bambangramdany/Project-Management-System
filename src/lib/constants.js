import { isWorkDay } from './holidays'

export const STATUS_PIPELINE = [
  'HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION',
  'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE', 'FAILED', 'CANCELED',
]

// Pipeline stages for EO (no POST_PRODUCTION)
export const EO_STATUS_PIPELINE = [
  'HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION',
  'EVENT_DAY', 'REPORTING', 'INVOICING', 'DONE', 'FAILED', 'CANCELED',
]

// Pipeline stages for PH (includes POST_PRODUCTION after EVENT_DAY)
export const PH_STATUS_PIPELINE = [
  'HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION',
  'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE', 'FAILED', 'CANCELED',
]

export const STATUS_LABEL = {
  HOLD: 'Hold',
  PITCHING: 'Pitching',
  WAITING_PITCH_RESULT: 'Waiting Result',
  PREPARATION: 'Preparation',
  EVENT_DAY: 'Project Day',
  POST_PRODUCTION: 'Post Production/Editing',
  REPORTING: 'Reporting',
  INVOICING: 'Invoicing',
  DONE: 'Done',
  FAILED: 'Failed',
  CANCELED: 'Canceled',
}

export const STATUS_COLOR = {
  HOLD: 'bg-gray-100 text-gray-600',
  PITCHING: 'bg-blue-100 text-blue-700',
  WAITING_PITCH_RESULT: 'bg-yellow-100 text-yellow-700',
  PREPARATION: 'bg-orange-100 text-orange-700',
  EVENT_DAY: 'bg-purple-100 text-purple-700',
  POST_PRODUCTION: 'bg-pink-100 text-pink-700',
  REPORTING: 'bg-indigo-100 text-indigo-700',
  INVOICING: 'bg-teal-100 text-teal-700',
  DONE: 'bg-green-100 text-green-700',
  FAILED: 'bg-red-100 text-red-700',
  CANCELED: 'bg-slate-100 text-slate-500',
}

// Lokasi/kota yang tersedia sebagai pilihan di multi-date project
export const PROJECT_LOCATIONS = [
  'Jakarta', 'Bandung', 'Surabaya', 'Yogyakarta', 'Semarang',
  'Bali / Denpasar', 'Medan', 'Makassar', 'Balikpapan', 'Palembang',
  'Pekanbaru', 'Manado', 'Lombok', 'Batam', 'Solo',
  'Malang', 'Bogor', 'Tangerang', 'Bekasi', 'Depok',
]

export const PITCH_RESULT_COLOR = {
  WIN: 'bg-green-100 text-green-700',
  LOSE: 'bg-red-100 text-red-700',
  NOT_FINAL: 'bg-yellow-100 text-yellow-700',
}

export const CATEGORY_LABEL = {
  MEETING_CONFERENCE: 'Meeting & Conference',
  ACTIVATION: 'Activation',
  LAUNCHING: 'Launching',
  EXHIBITION: 'Exhibition',
  INCENTIVE_GATHERING: 'Incentive & Gathering',
  SPONSORSHIP: 'Sponsorship',
  // Production House (PH)
  CORPORATE_PROFILE_BRANDING: 'Corporate Profile & Branding',
  COMMERCIAL_ADVERTISING: 'Commercial & Advertising',
  EVENT_DOCUMENTATION_HIGHLIGHT: 'Event Documentation & Highlight',
  SOCIAL_MEDIA_CONTENT: 'Social Media Content',
  TRAINING_INTERNAL_COMMUNICATION: 'Training & Internal Communication',
  PRODUCT_EXPLAINER_VIDEO: 'Product & Explainer Video',
  MOTION_GRAPHIC_ANIMATION: 'Motion Graphic & Animation',
  DOCUMENTARY_STORYTELLING: 'Documentary & Storytelling',
}

export const EO_CATEGORIES = ['MEETING_CONFERENCE', 'ACTIVATION', 'LAUNCHING', 'EXHIBITION', 'INCENTIVE_GATHERING', 'SPONSORSHIP']
export const PH_CATEGORIES = ['CORPORATE_PROFILE_BRANDING', 'COMMERCIAL_ADVERTISING', 'EVENT_DOCUMENTATION_HIGHLIGHT', 'SOCIAL_MEDIA_CONTENT', 'TRAINING_INTERNAL_COMMUNICATION', 'PRODUCT_EXPLAINER_VIDEO', 'MOTION_GRAPHIC_ANIMATION', 'DOCUMENTARY_STORYTELLING']

// SOP checklist templates — auto-generated as tasks when a project of the
// matching category is created, so no standard step gets skipped.
// `priority` defaults to MEDIUM if omitted.
const GENERAL_SOP_TASKS = [
  { title: 'Brief & kebutuhan klien dikonfirmasi', priority: 'HIGH' },
  { title: 'Susun proposal & RAB awal', priority: 'HIGH' },
  { title: 'Survey lokasi / venue', priority: 'MEDIUM' },
  { title: 'Konfirmasi vendor utama', priority: 'MEDIUM' },
  { title: 'Susun rundown acara', priority: 'MEDIUM' },
  { title: 'Briefing tim & vendor H-1', priority: 'HIGH' },
  { title: 'Pelaksanaan event', priority: 'HIGH' },
  { title: 'Dokumentasi & laporan akhir', priority: 'MEDIUM' },
  { title: 'Invoice & penagihan ke klien', priority: 'MEDIUM' },
]

export const SOP_TEMPLATES = {
  MEETING_CONFERENCE: [
    ...GENERAL_SOP_TASKS,
    { title: 'Setup ruang meeting & perlengkapan AV', priority: 'MEDIUM' },
    { title: 'Konfirmasi daftar peserta & undangan', priority: 'MEDIUM' },
  ],
  ACTIVATION: [
    ...GENERAL_SOP_TASKS,
    { title: 'Desain & produksi materi aktivasi (booth/branding)', priority: 'HIGH' },
    { title: 'Rekrutmen & briefing SPG/SPB/talent', priority: 'MEDIUM' },
  ],
  LAUNCHING: [
    ...GENERAL_SOP_TASKS,
    { title: 'Konsep kreatif & desain panggung disetujui klien', priority: 'HIGH' },
    { title: 'Koordinasi media & undangan press', priority: 'MEDIUM' },
  ],
  EXHIBITION: [
    ...GENERAL_SOP_TASKS,
    { title: 'Desain & produksi booth pameran', priority: 'HIGH' },
    { title: 'Koordinasi dengan penyelenggara pameran', priority: 'MEDIUM' },
  ],
  INCENTIVE_GATHERING: [
    ...GENERAL_SOP_TASKS,
    { title: 'Booking akomodasi & transportasi peserta', priority: 'HIGH' },
    { title: 'Susun itinerary acara/perjalanan', priority: 'MEDIUM' },
  ],
  SPONSORSHIP: [
    ...GENERAL_SOP_TASKS,
    { title: 'Finalisasi perjanjian sponsorship & deliverables', priority: 'HIGH' },
    { title: 'Laporan exposure/deliverables ke sponsor', priority: 'MEDIUM' },
  ],
}

export const BUDGET_TIER_LABEL = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
}

export const RECOMMENDATION_LABEL = {
  MAINTAIN: 'Maintain',
  PRIORITIZE: 'Prioritize',
  EVALUATE: 'Evaluate',
}

export const ACTIVE_STATUSES = ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']
export const CLOSED_STATUSES = ['DONE', 'FAILED', 'CANCELED']
export const WON_STATUSES = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']

// Hasil pitch tidak diisi manual, selalu mengikuti stage. Canceled = batal (bukan kalah).
// Hold tidak mengubah hasil, kecuali membersihkan "Kalah" sisa dari stage Failed.
export function pitchResultForStatus(status, current = null) {
  if (WON_STATUSES.includes(status)) return 'WIN'
  if (status === 'FAILED') return 'LOSE'
  if (status === 'CANCELED') return null
  if (status === 'PITCHING' || status === 'WAITING_PITCH_RESULT') return 'NOT_FINAL'
  return current === 'LOSE' ? null : current
}

// Project yang bisa dinilai: menang (hasil pitching WIN atau sudah tahap eksekusi),
// kecuali yang kalah, gagal, hold, atau batal.
export function isScorableProject(p) {
  if (p.pitchResult === 'LOSE' || p.pitchStatus === 'CANCEL_PROJECT') return false
  if (['HOLD', 'FAILED', 'CANCELED'].includes(p.status)) return false
  return p.pitchResult === 'WIN' || WON_STATUSES.includes(p.status)
}

// Workload scoring
// Default weight each project stage contributes to a person's workload score —
// separate weights for the PIC (PM/owner of the project) vs. other members,
// since not every stage requires every team member's involvement.
export const DEFAULT_WORKLOAD_WEIGHTS = {
  HOLD:                 { picWeight: 0,   memberWeight: 0 },
  PITCHING:             { picWeight: 1,   memberWeight: 0.5 },
  WAITING_PITCH_RESULT: { picWeight: 1,   memberWeight: 0 },
  PREPARATION:          { picWeight: 1,   memberWeight: 1 },
  EVENT_DAY:            { picWeight: 1.5, memberWeight: 1.5 },
  POST_PRODUCTION:      { picWeight: 1,   memberWeight: 1 },
  REPORTING:            { picWeight: 1,   memberWeight: 0.5 },
  INVOICING:            { picWeight: 0.5, memberWeight: 0 },
  DONE:                 { picWeight: 0,   memberWeight: 0 },
  FAILED:               { picWeight: 0,   memberWeight: 0 },
  CANCELED:             { picWeight: 0,   memberWeight: 0 },
}

// Default client-brief question templates, based on "Watermark Client Brief - General" guideline.
export const CLIENT_BRIEF_TEMPLATES = {
  EVENT: [
    'Apa tujuan utama event ini? (Brand awareness / Launch / Lead generation / Sales / Community engagement)',
    'KPI utama yang ingin dicapai?',
    'Apakah event ini bagian dari campaign besar?',
    'Positioning brand yang ingin diperkuat melalui event ini?',
    'Key message utama yang harus tersampaikan ke audience?',
    'Siapa target audience utama dan secondary audience?',
    'Format event yang diinginkan? (Exhibition / Roadshow / Launching / Community / Hybrid)',
    'Aktivitas utama di dalam event?',
    'Kebutuhan media handling & digital support?',
    'Kebutuhan community engagement (jika ada)?',
    'Lokasi & kebutuhan operasional khusus?',
    'Timeline pelaksanaan dan alur approval?',
    'Range budget dan prioritas utama?',
    'Definisi event sukses menurut klien?',
  ],
  PH: [
    'Tujuan utama video ini? (Company profile / Brand / Product / Internal / Campaign)',
    'Platform utama distribusi video?',
    'KPI yang diharapkan dari video ini?',
    'Persepsi brand yang ingin ditampilkan?',
    'Key message utama yang ingin disampaikan?',
    'Target audience utama dan level teknisnya?',
    'Pendekatan konten yang diinginkan? (Story-driven / Informative / Process-driven / Emotional)',
    'Elemen wajib ditampilkan (produk, aktivitas, management, dll)?',
    'Gaya visual & tone komunikasi yang diharapkan?',
    'Lokasi shooting & kondisi operasional?',
    'Deliverable yang dibutuhkan (durasi, cutdown, format, subtitle)?',
    'Timeline produksi & tahapan approval?',
    'Range budget?',
    'Definisi video sukses menurut klien?',
  ],
}

// Finance

export const DIVISION_LABEL = {
  EVENT: 'Event',
  CREATIVE: 'Creative',
  PH: 'Production House',
  FINANCE_HRGA: 'Finance / HR / GA',
}

export const EXPENSE_CATEGORIES = [
  'TICKET_TRANSPORT', 'ACCOMMODATION', 'VENUE_DP', 'VENUE_FINAL',
  'VENDOR_DP', 'VENDOR_FINAL', 'TALENT_HONOR', 'OPERATIONAL_OTHER',
]

export const EXPENSE_CATEGORY_LABEL = {
  TICKET_TRANSPORT: 'Tiket & Transport',
  ACCOMMODATION: 'Akomodasi',
  VENUE_DP: 'DP Venue',
  VENUE_FINAL: 'Pelunasan Venue',
  VENDOR_DP: 'DP Vendor',
  VENDOR_FINAL: 'Pelunasan Vendor',
  TALENT_HONOR: 'Talent / Honor',
  OPERATIONAL_OTHER: 'Operasional Lain',
}

export const PAYMENT_STATUS_LABEL = {
  PENDING_DIRECTOR: 'Menunggu Approval Direktur Divisi',
  PENDING_OWNER: 'Menunggu Approval Direktur Utama',   // legacy — tidak dipakai di alur baru
  PENDING_FINANCE_DIRECTOR: 'Menunggu Approval Direktur Finance',
  APPROVED_BY_DIRECTOR: 'Disetujui, Menunggu Pembayaran',
  REJECTED: 'Ditolak',
  PAID: 'Sudah Dibayar',
}

// Alur standar: PM → Direktur Divisi → Direktur Finance → Finance bayar
export const PAYMENT_STAGES = [
  { key: 'PENDING_DIRECTOR', label: 'Direktur Divisi' },
  { key: 'PENDING_FINANCE_DIRECTOR', label: 'Direktur Finance' },
  { key: 'APPROVED_BY_DIRECTOR', label: 'Pembayaran' },
  { key: 'PAID', label: 'Selesai' },
]

// Alur singkat jika Direktur Divisi yang submit (langsung Finance Director)
export const PAYMENT_STAGES_DIRECTOR = [
  { key: 'PENDING_FINANCE_DIRECTOR', label: 'Direktur Finance' },
  { key: 'APPROVED_BY_DIRECTOR', label: 'Pembayaran' },
  { key: 'PAID', label: 'Selesai' },
]

// Legacy — dipertahankan untuk PR lama yang masih di status PENDING_OWNER
export const PAYMENT_STAGES_WITH_OWNER = [
  { key: 'PENDING_OWNER', label: 'Direktur Utama' },
  { key: 'PENDING_FINANCE_DIRECTOR', label: 'Direktur Finance' },
  { key: 'APPROVED_BY_DIRECTOR', label: 'Pembayaran' },
  { key: 'PAID', label: 'Selesai' },
]

// KPI

// Prefix for group-level masukan (text feedback) KPI keys — filtered from score averages.
export const MASUKAN_PREFIX = '_masukan_'

/** Kunci berawalan "_" (masukan, _eval_note) adalah teks dengan nilai semu 3: jangan ikut dihitung.
 *  Saring di JS, bukan lewat `startsWith` Prisma: "_" adalah wildcard di LIKE. */
export const isScoredKpi = a => !a.kpiKey.startsWith('_')

/** Nilai yang masuk rata-rata performa dan nilai akhir: hanya dari atasan, Penilaian Diri tidak ikut. */
export const isSupervisorKpi = a => isScoredKpi(a) && a.evaluatorId !== a.userId

// Group metadata used by KpiTeamBoard and KpiMyResultPanel for section rendering.
export const KPI_GROUPS = {
  individu:   { label: 'Kompetensi Individu',        masukanKey: '_masukan_individu',   color: 'blue' },
  tim:        { label: 'Kerja Tim',                  masukanKey: '_masukan_tim',        color: 'green' },
  leadership: { label: 'Kepemimpinan',               masukanKey: '_masukan_leadership', color: 'purple' },
  role:       { label: 'Kompetensi Spesifik Role',   masukanKey: '_masukan_role',       color: 'amber' },
  auto:       { label: 'Disiplin Harian (Otomatis)', masukanKey: null,                  color: 'teal' },
}

// 5 kompetensi inti — dipakai untuk SEMUA role sebagai dasar penilaian
// kinerja bulanan (self-assessment & supervisor).
export const CORE_KPI = [
  { key: 'response_communication', label: 'Kecepatan Respons & Komunikasi', group: 'individu' },
  { key: 'on_time_discipline',     label: 'Ketepatan Waktu (Disiplin Deadline)', group: 'individu' },
  { key: 'work_quality',           label: 'Kualitas Hasil Kerja', group: 'individu' },
  { key: 'responsibility_initiative', label: 'Tanggung Jawab & Inisiatif', group: 'individu' },
  { key: 'teamwork',               label: 'Kolaborasi Tim', group: 'tim' },
  // Auto-dihitung dari DailyCheckIn — tidak dinilai manual
  { key: 'daily_checkin',   label: 'Disiplin Check-in Pagi (09:00)', auto: true, group: 'auto' },
  { key: 'evening_report',  label: 'Laporan Progress Harian (17:00–21:00)', auto: true, group: 'auto' },
]

// 3 kompetensi tambahan — hanya untuk role dengan tanggung jawab memimpin.
export const LEADERSHIP_KPI = [
  { key: 'decision_making',   label: 'Ketepatan Pengambilan Keputusan', group: 'leadership' },
  { key: 'delegation',        label: 'Arahan & Delegasi Tugas', group: 'leadership' },
  { key: 'team_development',  label: 'Pengembangan & Pembinaan Tim', group: 'leadership' },
]

// Indikator tambahan spesifik per role (di luar 5 kompetensi inti).
const ROLE_SPECIFIC_KPI = {
  PROJECT_MANAGER: [
    { key: 'win_rate',           label: 'Win rate pitching sesuai target', group: 'role' },
    { key: 'on_time_budget',     label: 'Project berjalan sesuai timeline & budget', group: 'role' },
    { key: 'client_satisfaction',label: 'Kepuasan klien (feedback / repeat order)', group: 'role' },
  ],
  PROJECT_OFFICER: [
    { key: 'execution_sop',        label: 'Eksekusi lapangan sesuai brief & SOP', group: 'role' },
    { key: 'progress_update',      label: 'Update progress & dokumentasi tepat waktu', group: 'role' },
    { key: 'field_problem_solving',label: 'Penanganan masalah lapangan (problem-solving)', group: 'role' },
    { key: 'vendor_database',      label: 'Kontribusi database vendor baru (target 4/bulan)', group: 'role' },
  ],
  PRODUCTION: [
    { key: 'equipment_ready',  label: 'Kelengkapan & kesiapan alat/produksi', group: 'role' },
    { key: 'zero_issue',       label: 'Zero technical issue saat event/shooting', group: 'role' },
    { key: 'budget_efficiency',label: 'Efisiensi penggunaan budget produksi', group: 'role' },
    { key: 'vendor_database',  label: 'Kontribusi database vendor baru (target 4/bulan)', group: 'role' },
  ],
  PRODUCER: [
    { key: 'production_planning',           label: 'Kualitas perencanaan produksi (jadwal, crew, lokasi)', group: 'role' },
    { key: 'client_creative_coordination',  label: 'Koordinasi dengan klien/tim kreatif (revisi terkendali)', group: 'role' },
    { key: 'production_budget_efficiency',  label: 'Efisiensi budget produksi vs hasil akhir', group: 'role' },
  ],
  EDITOR: [
    { key: 'edit_on_time',       label: 'Ketepatan waktu delivery hasil edit', group: 'role' },
    { key: 'edit_quality',       label: 'Kualitas hasil edit (sesuai brief: color/audio/pacing)', group: 'role' },
    { key: 'edit_revision_count',label: 'Jumlah revisi minimal (≤2x per deliverable)', group: 'role' },
  ],
  CREATIVE_LEAD: [
    { key: 'concept_approved',   label: 'Konsep kreatif disetujui klien di percobaan pertama', group: 'role' },
    { key: 'quality_consistency',label: 'Konsistensi kualitas & branding tim', group: 'role' },
  ],
  GRAPHIC_DESIGNER: [
    { key: 'on_time_design',  label: 'Ketepatan waktu desain sesuai deadline', group: 'role' },
    { key: 'minimal_revision',label: 'Revisi minimal (≤2x per deliverable)', group: 'role' },
    { key: 'brand_guideline', label: 'Kesesuaian dengan brand guideline', group: 'role' },
  ],
  STAGE_DESIGNER: [
    { key: 'design_brief_budget',label: 'Desain panggung/3D sesuai brief & budget', group: 'role' },
    { key: 'on_time_file',       label: 'Ketepatan waktu delivery file produksi', group: 'role' },
  ],
  MOTION_GRAPHICS: [
    { key: 'animation_quality',  label: 'Kualitas animasi & motion graphic (sesuai brief & brand)', group: 'role' },
    { key: 'on_time_delivery',   label: 'Ketepatan waktu delivery file video/animasi', group: 'role' },
    { key: 'revision_minimal',   label: 'Revisi minimal (≤2× per deliverable)', group: 'role' },
    { key: 'format_ready',       label: 'Kesiapan format file sesuai platform (sosmed, tayang, presentasi)', group: 'role' },
  ],
  CONTENT_CREATOR: [
    { key: 'content_calendar',label: 'Output konten sesuai kalender konten', group: 'role' },
    { key: 'on_time_publish', label: 'Ketepatan waktu editing & publish', group: 'role' },
  ],
  FINANCE: [
    { key: 'payment_sla',    label: 'Proses pembayaran tepat waktu (sesuai SLA)', group: 'role' },
    { key: 'budget_accuracy',label: 'Akurasi laporan budget vs realisasi', group: 'role' },
    { key: 'compliance',     label: 'Kepatuhan dokumen & approval', group: 'role' },
  ],
  FINANCE_STAFF: [
    { key: 'payment_sla',    label: 'Proses pembayaran tepat waktu (sesuai SLA)', group: 'role' },
    { key: 'budget_accuracy',label: 'Akurasi laporan budget vs realisasi', group: 'role' },
    { key: 'compliance',     label: 'Kepatuhan dokumen & approval', group: 'role' },
  ],
  MEMBER: [
    { key: 'task_on_time',   label: 'Penyelesaian task sesuai deadline', group: 'role' },
    { key: 'admin_complete', label: 'Kelengkapan administrasi & dokumentasi', group: 'role' },
  ],
  INTERNSHIP: [
    { key: 'task_on_time',  label: 'Penyelesaian task sesuai deadline', group: 'role' },
    { key: 'learning_speed',label: 'Kecepatan belajar & adaptasi', group: 'role' },
    { key: 'proactivity',   label: 'Inisiatif & proaktif bertanya/membantu', group: 'role' },
  ],
  DIRECTOR: [
    { key: 'approval_speed',label: 'Approval pengajuan tepat waktu', group: 'role' },
    { key: 'team_health',   label: 'Kesehatan pipeline & utilisasi tim divisi', group: 'role' },
  ],
}

// Role yang mendapat dimensi Leadership tambahan.
const LEADERSHIP_ROLES = ['PROJECT_MANAGER', 'DIRECTOR', 'OWNER', 'CREATIVE_LEAD']

// Final KPI set per role: 5 kompetensi inti + (leadership jika applicable) + indikator spesifik role.
export const KPI_BY_ROLE = Object.fromEntries(
  Object.keys(ROLE_SPECIFIC_KPI).map(role => [
    role,
    [
      ...CORE_KPI,
      ...(LEADERSHIP_ROLES.includes(role) ? LEADERSHIP_KPI : []),
      ...ROLE_SPECIFIC_KPI[role],
    ],
  ])
)

// Fallback for roles without ROLE_SPECIFIC_KPI entry (e.g. OWNER)
export function getKpiByRole(role) {
  if (KPI_BY_ROLE[role]) return KPI_BY_ROLE[role]
  return [
    ...CORE_KPI,
    ...(LEADERSHIP_ROLES.includes(role) ? LEADERSHIP_KPI : []),
  ]
}

export const KPI_SCORE_LABEL = { 1: 'Kurang', 2: 'Cukup', 3: 'Baik', 4: 'Sangat Baik', 5: 'Istimewa' }

// Batas pengisian Penilaian Diri, KPI, dan Penilaian Project: pukul 23.59 WIB pada
//   - 3 hari kerja sebelum tanggal terakhir bulan;
//   - Desember: 7 hari kerja sebelum 25 Desember (dipakai untuk penilaian akhir tahun).
// Periode sebelum DEADLINE_RULE_FROM memakai aturan lama (hari terakhir bulan).
export const DEADLINE_RULE_FROM = '2027-01'
// Sejak periode ini, yang terlambat atau tidak mengisi berstatus Rapor Merah
export const RAPOR_FROM = '2026-12'

function workDaysBefore(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`)
  while (n > 0) {
    d.setUTCDate(d.getUTCDate() - 1)
    if (isWorkDay(d.toISOString().slice(0, 10))) n--
  }
  return d.toISOString().slice(0, 10)
}

/** Tanggal batas pengisian periode YYYY-MM, sebagai YYYY-MM-DD. */
export function kpiDeadlineYmd(period) {
  const [y, m] = period.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  if (period < DEADLINE_RULE_FROM) return lastDay
  return m === 12 ? workDaysBefore(`${period}-25`, 7) : workDaysBefore(lastDay, 3)
}

export function kpiDeadlineDay(period) {
  return Number(kpiDeadlineYmd(period).slice(8))
}

/** Saat batas pengisian periode YYYY-MM (23.59 WIB = 16.59 UTC). */
export function kpiDeadline(period) {
  return new Date(`${kpiDeadlineYmd(period)}T16:59:59.999Z`)
}

/** Mis. "27 Januari pukul 23.59 WIB". */
export function kpiDeadlineText(period) {
  const month = new Date(`${period}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', timeZone: 'UTC' })
  return `${kpiDeadlineDay(period)} ${month} pukul 23.59 WIB`
}

/**
 * Periode batas Penilaian Project: bulan selesainya project. Bila selesai pada atau sesudah
 * batas bulan itu, ikut batas bulan berikutnya. null bila project belum bertanggal.
 */
export function projectScorePeriod(project) {
  const spans = project.projectDates?.length ? project.projectDates : [project]
  const ends = spans.map(s => s.endDate || s.startDate).filter(Boolean).map(d => new Date(d).getTime())
  if (!ends.length) return null
  const end = new Date(Math.max(...ends) + 7 * 3600000).toISOString().slice(0, 10)
  const month = end.slice(0, 7)
  if (end < kpiDeadlineYmd(month)) return month
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7)
}

export function resolveKpiPeriod(date = new Date()) {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  let y = date.getFullYear()
  let m = date.getMonth()
  if (date.getDate() > lastDay) {
    m += 1
    if (m > 11) { m = 0; y += 1 }
  }
  return `${y}-${String(m + 1).padStart(2, '0')}`
}

// Lose-reason options for project evaluation notes (FAILED status)
export const LOSE_REASON_OPTIONS = [
  'Proposal kurang detail',
  'Creative kurang menarik',
  'Budget terlalu tinggi',
  'Telat submit',
  'Relasi/koneksi klien dengan kompetitor lebih kuat',
]

// Project bonus scoring (per-project, independent of monthly KPI cycle)
export const PROJECT_SCORE_CRITERIA = [
  { key: 'contribution', label: 'Kontribusi terhadap keberhasilan project' },
  { key: 'quality', label: 'Kualitas eksekusi pekerjaan' },
  { key: 'teamwork', label: 'Kerjasama & komunikasi tim' },
]

// Indikator tambahan khusus role — dinilai bersamaan dengan 3 kriteria
// universal di atas, agar evaluasi per-project juga menangkap hal-hal
// spesifik yang menjadi tanggung jawab utama role tersebut di project ini.
export const PROJECT_SCORE_EXTRA_BY_ROLE = {
  PROJECT_MANAGER: [
    { key: 'profitability', label: 'Profitabilitas project vs RAB' },
    { key: 'client_satisfaction_project', label: 'Kepuasan klien pada project ini' },
  ],
  PROJECT_OFFICER: [
    { key: 'field_execution', label: 'Kelancaran eksekusi lapangan' },
    { key: 'documentation_project', label: 'Dokumentasi & laporan project lengkap' },
    { key: 'vendor_rating_project', label: 'Penilaian vendor yang digunakan di project ini' },
  ],
  PRODUCTION: [
    { key: 'equipment_readiness_project', label: 'Kesiapan alat tepat waktu' },
    { key: 'zero_issue_project', label: 'Zero issue saat hari-H' },
    { key: 'vendor_rating_project', label: 'Penilaian vendor yang digunakan di project ini' },
  ],
  PRODUCER: [
    { key: 'production_schedule', label: 'Ketepatan jadwal produksi' },
    { key: 'crew_budget_management', label: 'Manajemen crew & budget' },
  ],
  EDITOR: [
    { key: 'delivery_deadline', label: 'Ketepatan deadline delivery' },
    { key: 'revision_count_project', label: 'Jumlah revisi (sesuai target)' },
  ],
}

export const PAYMENT_TERM_LABEL = {
  DP: 'DP (Uang Muka)',
  PELUNASAN: 'Pelunasan',
  FULL: 'Pelunasan Sekaligus',
}

export const PAYMENT_STATUS_COLOR = {
  PENDING_DIRECTOR: 'bg-yellow-100 text-yellow-700',
  PENDING_OWNER: 'bg-purple-100 text-purple-700',
  PENDING_FINANCE_DIRECTOR: 'bg-orange-100 text-orange-700',
  APPROVED_BY_DIRECTOR: 'bg-blue-100 text-blue-700',
  REJECTED: 'bg-red-100 text-red-700',
  PAID: 'bg-green-100 text-green-700',
}

// Opex (operational expenses)
export const OPEX_CATEGORIES = [
  'Sewa & Utilitas',
  'Gaji & Tunjangan',
  'Beban Project Reguler',
  'Operasional Kantor',
  'Marketing',
  'Transportasi',
  'Langganan & Software',
  'Pajak & Legal',
  'Lainnya',
]

// Asset register
export const ASSET_CATEGORY_LABEL = {
  VEHICLE: 'Kendaraan',
  ELECTRONICS: 'Elektronik',
  EQUIPMENT: 'Peralatan',
  PROPERTY: 'Properti',
  FURNITURE: 'Furniture',
  SOFTWARE: 'Software / Lisensi',
  CRYPTO: 'Crypto',
  OTHER: 'Lainnya',
}

export const ASSET_CONDITION_LABEL = {
  BAIK: 'Baik',
  RUSAK_RINGAN: 'Rusak Ringan',
  RUSAK_BERAT: 'Rusak Berat',
}

export const VENDOR_TYPES = [
  'Venue',
  'Talent / Entertainment',
  'Production',
  'Equipment & Rental',
  'Catering & F&B',
  'Merchandise & Printing',
  'Creative & Design',
  'Agency / Specialist',
  'Logistic & Operational',
  'Digital & Technology',
  'Other',
]

export const VENDOR_STATUSES = ['Active', 'Inactive', 'Blacklist']

// SCM Tier System
export const VENDOR_TIERS = ['A', 'B', 'C']

export const VENDOR_TIER_LABEL = {
  A: 'Tier A — Premium',
  B: 'Tier B — Standar',
  C: 'Tier C — Cadangan',
}

export const VENDOR_TIER_SHORT = {
  A: 'Premium',
  B: 'Standar',
  C: 'Cadangan',
}

export const VENDOR_TIER_COLOR = {
  A: { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-300', badge: 'bg-yellow-400 text-yellow-900' },
  B: { bg: 'bg-gray-100',   text: 'text-gray-700',   border: 'border-gray-300',   badge: 'bg-gray-500 text-white'        },
  C: { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-300', badge: 'bg-orange-700 text-white'      },
}

export const VENDOR_TIER_MIN_SLOTS = 4  // minimum vendor per tier per sub-category

// 5-dimension scorecard weights (must sum to 1)
export const SCORECARD_DIMENSIONS = [
  { key: 'ratingQuality',       label: 'Kualitas Output',          weight: 0.35 },
  { key: 'ratingTimeliness',    label: 'Ketepatan Waktu',          weight: 0.25 },
  { key: 'ratingCommunication', label: 'Komunikasi & Koordinasi',  weight: 0.20 },
  { key: 'ratingValue',         label: 'Value for Money',          weight: 0.10 },
  { key: 'ratingFlexibility',   label: 'Fleksibilitas',            weight: 0.10 },
]

export function computeScorecardAvg(dims) {
  const total = SCORECARD_DIMENSIONS.reduce((sum, d) => {
    const val = dims[d.key]
    return val != null ? sum + val * d.weight : sum
  }, 0)
  const weightSum = SCORECARD_DIMENSIONS.reduce((sum, d) => {
    return dims[d.key] != null ? sum + d.weight : sum
  }, 0)
  return weightSum > 0 ? Math.round((total / weightSum) * 10) / 10 : null
}

// Sub-categories per vendor type — used to narrow down search/filter
// (e.g. Talent / Entertainment -> MC, Band, Dancer, etc).
export const VENDOR_SUBCATEGORIES = {
  'Venue': ['Ballroom', 'Hotel', 'Outdoor', 'Convention Center', 'Restoran', 'Studio', 'Lainnya'],
  'Talent / Entertainment': ['MC', 'Band', 'Singer', 'DJ', 'Dancer', 'Magician', 'Comedian', 'Public Figure / KOL', 'Lainnya'],
  'Production': ['Sound System', 'Lighting', 'Multimedia / LED', 'Stage & Decoration', 'Rigging', 'Lainnya'],
  'Equipment & Rental': ['Furniture', 'Tenda', 'Genset', 'AC', 'Audio Visual', 'Lainnya'],
  'Catering & F&B': ['Catering', 'Coffee Cart', 'Bakery', 'Lainnya'],
  'Merchandise & Printing': ['Merchandise', 'Printing / Banner', 'Souvenir', 'Lainnya'],
  'Creative & Design': ['Graphic Design', 'Videography', 'Photography', 'Content Creator', 'Lainnya'],
  'Agency / Specialist': ['Talent Agency', 'Event Agency', 'PR Agency', 'Lainnya'],
  'Logistic & Operational': ['Transportasi', 'Security', 'Usher / SPG', 'Cleaning Service', 'Lainnya'],
  'Digital & Technology': ['Livestreaming', 'Registration System', 'App Development', 'Lainnya'],
  'Other': ['Lainnya'],
}
