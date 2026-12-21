import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { todayWIB } from '@/lib/briefing'

// Perkiraan kuota JaaS paket gratis: 25 MAU (perangkat yang ikut minimal 1 meeting dalam sebulan).
// JaaS mengenali perangkat dari penanda di penyimpanan browser. Kita meniru dengan penanda sendiri
// (localStorage 'wtm_meeting_device') yang dikirim saat masuk Morning Briefing atau Meeting lain.
// Angka resmi tetap di console JaaS, menu Activity.
export const JAAS_FREE_MAU = 25
const DEVICE_ID_RE = /^[A-Za-z0-9-]{8,64}$/

export const JAAS_TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "JaasDevice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "month" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "device" TEXT,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "JaasDevice_month_deviceId_key" ON "JaasDevice"("month", "deviceId")',
]

let tableReady = false
async function ensureJaasTable() {
  if (tableReady) return
  for (const sql of JAAS_TABLE_SQL) await prisma.$executeRawUnsafe(sql) // SQL konstan di atas
  tableReady = true
}

export function monthWIB() {
  return todayWIB().slice(0, 7)
}

// Dipanggil saat masuk ruang. Gagal di sini tidak membatalkan masuk ruang.
export async function recordJaasDevice(userId, deviceId, device) {
  if (!userId || typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) return
  try {
    await ensureJaasTable()
    const month = monthWIB()
    await prisma.$executeRaw`
      INSERT INTO "JaasDevice" ("id", "month", "deviceId", "userId", "device")
      VALUES (${crypto.randomUUID()}, ${month}, ${deviceId}, ${userId}, ${device || null})
      ON CONFLICT ("month", "deviceId") DO UPDATE SET "lastAt" = CURRENT_TIMESTAMP, "userId" = EXCLUDED."userId", "device" = EXCLUDED."device"`
  } catch (e) {
    console.error('jaas device', e)
  }
}

export async function getJaasUsage() {
  await ensureJaasTable()
  const month = monthWIB()
  const [cur] = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS devices, COUNT(DISTINCT "userId")::int AS people
    FROM "JaasDevice" WHERE "month" = ${month}`
  const [first] = await prisma.$queryRaw`SELECT MIN("firstAt") AS since FROM "JaasDevice"`
  return {
    month,
    devices: cur?.devices || 0,
    people: cur?.people || 0,
    limit: JAAS_FREE_MAU,
    since: first?.since || null,
  }
}
