import { prisma } from '@/lib/prisma'
import { isDireksi, startOfTodayWIB } from '@/lib/briefing'
import { sortByHierarchy } from '@/lib/teamGroups'
import { sendPushToUsers } from '@/lib/push'

// Meeting selain Morning Briefing (menu Meeting). Ruang JaaS yang sama, satu ruang per meeting.
// Hanya peserta yang diundang (dan pembuatnya) yang bisa masuk; Owner bisa masuk semua.

export const MEETING_CREATOR_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER']
export const DURATIONS = [30, 60, 90, 120]
// Ruang bisa dimasuki dari 15 menit sebelum mulai sampai 30 menit setelah jadwal selesai.
const OPEN_BEFORE_MS = 15 * 60 * 1000
const OPEN_AFTER_MS = 30 * 60 * 1000
const MAX_PING_GAP_SECONDS = 90
const HIDDEN_EMAILS = ['hrdwatermark@gmail.com']

export const MEETING_TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "Meeting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL DEFAULT 60,
    "createdById" TEXT NOT NULL,
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE INDEX IF NOT EXISTS "Meeting_startAt_idx" ON "Meeting"("startAt")',
  // Opsi Mode Presentasi (papan progres project, seperti di Morning Briefing)
  'ALTER TABLE "Meeting" ADD COLUMN IF NOT EXISTS "presentasi" BOOLEAN NOT NULL DEFAULT false',
  `CREATE TABLE IF NOT EXISTS "MeetingParticipant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "MeetingParticipant_meetingId_userId_key" ON "MeetingParticipant"("meetingId", "userId")',
  'CREATE INDEX IF NOT EXISTS "MeetingParticipant_userId_idx" ON "MeetingParticipant"("userId")',
  `CREATE TABLE IF NOT EXISTS "MeetingAttendance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "device" TEXT)`,
  'CREATE INDEX IF NOT EXISTS "MeetingAttendance_meetingId_idx" ON "MeetingAttendance"("meetingId")',
]

let tableReady = false
export async function ensureMeetingTables() {
  if (tableReady) return
  for (const sql of MEETING_TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

export function canCreateMeeting(user) {
  return !!user && !user.impersonating && MEETING_CREATOR_ROLES.includes(user.role)
}

export function meetingWindow(m) {
  const start = new Date(m.startAt).getTime()
  return { opensAt: start - OPEN_BEFORE_MS, closesAt: start + m.durationMin * 60 * 1000 + OPEN_AFTER_MS }
}

export function meetingRoomName(id) {
  return `wtm-meeting-${id}`
}

/** "2026-12-21" + "14:00" (WIB) → Date, atau null bila tidak valid. */
export function parseWIB(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) return null
  const d = new Date(`${date}T${time}:00+07:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

async function usersById(ids) {
  if (!ids.length) return new Map()
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, role: true, divisi: true, jobTitle: true, teamOrder: true },
  })
  return new Map(users.map(u => [u.id, u]))
}

function canSee(user, meeting, participantIds) {
  return user.role === 'OWNER' || meeting.createdById === user.id || participantIds.includes(user.id)
}

function shape(m, participants, users, user, now = Date.now()) {
  const ids = participants.filter(p => p.meetingId === m.id).map(p => p.userId)
  const { opensAt, closesAt } = meetingWindow(m)
  return {
    id: m.id,
    title: m.title,
    startAt: m.startAt,
    durationMin: m.durationMin,
    presentasi: !!m.presentasi,
    createdById: m.createdById,
    createdByName: users.get(m.createdById)?.name || '',
    participantCount: ids.length,
    isCreator: m.createdById === user.id,
    canManage: m.createdById === user.id || user.role === 'OWNER',
    open: now >= opensAt && now <= closesAt,
    ended: now > closesAt,
  }
}

/** Meeting hari ini dan yang akan datang yang boleh dilihat user. */
export async function listMeetingsFor(user) {
  await ensureMeetingTables()
  const since = startOfTodayWIB()
  const mine = user.role === 'OWNER'
    ? null
    : (await prisma.meetingParticipant.findMany({ where: { userId: user.id }, select: { meetingId: true } })).map(p => p.meetingId)
  const meetings = await prisma.meeting.findMany({
    where: {
      canceledAt: null,
      startAt: { gte: since },
      ...(mine ? { OR: [{ createdById: user.id }, { id: { in: mine } }] } : {}),
    },
    orderBy: { startAt: 'asc' },
    take: 50,
  })
  const participants = meetings.length
    ? await prisma.meetingParticipant.findMany({ where: { meetingId: { in: meetings.map(m => m.id) } }, select: { meetingId: true, userId: true } })
    : []
  const users = await usersById([...new Set(meetings.map(m => m.createdById))])
  const now = Date.now()
  return meetings
    .map(m => shape(m, participants, users, user, now))
    .filter(m => !m.ended)
}

/** Detail satu meeting (peserta + daftar hadir) bila user boleh melihatnya, selain itu null. */
export async function getMeetingFor(user, id) {
  await ensureMeetingTables()
  const m = await prisma.meeting.findUnique({ where: { id } })
  if (!m || m.canceledAt) return null
  const participants = await prisma.meetingParticipant.findMany({ where: { meetingId: id }, select: { meetingId: true, userId: true } })
  const ids = participants.map(p => p.userId)
  if (!canSee(user, m, ids)) return null
  const attendance = await prisma.meetingAttendance.findMany({ where: { meetingId: id }, orderBy: { joinedAt: 'asc' } })
  const users = await usersById([...new Set([...ids, m.createdById, ...attendance.map(a => a.userId)])])
  const firstJoin = new Map()
  for (const a of attendance) if (!firstJoin.has(a.userId)) firstJoin.set(a.userId, a.joinedAt)
  const people = sortByHierarchy(ids.map(uid => users.get(uid)).filter(Boolean)).map(u => ({
    id: u.id, name: u.name, jobTitle: u.jobTitle || '', joinedAt: firstJoin.get(u.id) || null,
  }))
  return { ...shape(m, participants, users, user), participants: people }
}

/**
 * Buat meeting. input: { title, date, time, durationMin, presentasi, userIds[], divisi[] }
 * Peserta = orang yang dipilih + semua karyawan aktif di divisi yang dipilih + pembuatnya.
 */
export async function createMeeting(user, input) {
  await ensureMeetingTables()
  const title = String(input.title || '').trim().slice(0, 120)
  if (!title) return { error: 'Isi judul meeting.' }
  const startAt = parseWIB(input.date, input.time)
  if (!startAt) return { error: 'Tanggal atau jam tidak valid.' }
  if (startAt.getTime() < Date.now() - 15 * 60 * 1000) return { error: 'Jam mulai sudah lewat.' }
  const durationMin = DURATIONS.includes(Number(input.durationMin)) ? Number(input.durationMin) : 60
  const ids = [...new Set([user.id, ...(await resolveInvitees(input))])]
  if (ids.length < 2) return { error: 'Pilih minimal 1 peserta.' }

  const meeting = await prisma.meeting.create({ data: { title, startAt, durationMin, presentasi: input.presentasi === true, createdById: user.id } })
  await prisma.meetingParticipant.createMany({ data: ids.map(userId => ({ meetingId: meeting.id, userId })), skipDuplicates: true })
  await notifyInvited(meeting, ids.filter(id => id !== user.id), user)
  return { meeting }
}

/** Orang yang dipilih + divisi yang dipilih → id karyawan aktif. */
async function resolveInvitees(input) {
  const pickedIds = Array.isArray(input.userIds) ? input.userIds.filter(x => typeof x === 'string').slice(0, 100) : []
  const divisi = Array.isArray(input.divisi) ? input.divisi.filter(x => typeof x === 'string').slice(0, 10) : []
  if (!pickedIds.length && !divisi.length) return []
  const users = await prisma.user.findMany({
    where: {
      employeeStatus: 'ACTIVE',
      email: { notIn: HIDDEN_EMAILS },
      OR: [{ id: { in: pickedIds } }, ...(divisi.length ? [{ divisi: { in: divisi } }] : [])],
    },
    select: { id: true },
  })
  return users.map(u => u.id)
}

/** Tambah peserta ke meeting yang sudah dibuat (pembuat atau Owner). Peserta baru dapat notifikasi. */
export async function addParticipants(user, id, input) {
  await ensureMeetingTables()
  const m = await prisma.meeting.findUnique({ where: { id } })
  if (!m || m.canceledAt) return { error: 'NOT_FOUND' }
  if (m.createdById !== user.id && user.role !== 'OWNER') return { error: 'FORBIDDEN' }
  if (Date.now() > meetingWindow(m).closesAt) return { error: 'Meeting ini sudah selesai.' }
  const existing = new Set((await prisma.meetingParticipant.findMany({ where: { meetingId: id }, select: { userId: true } })).map(p => p.userId))
  const fresh = (await resolveInvitees(input)).filter(uid => !existing.has(uid))
  if (!fresh.length) return { error: 'Pilih orang yang belum diundang.' }
  await prisma.meetingParticipant.createMany({ data: fresh.map(userId => ({ meetingId: id, userId })), skipDuplicates: true })
  await notifyInvited(m, fresh, user)
  return { added: fresh.length }
}

function whenLabel(startAt) {
  const d = new Date(startAt)
  const day = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  return `${day}, ${time} WIB`
}

/**
 * Undangan meeting: notifikasi di aplikasi (lonceng) + push ke HP yang sudah menyalakan notifikasi.
 * Gagal kirim tidak membatalkan pembuatan meeting.
 */
async function notifyInvited(meeting, userIds, by) {
  if (!userIds.length) return
  const link = `/meeting/${meeting.id}`
  const title = `Undangan meeting: ${meeting.title}`
  const message = `${whenLabel(meeting.startAt)} · dari ${by.name || 'tim'}`
  try {
    await prisma.notification.createMany({
      data: userIds.map(userId => ({ userId, type: 'MEETING_INVITE', title, message, link })),
    })
  } catch (e) {
    console.error('[meeting] gagal membuat notifikasi', e?.message || e)
  }
  try {
    await sendPushToUsers(userIds, { title, body: message, url: link, tag: `meeting-${meeting.id}` }, { ttl: 6 * 3600 })
  } catch (e) {
    console.error('[meeting] gagal kirim push', e?.message || e)
  }
}

export async function cancelMeeting(user, id) {
  await ensureMeetingTables()
  const m = await prisma.meeting.findUnique({ where: { id } })
  if (!m || m.canceledAt) return { error: 'NOT_FOUND' }
  if (m.createdById !== user.id && user.role !== 'OWNER') return { error: 'FORBIDDEN' }
  await prisma.meeting.update({ where: { id }, data: { canceledAt: new Date() } })
  return { ok: true }
}

/** Boleh masuk ruang sekarang? → { allowed, reason, meeting, moderator } */
export async function checkMeetingGate(user, id) {
  if (user?.impersonating) return { allowed: false, reason: 'Tidak bisa masuk meeting di mode pengawasan.' }
  const m = await getMeetingFor(user, id)
  if (!m) return { allowed: false, reason: 'Meeting tidak ditemukan atau kamu tidak diundang.', status: 404 }
  const { opensAt, closesAt } = meetingWindow(m)
  const now = Date.now()
  if (now < opensAt) return { allowed: false, reason: 'Ruang dibuka 15 menit sebelum meeting mulai.' }
  if (now > closesAt) return { allowed: false, reason: 'Meeting ini sudah selesai.' }
  return { allowed: true, meeting: m, moderator: m.createdById === user.id || isDireksi(user) }
}

export async function touchMeetingAttendance(id, userId, { leave = false } = {}) {
  await ensureMeetingTables()
  const row = await prisma.meetingAttendance.findFirst({ where: { id, userId } })
  if (!row) return null
  if (row.leftAt) return row
  const now = new Date()
  const gap = Math.max(0, Math.round((now.getTime() - row.lastSeenAt.getTime()) / 1000))
  return prisma.meetingAttendance.update({
    where: { id },
    data: { seconds: row.seconds + Math.min(gap, MAX_PING_GAP_SECONDS), lastSeenAt: now, ...(leave ? { leftAt: now } : {}) },
  })
}
