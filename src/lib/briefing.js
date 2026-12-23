import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { sortByHierarchy } from '@/lib/teamGroups'
import { isWorkDay, holidayName } from '@/lib/holidays'
import { isFinanceDirector } from '@/lib/rbac'
import { loadAbsences, ABSENCE_LABEL } from '@/lib/absence'
import { loadHrdCalendar } from '@/lib/hrdCalendar'

// Meeting Morning Briefing di dalam app, lewat JaaS (Jitsi as a Service dari 8x8).
// Kunci JaaS diisi di Vercel env: JAAS_APP_ID, JAAS_KEY_ID, JAAS_PRIVATE_KEY.

export const JAAS_DOMAIN = '8x8.vc'
export const DIREKSI_ROLES = ['OWNER', 'DIRECTOR']
const ROOM_PREFIX = 'briefing-pagi'
const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']
// Staf yang tidak ikut briefing pagi (Office Boy). Tidak masuk daftar "tidak hadir" di rekap;
// kalau suatu hari ikut masuk, tetap tercatat hadir. Tambah email di sini bila ada yang serupa.
const BRIEFING_EXEMPT_EMAILS = ['sutrisna@watermark.co.id']
const BRIEFING_EXEMPT_NAMES = ['sutrisna']
export function isBriefingExempt(u) {
  return BRIEFING_EXEMPT_EMAILS.includes((u?.email || '').toLowerCase()) ||
    BRIEFING_EXEMPT_NAMES.includes((u?.name || '').trim().toLowerCase())
}

// Detak dari browser tiap 60 detik; jeda lebih panjang (HP terkunci, sinyal hilang) tidak dihitung penuh.
export const PING_SECONDS = 60
const MAX_PING_GAP_SECONDS = 90
// Dianggap masih di ruang kalau detak terakhir kurang dari 2 menit lalu.
const ONLINE_WINDOW_MS = 2 * 60 * 1000

export function todayWIB() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

export function isDireksi(user) {
  return DIREKSI_ROLES.includes(user?.role)
}

// Rekap kehadiran: Direksi, HRD, dan staf Finance (Bima dkk). Mengubah status tetap HRD/Owner.
const REKAP_FINANCE_ROLES = ['FINANCE', 'FINANCE_STAFF']
export function canSeeBriefingRekap(user) {
  return isDireksi(user) || !!user?.canHrdEvaluate || REKAP_FINANCE_ROLES.includes(user?.role)
}

export function roomNameFor(date) {
  return `${ROOM_PREFIX}-${date.replace(/-/g, '')}`
}

export function deviceLabel(ua = '') {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone/iPad'
  if (/Android/i.test(ua)) return 'Android'
  return 'Laptop/PC'
}

// ── Tabel kehadiran ──────────────────────────────────────────────────────────
// Dibuat otomatis (IF NOT EXISTS) supaya tidak perlu prisma db push manual.
export const BRIEFING_TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "BriefingAttendance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE INDEX IF NOT EXISTS "BriefingAttendance_date_idx" ON "BriefingAttendance"("date")',
  'CREATE INDEX IF NOT EXISTS "BriefingAttendance_userId_date_idx" ON "BriefingAttendance"("userId", "date")',
  `CREATE TABLE IF NOT EXISTS "BriefingExcuse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "setById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "BriefingExcuse_userId_date_key" ON "BriefingExcuse"("userId", "date")',
  'CREATE INDEX IF NOT EXISTS "BriefingExcuse_date_idx" ON "BriefingExcuse"("date")',
]

let tableReady = false
export async function ensureBriefingTable() {
  if (tableReady) return
  for (const sql of BRIEFING_TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

// ── Syarat masuk ─────────────────────────────────────────────────────────────
// Karyawan wajib mengisi tugas harian hari itu (WIB): menulis tugas personal baru,
// atau mengupdate status minimal 1 tugas (project/personal). Tugas lama yang belum
// disentuh hari ini tidak dihitung. Direksi bebas masuk.

/** Awal hari ini menurut WIB (00.00 WIB), sebagai Date UTC. */
export function startOfTodayWIB(now = Date.now()) {
  const ymd = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10)
  return new Date(Date.parse(ymd + 'T00:00:00Z') - 7 * 3600 * 1000)
}

export async function countTodayTasks(userId) {
  const since = startOfTodayWIB()
  const [created, updated] = await Promise.all([
    prisma.personalTask.count({ where: { userId, createdAt: { gte: since } } }),
    prisma.progressUpdate.count({
      where: { userId, OR: [{ createdAt: { gte: since } }, { updatedAt: { gte: since } }] },
    }),
  ])
  return created + updated
}

// Tombol cepat untuk karyawan yang tugasnya sudah habis: tugas harian "Menunggu brief".
export const WAITING_BRIEF_TITLE = 'Menunggu brief'
export const WAITING_BRIEF_GROUP = 'Menunggu brief'
const WAITING_BRIEF_DETAIL = 'Belum ada tugas'

function startOfTodayUTC() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

/** Buat tugas "Menunggu brief" hari ini; bila masih ada yang terbuka, catat update hari ini saja. */
export async function markWaitingBrief(userId) {
  const open = await prisma.personalTask.findFirst({
    where: { userId, title: WAITING_BRIEF_TITLE, status: { not: 'DONE' } },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  if (!open) {
    await prisma.personalTask.create({
      data: {
        userId, title: WAITING_BRIEF_TITLE, timing: 'daily',
        categoryGroup: WAITING_BRIEF_GROUP, categoryDetail: WAITING_BRIEF_DETAIL,
      },
    })
    return { created: true }
  }
  const date = startOfTodayUTC()
  await prisma.progressUpdate.upsert({
    where: { personalTaskId_userId_date: { personalTaskId: open.id, userId, date } },
    create: { personalTaskId: open.id, userId, date, status: 'ON_TRACK' },
    update: { status: 'ON_TRACK' },
  })
  return { created: false }
}

/** @returns {{ allowed: boolean, reason: string|null, todayTasks: number, direksi: boolean, configured: boolean }} */
export async function checkBriefingGate(user) {
  await loadHrdCalendar()
  const cfg = jaasConfig()
  const configured = !!cfg
  const direksi = isDireksi(user)
  if (user?.impersonating) return { allowed: false, reason: 'IMPERSONATING', todayTasks: 0, direksi, configured }
  const todayTasks = await countTodayTasks(user.id)
  if (!configured) return { allowed: false, reason: 'NOT_CONFIGURED', todayTasks, direksi, configured }
  if (cfg.error) return { allowed: false, reason: 'KEY_FORMAT', todayTasks, direksi, configured }
  // Sabtu, Minggu, dan tanggal merah tidak ada Morning Briefing: ruang tutup seharian untuk semua.
  const ymd = todayWIB()
  if (!isWorkDay(ymd)) return { allowed: false, reason: 'HOLIDAY', holiday: holidayName(ymd) || null, todayTasks, direksi, configured }
  // Hari kerja: ruang baru dibuka 07.30 WIB, untuk semua termasuk Direksi.
  if (isBriefingNotOpen()) return { allowed: false, reason: 'NOT_OPEN', todayTasks, direksi, configured }
  // 08.30 WIB briefing selesai: tombol masuk mati untuk semua, termasuk Direksi.
  // Yang masih di ruang tetap bisa sambung ulang.
  if (isBriefingEnded() && !(await inRoomNow(user.id))) {
    return { allowed: false, reason: 'ENDED', todayTasks, direksi, configured }
  }
  if (!direksi && isBriefingClosed() && !(await joinedToday(user.id))) {
    return { allowed: false, reason: 'CLOSED', todayTasks, direksi, configured }
  }
  if (!direksi && todayTasks < 1) return { allowed: false, reason: 'NO_TASK', todayTasks, direksi, configured }
  return { allowed: true, reason: null, todayTasks, direksi, configured }
}

// ── Jam briefing ────────────────────────────────────────────────────────────
// Hari kerja pukul 08.00 WIB; ruang ditutup 08.10 WIB untuk yang belum masuk hari itu
// (Direksi tetap bisa masuk; yang sudah masuk tetap bisa masuk lagi, misalnya sambung ulang suara).
export const BRIEFING_START = '08.00'
export const BRIEFING_OPEN = '07.30'
const OPEN_MINUTES = 7 * 60 + 30

/** true bila sekarang hari kerja dan belum 07.30 WIB (ruang belum dibuka). */
export function isBriefingNotOpen(now = Date.now()) {
  const wib = new Date(now + 7 * 3600 * 1000)
  const ymd = wib.toISOString().slice(0, 10)
  if (!isWorkDay(ymd)) return false
  return wib.getUTCHours() * 60 + wib.getUTCMinutes() < OPEN_MINUTES
}
export const BRIEFING_CLOSE = '08.10'
const CLOSE_MINUTES = 8 * 60 + 10

/** true bila sekarang hari kerja dan sudah lewat 08.10 WIB. */
export function isBriefingClosed(now = Date.now()) {
  const wib = new Date(now + 7 * 3600 * 1000)
  const ymd = wib.toISOString().slice(0, 10)
  if (!isWorkDay(ymd)) return false
  return wib.getUTCHours() * 60 + wib.getUTCMinutes() >= CLOSE_MINUTES
}

export const BRIEFING_END = '08.30'
const END_MINUTES = 8 * 60 + 30

/** true bila sekarang hari kerja dan sudah lewat 08.30 WIB (briefing selesai). */
export function isBriefingEnded(now = Date.now()) {
  const wib = new Date(now + 7 * 3600 * 1000)
  const ymd = wib.toISOString().slice(0, 10)
  if (!isWorkDay(ymd)) return false
  return wib.getUTCHours() * 60 + wib.getUTCMinutes() >= END_MINUTES
}

async function inRoomNow(userId) {
  await ensureBriefingTable()
  const row = await prisma.briefingAttendance.findFirst({
    where: { userId, date: todayWIB(), leftAt: null, lastSeenAt: { gte: new Date(Date.now() - ONLINE_WINDOW_MS) } },
    select: { id: true },
  })
  return !!row
}

async function joinedToday(userId) {
  await ensureBriefingTable()
  const row = await prisma.briefingAttendance.findFirst({ where: { userId, date: todayWIB() }, select: { id: true } })
  return !!row
}

// ── Keterangan tidak hadir (diisi HRD) ───────────────────────────────────────
export const EXCUSE_STATUSES = ['EVENT', 'SHOOTING', 'SAKIT', 'IZIN', 'LAINNYA']
// AWAY tidak bisa dipilih manual: otomatis dari cuti/ganti hari yang disetujui di aplikasi HRD
export const EXCUSE_LABEL = { EVENT: 'Event', SHOOTING: 'Shooting', SAKIT: 'Sakit', IZIN: 'Izin', LAINNYA: 'Lainnya', AWAY: ABSENCE_LABEL }

// Berlaku juga untuk yang hadir briefing (event/syuting setelahnya): bebas batas laporan sore, lihat lib/eventDay.js
export const EVENT_DAY_STATUSES = ['EVENT', 'SHOOTING']

/** HRD (akses HRD) dan Owner yang bisa mengubah status karyawan yang tidak hadir. */
// Yang boleh mengisi keterangan tidak hadir: Owner, HRD, dan Direktur Finance & HRGA.
export function canEditBriefingExcuse(user) {
  return !user?.impersonating && (user?.role === 'OWNER' || !!user?.canHrdEvaluate || isFinanceDirector(user))
}

/** Simpan atau hapus (status null) keterangan. Karyawan yang tercatat hadir hanya bisa ditandai Event/Shooting. */
export async function setBriefingExcuse({ userId, date, status, note, setById }) {
  await ensureBriefingTable()
  if (status && !EVENT_DAY_STATUSES.includes(status)) {
    const attended = await prisma.briefingAttendance.findFirst({ where: { userId, date }, select: { id: true } })
    if (attended) return { error: 'ATTENDED' }
  }
  if (!status) {
    await prisma.briefingExcuse.deleteMany({ where: { userId, date } })
    return { ok: true, excuse: null }
  }
  const data = { status, note: note || null, setById, updatedAt: new Date() }
  const excuse = await prisma.briefingExcuse.upsert({
    where: { userId_date: { userId, date } },
    create: { userId, date, ...data },
    update: data,
  })
  return { ok: true, excuse: { status: excuse.status, note: excuse.note } }
}

export async function countOnlineNow(date) {
  await ensureBriefingTable()
  const rows = await prisma.briefingAttendance.findMany({
    where: { date, leftAt: null, lastSeenAt: { gte: new Date(Date.now() - ONLINE_WINDOW_MS) } },
    select: { userId: true },
    distinct: ['userId'],
  })
  return rows.length
}

// Catat detak / keluar untuk satu baris kehadiran milik user.
export async function touchAttendance(id, userId, { leave = false } = {}) {
  await ensureBriefingTable()
  const row = await prisma.briefingAttendance.findFirst({ where: { id, userId } })
  if (!row) return null
  if (row.leftAt) return row
  const now = new Date()
  const gap = Math.max(0, Math.round((now.getTime() - row.lastSeenAt.getTime()) / 1000))
  return prisma.briefingAttendance.update({
    where: { id },
    data: {
      seconds: row.seconds + Math.min(gap, MAX_PING_GAP_SECONDS),
      lastSeenAt: now,
      ...(leave ? { leftAt: now } : {}),
    },
  })
}

// ── JaaS ─────────────────────────────────────────────────────────────────────
// Rapikan private key yang ditempel di Vercel: tanda kutip, "\n" sebagai teks, baris baru yang
// berubah jadi spasi (sering terjadi saat menempel dari HP), atau tanpa baris BEGIN/END.
export function normalizePem(raw) {
  let s = String(raw || '').trim()
  s = s.replace(/^["']+|["']+$/g, '').replace(/\\n/g, '\n').replace(/\r/g, '')
  const m = s.match(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/)
  const label = m ? m[1].trim() : 'PRIVATE KEY'
  const body = (m ? m[2] : s.replace(/-----[^-]*-----/g, '')).replace(/[^A-Za-z0-9+/=]/g, '')
  if (!body) return ''
  const lines = body.match(/.{1,64}/g) || []
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`
}

// null = kunci belum diisi. { error: 'KEY_FORMAT' } = private key tidak bisa dibaca.
export function jaasConfig() {
  const appId = process.env.JAAS_APP_ID?.trim().replace(/^["']+|["']+$/g, '')
  const keyIdRaw = process.env.JAAS_KEY_ID?.trim().replace(/^["']+|["']+$/g, '')
  const rawKey = process.env.JAAS_PRIVATE_KEY
  if (!appId || !keyIdRaw || !rawKey) return null
  let privateKey
  try {
    privateKey = crypto.createPrivateKey(normalizePem(rawKey))
  } catch (e) {
    console.error('JAAS_PRIVATE_KEY tidak terbaca:', e.message)
    return { error: 'KEY_FORMAT', appId }
  }
  // Key ID di console JaaS biasanya sudah berbentuk "<AppID>/<id>"
  const kid = keyIdRaw.includes('/') ? keyIdRaw : `${appId}/${keyIdRaw}`
  return { appId, kid, privateKey }
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

// JWT JaaS (RS256). Hanya dibuat di server setelah syarat masuk lolos.
export function signJaasJwt(cfg, { user, moderator }) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', kid: cfg.kid, typ: 'JWT' }
  const payload = {
    aud: 'jitsi',
    iss: 'chat',
    sub: cfg.appId,
    room: '*',
    iat: now,
    nbf: now - 10,
    exp: now + 3 * 3600,
    context: {
      user: {
        id: user.id,
        name: user.name || 'Tim Watermark',
        email: user.email || '',
        moderator: moderator ? 'true' : 'false',
      },
      features: {
        livestreaming: 'false',
        recording: 'false',
        transcription: 'false',
        'outbound-call': 'false',
        'sip-outbound-call': 'false',
      },
    },
  }
  const data = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const signature = crypto.createSign('RSA-SHA256').update(data).sign(cfg.privateKey)
  return `${data}.${base64url(signature)}`
}

// ── Rekap untuk HRD ──────────────────────────────────────────────────────────
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseRange(searchParams) {
  const today = todayWIB()
  let from = searchParams.get('from') || today
  let to = searchParams.get('to') || from
  if (!DATE_RE.test(from)) from = today
  if (!DATE_RE.test(to)) to = from
  if (to < from) [from, to] = [to, from]
  return { from, to }
}

function fmtTimeWIB(d) {
  if (!d) return ''
  return new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
}

/**
 * Rekap per tanggal per orang. Tanggal yang ada briefing-nya (minimal 1 orang masuk)
 * juga mencantumkan staff aktif yang tidak masuk.
 */
export async function buildBriefingRekap(from, to) {
  await loadHrdCalendar()
  await ensureBriefingTable()
  const [rows, allUsers] = await Promise.all([
    prisma.briefingAttendance.findMany({
      where: { date: { gte: from, lte: to } },
      orderBy: [{ date: 'asc' }, { joinedAt: 'asc' }],
    }),
    prisma.user.findMany({
      where: { employeeStatus: 'ACTIVE', email: { notIn: HIDDEN_EMAILS } },
      select: { id: true, name: true, email: true, role: true, divisi: true, jobTitle: true },
      orderBy: [{ teamOrder: 'asc' }, { name: 'asc' }],
    }),
  ])
  const excuses = await prisma.briefingExcuse.findMany({
    where: { date: { gte: from, lte: to } },
    select: { userId: true, date: true, status: true, note: true },
  })
  const absences = await loadAbsences({ from, to })
  const excuseOf = Object.fromEntries(excuses.map(x => [`${x.date}|${x.userId}`, { status: x.status, note: x.note }]))
  const userById = Object.fromEntries(allUsers.map(u => [u.id, u]))
  const users = allUsers.filter(u => !isBriefingExempt(u))
  const listedIds = new Set(users.map(u => u.id))

  const byDate = {}
  for (const r of rows) {
    const day = (byDate[r.date] ||= {})
    const e = (day[r.userId] ||= { firstJoin: r.joinedAt, lastOut: null, seconds: 0, sessions: 0, devices: new Set() })
    if (r.joinedAt < e.firstJoin) e.firstJoin = r.joinedAt
    const out = r.leftAt || r.lastSeenAt
    if (!e.lastOut || out > e.lastOut) e.lastOut = out
    e.seconds += r.seconds
    e.sessions += 1
    if (r.device) e.devices.add(r.device)
  }

  const days = Object.keys(byDate).sort().map(date => {
    const entries = byDate[date]
    // Satu daftar per hari, hadir dan tidak hadir bercampur, urut per divisi lalu jabatan
    // (sama dengan Nilai KPI / Rekap Bulanan); jabatan setara ikut urutan tim.
    // Yang hadir tapi tidak ada di daftar staf (akun nonaktif, atau staf yang dikecualikan tapi ikut masuk)
    const extraIds = Object.keys(entries).filter(id => !listedIds.has(id))
    const base = [...users.map(u => u.id), ...extraIds]
    const rows = sortByHierarchy(base.map(userId => {
      const u = userById[userId]
      const e = entries[userId]
      const row = {
        userId,
        name: u?.name || '(akun tidak aktif)',
        jobTitle: u?.jobTitle || '',
        divisi: u?.divisi || '',
        role: u?.role || null,
        present: !!e,
      }
      const excuse = excuseOf[`${date}|${userId}`] || null
      if (!e) return { ...row, excuse: excuse || (absences.get(userId)?.has(date) ? { status: 'AWAY', note: null } : null) }
      return {
        ...row,
        excuse: EVENT_DAY_STATUSES.includes(excuse?.status) ? excuse : null, // hadir, lalu event/syuting
        joinedAt: e.firstJoin,
        leftAt: e.lastOut,
        joinTime: fmtTimeWIB(e.firstJoin),
        leaveTime: fmtTimeWIB(e.lastOut),
        minutes: Math.round(e.seconds / 60),
        sessions: e.sessions,
        devices: [...e.devices].join(', '),
      }
    }), r => ({ role: r.role, divisi: r.divisi || null }))
    const hadir = rows.filter(r => r.present)
    const tidakHadir = rows.filter(r => !r.present)
    return { date, rows, hadir, tidakHadir }
  })
  return { from, to, days, totalStaff: users.length }
}

// ── Mode Presentasi ──────────────────────────────────────────────────────────
// Papan alur project di halaman Briefing. Satu orang memimpin (Direksi, PM, Producer);
// peserta lain mengikuti tampilannya lewat polling. Status disimpan di AppSetting per tanggal.
export const PRESENTER_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']
export const BOARD_STAGES = ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']

export function canPresent(user) {
  return PRESENTER_ROLES.includes(user?.role) && !user?.impersonating
}

// Kunci AppSetting status presentasi: per tanggal untuk Morning Briefing, per meeting untuk Meeting lain.
// Posisi gulir papan pemimpin disimpan di kunci terpisah, supaya simpan gulir tidak
// menimpa pilihan tahap/project yang disimpan bersamaan.
function presentasiKeys(date, meetingId) {
  return meetingId
    ? { main: `meeting_presentasi_${meetingId}`, scroll: `meeting_presentasi_scroll_${meetingId}` }
    : { main: `briefing_presentasi_${date}`, scroll: `briefing_presentasi_scroll_${date}` }
}

const EMPTY_PRESENTASI = { active: false, presenterId: null, presenterName: null, division: 'ALL', stage: 'HOLD', projectId: null, version: 0 }

// Pilihan divisi di papan. Awal presentasi mengikuti divisi pemimpin; Direksi dan divisi lain mulai dari Semua.
export const BOARD_DIVISIONS = ['ALL', 'EVENT', 'PH']
export function defaultBoardDivision(user) {
  return user?.divisi === 'EVENT' || user?.divisi === 'PH' ? user.divisi : 'ALL'
}

function parseJson(value) {
  try { return JSON.parse(value) || {} } catch { return {} }
}

export async function getPresentasi(date, { meetingId } = {}) {
  const keys = presentasiKeys(date, meetingId)
  const rows = await prisma.appSetting.findMany({ where: { key: { in: [keys.main, keys.scroll] } } })
  const main = rows.find(r => r.key === keys.main)
  const sc = rows.find(r => r.key === keys.scroll)
  const state = { ...EMPTY_PRESENTASI, ...(main ? parseJson(main.value) : {}) }
  const scroll = sc ? parseJson(sc.value) : {}
  return { ...state, scroll: Number(scroll.scroll) || 0, scrollAt: Number(scroll.scrollAt) || 0 }
}

export async function savePresentasi(date, next, { meetingId } = {}) {
  const { scroll, scrollAt, ...rest } = next
  const key = presentasiKeys(date, meetingId).main
  const value = JSON.stringify(rest)
  await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
  return next
}

export async function savePresentasiScroll(date, { scroll, scrollAt }, { meetingId } = {}) {
  const key = presentasiKeys(date, meetingId).scroll
  const value = JSON.stringify({ scroll, scrollAt })
  await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
}

/**
 * Aksi Mode Presentasi dari klien: { action: 'start' | 'stop' | 'set' | 'scroll', division?, stage?, projectId?, ratio?, at? }.
 * Hanya Direksi, PM, Producer. Saat presentasi berjalan hanya pemimpinnya yang bisa 'set'/'scroll';
 * 'stop' oleh pemimpin atau Direksi. → { status, json }
 */
export async function applyPresentasiAction(user, body, { date, meetingId } = {}) {
  if (!canPresent(user)) return { status: 403, json: { error: 'Hanya Direksi, PM, atau Producer yang bisa memimpin presentasi' } }
  const opt = { meetingId }
  const cur = await getPresentasi(date, opt)
  const mine = cur.active && cur.presenterId === user.id
  const locked = cur.active && !mine
  if (locked && body.action !== 'stop') {
    return { status: 409, json: { error: `Presentasi sedang dipimpin ${cur.presenterName || 'orang lain'}`, state: cur } }
  }
  if (locked && body.action === 'stop' && !isDireksi(user)) {
    return { status: 403, json: { error: 'Hanya pemimpin presentasi atau Direksi yang bisa mengakhiri', state: cur } }
  }
  let next = cur
  if (body.action === 'start') {
    const division = defaultBoardDivision(user)
    const stage = division === 'EVENT' && cur.stage === 'POST_PRODUCTION' ? 'HOLD' : cur.stage
    next = { ...cur, active: true, presenterId: user.id, presenterName: user.name || 'Pemimpin', division, stage, projectId: null, scroll: 0, scrollAt: 0, version: (cur.version || 0) + 1 }
  } else if (body.action === 'scroll') {
    // Posisi gulir papan pemimpin (0 = atas, 1 = bawah). at = jam HP pemimpin, dipakai peserta untuk urutan.
    if (!mine) return { status: 200, json: { state: cur } }
    const ratio = Number(body.ratio)
    const at = Number(body.at)
    if (!Number.isFinite(ratio) || !Number.isFinite(at)) return { status: 400, json: { error: 'Posisi tidak valid' } }
    const pos = { scroll: Math.min(1, Math.max(0, ratio)), scrollAt: at }
    await savePresentasiScroll(date, pos, opt)
    return { status: 200, json: { state: { ...cur, ...pos } } }
  } else if (body.action === 'stop') {
    next = { ...cur, active: false, version: (cur.version || 0) + 1 }
  } else if (body.action === 'set') {
    const division = BOARD_DIVISIONS.includes(body.division) ? body.division : (cur.division || 'ALL')
    let stage = BOARD_STAGES.includes(body.stage) ? body.stage : cur.stage
    if (division === 'EVENT' && stage === 'POST_PRODUCTION') stage = 'HOLD' // alur EO tanpa Post Production
    const projectId = typeof body.projectId === 'string' ? body.projectId : null
    next = { ...cur, active: true, presenterId: user.id, presenterName: user.name || 'Pemimpin', division, stage, projectId, version: (cur.version || 0) + 1 }
  } else {
    return { status: 400, json: { error: 'Permintaan tidak dikenal' } }
  }
  await savePresentasi(date, next, opt)
  if (body.action === 'start') await savePresentasiScroll(date, { scroll: 0, scrollAt: 0 }, opt)
  return { status: 200, json: { state: next } }
}

// ── Info tanggal per tahap di papan presentasi ──
const ymdOf = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
const dayDiff = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000)
const fmtShort = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Jumlah hari kerja sesudah `from` sampai dengan `to` (Sabtu, Minggu, libur nasional tidak dihitung). */
export function workDaysAfter(from, to) {
  let n = 0
  const d = new Date(from + 'T00:00:00Z')
  for (let i = 0; i < 400; i++) {
    d.setUTCDate(d.getUTCDate() + 1)
    const ymd = d.toISOString().slice(0, 10)
    if (ymd > to) break
    if (isWorkDay(ymd)) n++
  }
  return n
}

/**
 * Satu baris info yang disorot di papan, sesuai tahap project. Tanpa nominal uang.
 * - Pitching: tanggal submit proposal (dan round 2 bila ada)
 * - Menunggu hasil, Persiapan, Hari event: tanggal event dengan H-x
 * - Reporting: H+x hari kerja sejak event selesai
 * - Invoicing: invoice masih di Finance, atau sudah dikirim H+x (dari Tracking Invoice, "Tgl dikirim")
 */
export function boardInfo(p, today) {
  const dates = [p.startDate, p.endDate, ...(p.projectDates || []).flatMap(d => [d.startDate, d.endDate])].map(ymdOf).filter(Boolean).sort()
  const start = dates[0] || null
  const end = dates.at(-1) || null

  if (p.status === 'PITCHING') {
    const s1 = ymdOf(p.submitDate)
    const s2 = ymdOf(p.submitDate2)
    if (!s1 && !s2) return { text: 'Tanggal submit belum diisi', tone: 'muted' }
    return { text: [s1 && `Submit ${fmtShort(s1)}`, s2 && `Submit R2 ${fmtShort(s2)}`].filter(Boolean).join(' · '), tone: 'strong' }
  }
  if (['WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY'].includes(p.status)) {
    if (!start) return { text: 'Tanggal event belum diisi', tone: 'muted' }
    const label = start === end ? fmtShort(start) : `${fmtShort(start)} – ${fmtShort(end)}`
    if (today < start) return { text: `Event ${label} · H-${dayDiff(today, start)}`, tone: 'strong' }
    if (today <= end) return { text: `Event ${label} · berlangsung hari ini`, tone: 'strong' }
    return { text: `Event ${label} · sudah lewat H+${dayDiff(end, today)}`, tone: 'warn' }
  }
  if (p.status === 'REPORTING') {
    if (!end) return { text: 'Tanggal event belum diisi', tone: 'muted' }
    if (today <= end) return { text: `Event selesai ${fmtShort(end)}`, tone: 'strong' }
    return { text: `Event selesai ${fmtShort(end)} · H+${workDaysAfter(end, today)} hari kerja`, tone: 'strong' }
  }
  if (p.status === 'INVOICING') {
    const last = p.receivables?.[0]
    const sent = ymdOf(last?.sentAt)
    if (!sent) return { text: 'Invoice masih di Finance', tone: 'warn' }
    return { text: `Invoice dikirim ${fmtShort(sent)} · H+${Math.max(0, dayDiff(sent, today))}`, tone: 'strong' }
  }
  return null
}

// Isi papan: hanya nama, klien, PIC, tanggal, tahap, dan info tanggal. Tanpa angka uang.
export async function getBoardProjects() {
  await loadHrdCalendar()
  const projects = await prisma.project.findMany({
    where: { status: { in: BOARD_STAGES } },
    select: {
      id: true, name: true, status: true, division: true, startDate: true, endDate: true,
      submitDate: true, submitDate2: true,
      projectDates: { select: { startDate: true, endDate: true } },
      receivables: { select: { sentAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      client: { select: { name: true } },
      pic: { select: { name: true } },
    },
    orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
    take: 300,
  })
  const today = todayWIB()
  return projects.map(p => ({
    id: p.id,
    name: p.name,
    status: p.status,
    division: p.division,
    startDate: p.startDate,
    endDate: p.endDate,
    client: p.client?.name || null,
    pic: p.pic?.name || null,
    info: boardInfo(p, today),
  }))
}
