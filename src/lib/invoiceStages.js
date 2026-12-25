/**
 * Tahapan invoicing otomatis (to-do Finance Staff / Bima) + notifikasi H+1 project selesai.
 *
 * Satu to-do per tahap, muncul bergantian. Tahap berikutnya muncul otomatis saat tanggal tahap
 * sebelumnya diisi di Tracking Invoice (halaman Invoice); to-do tahap sebelumnya otomatis selesai.
 *   1. Siapkan report & invoice    — per project, H+1 setelah project selesai
 *                                    (selesai: piutang/invoice project dicatat setelah project selesai)
 *   2. Terbitkan invoice           — per piutang (selesai: Tgl terbit diisi)
 *   3. Kirim invoice ke klien      — selesai: Tgl dikirim diisi
 *   4. Konfirmasi diterima klien   — selesai: Tgl diterima klien diisi
 *   5. Follow-up pembayaran        — deadline = asumsi tgl bayar; selesai: piutang Lunas
 *
 * To-do yang ditandai selesai manual tidak dibuat ulang. Penanda di deskripsi diawali
 * "[inv-queue:" agar dikenali sebagai tugas invoice (lib/taskCategories → isInvoiceTask).
 *
 * Notifikasi H+1 (hanya dari cron, sekali per project): PIC project, Direktur divisi project
 * (Event → David, PH → Guna, dst.) dan Direktur Finance (Anung) — satu pesan per orang.
 */
import { getHrdFigures, billableValue } from '@/lib/hrdFigures'
import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { ADDCOST_GO_LIVE, QUOTATION_BILLING_SELECT, withBillingState } from '@/lib/quotationBilling'
import { isWorkDay } from '@/lib/holidays'
import { projectLabel } from '@/lib/projectLabel'
import { addedUsers } from '@/lib/teamDigest'
import { PERSONAL_MESSAGES, resolvePersonal, waAllowed } from '@/lib/waPersonalDefs'

// Project yang dianggap jalan/menang (bukan pitching, batal, gagal)
export const WON_STATUSES = ['PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING', 'DONE']
// Project yang selesai dalam rentang ini dibuatkan tahap 1 (agar tidak membanjiri saat pertama aktif)
export const WINDOW_DAYS = 30
// Notifikasi H+1 untuk project yang selesai dalam rentang ini, atau sejak hari kerja sebelumnya bila
// liburnya lebih panjang (tidak dikirim di akhir pekan dan hari libur, jadi terkejar di hari kerja
// berikutnya). Project lama yang baru masuk tahap 1 tidak dinotifikasi.
export const NOTIFY_DAYS = 3
// Piutang tanpa project dalam rentang di atas ikut dilacak bila dicatat sejak fitur ini aktif
export const GO_LIVE = '2026-12-16'

export const STAGES = {
  1: 'Siapkan report & invoice',
  2: 'Terbitkan invoice',
  3: 'Kirim invoice ke klien',
  4: 'Konfirmasi invoice diterima klien',
  5: 'Follow-up pembayaran',
}
const STAGE_MARK = '[inv-queue:stage'
export const markerProject = projectId => `[inv-queue:stage1:p:${projectId}]`
export const markerReceivable = (n, id) => `[inv-queue:stage${n}:r:${id}]`

export const ymdWIB = d => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : null)
export const todayWIB = () => ymdWIB(new Date())
export function addDays(ymd, n) { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const asDate = ymd => (ymd ? new Date(ymd + 'T00:00:00Z') : null)
const fmtLong = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const DIV_LABEL = { EVENT: 'Event', PH: 'PH', CREATIVE: 'Creative', FINANCE_HRGA: 'Finance & HRGA', MARKETING: 'Marketing' }

/** Hari terakhir project (WIB): tanggal paling akhir dari tanggal project & jadwal multi-lokasi. */
export function projectEndYmd(p) {
  const days = [p.endDate, p.startDate, ...(p.projectDates || []).flatMap(d => [d.endDate, d.startDate])]
    .filter(Boolean).map(ymdWIB)
  return days.length ? days.sort().at(-1) : null
}

/** Tahap piutang saat ini: 2..5, atau 6 bila sudah lunas. */
export function receivableStage(r) {
  if (r.status === 'PAID') return 6
  if (!r.issueDate) return 2
  if (!r.sentAt) return 3
  if (!r.receivedAt) return 4
  return 5
}

/** Tahap 1 selesai bila piutang/invoice project dicatat pada/sesudah hari terakhir project. */
export function projectInvoiced(projectId, endYmd, receivables) {
  return receivables.some(r => r.projectId === projectId &&
    ((ymdWIB(r.createdAt) >= endYmd) || (r.issueDate && ymdWIB(r.issueDate) >= endYmd)))
}

function stageDue(n, { end, today, r }) {
  if (n === 1) return addDays(end, 3)
  if (n === 2) return addDays(today, 1)
  if (n === 3) return addDays(ymdWIB(r.issueDate), 1)
  if (n === 4) return addDays(ymdWIB(r.sentAt), 3)
  return ymdWIB(r.expectedPaymentDate) || ymdWIB(r.dueDate) || null
}

/**
 * Hitung semua perubahan (tanpa menulis ke database) — dipakai sinkronisasi & uji.
 * Hasil: { create: [...task], complete: [taskId], tag: [{id, description}], notifyProjects: [...] }
 */
export function planInvoiceStages({ today, staff, projects, receivables, tasks, skipped = new Set(), startStage1 = true }) {
  const windowStart = addDays(today, -WINDOW_DAYS)
  let notifyStart = addDays(today, -NOTIFY_DAYS)
  while (!isWorkDay(notifyStart) && notifyStart > windowStart) notifyStart = addDays(notifyStart, -1)
  const plan = { create: [], complete: new Set(), tag: [], notifyProjects: [] }
  const byMarker = new Map()
  for (const t of tasks) {
    const m = (t.description || '').match(/\[inv-queue:stage\d:[pr]:[^\]]+\]/)
    if (!m) continue
    const k = `${t.userId}|${m[0]}`
    if (!byMarker.has(k)) byMarker.set(k, [])
    byMarker.get(k).push(t)
  }
  const legacyOpen = (userId, projectId) => tasks.filter(t => t.userId === userId && t.projectId === projectId &&
    t.status !== 'DONE' && !(t.description || '').includes(STAGE_MARK))

  // Tahap 1: per project yang selesai (H+1)
  const scoped = []
  for (const p of projects) {
    const end = projectEndYmd(p)
    if (!end || end >= today || end < windowStart) continue
    scoped.push(p.id)
    const marker = markerProject(p.id)
    const invoiced = skipped.has(p.id) || projectInvoiced(p.id, end, receivables)
    let newlyTracked = false
    for (const s of staff) {
      const mine = byMarker.get(`${s.id}|${marker}`) || []
      const legacy = legacyOpen(s.id, p.id)
      if (invoiced) {
        mine.filter(t => t.status !== 'DONE').forEach(t => plan.complete.add(t.id))
        legacy.forEach(t => plan.complete.add(t.id)) // antrean invoice lama untuk project ini ikut selesai
        continue
      }
      // Tahap 1 baru hanya dibuat oleh cron pagi (bersamaan dengan notifikasi H+1), agar sinkronisasi
      // setelah piutang disimpan tidak membuat project "sudah terlacak" tanpa notifikasi.
      if (mine.length || !startStage1) continue
      newlyTracked = true
      if (legacy.length) {
        // To-do antrean invoice lama (otomatis dari quotation) dijadikan to-do tahap 1 — tidak dobel
        plan.tag.push({ id: legacy[0].id, description: `${legacy[0].description || ''} ${marker}`.trim() })
      } else {
        plan.create.push({
          userId: s.id, projectId: p.id, projectName: p.name, clientName: p.client?.name || null,
          title: `${STAGES[1]} — ${p.name}`,
          description: `Tahap 1/5 invoicing · Project selesai ${fmtLong(end)}. Siapkan report & invoice, lalu catat di Invoice → Tracking Invoice. ${marker}`,
          dueDate: stageDue(1, { end }),
        })
      }
    }
    if (newlyTracked && end >= notifyStart) plan.notifyProjects.push({ ...p, end })
  }

  // Tahap 2–5: per piutang
  const inScope = new Set(scoped)
  const refId = t => ((t.description || '').match(/\[inv-queue:stage[2-5]:r:([^\]]+)\]/) || [])[1]
  const referenced = new Set(tasks.map(refId).filter(Boolean))
  // Piutang yang sudah dihapus: to-do tahapnya yang masih terbuka ikut ditutup
  const known = new Set(receivables.map(r => r.id))
  tasks.filter(t => t.status !== 'DONE' && refId(t) && !known.has(refId(t))).forEach(t => plan.complete.add(t.id))
  for (const r of receivables) {
    if (r.isDraft) continue
    const tracked = (r.projectId && inScope.has(r.projectId)) || ymdWIB(r.createdAt) >= GO_LIVE || referenced.has(r.id)
    if (!tracked) continue
    const stage = receivableStage(r)
    const name = r.financeProjectName || r.project?.name || r.clientName
    const label = `${name}${r.invoiceNumber ? ` (${r.invoiceNumber})` : ''}`
    for (const s of staff) {
      for (let n = 2; n <= 5; n++) {
        const mine = byMarker.get(`${s.id}|${markerReceivable(n, r.id)}`) || []
        if (n < stage) mine.filter(t => t.status !== 'DONE').forEach(t => plan.complete.add(t.id))
        if (n === stage && !mine.length) {
          plan.create.push({
            userId: s.id, projectId: r.projectId || null, projectName: r.project?.name || r.financeProjectName || null,
            clientName: r.clientName || null,
            title: `${STAGES[n]} — ${label}`,
            description: `Tahap ${n}/5 invoicing · Klien: ${r.clientName}. Setelah selesai, isi tanggalnya di Invoice → Tracking Invoice. ${markerReceivable(n, r.id)}`,
            dueDate: stageDue(n, { today, r }),
          })
        }
      }
    }
  }
  plan.complete = [...plan.complete]
  return plan
}

function loadEndedProjects(today, days) {
  const windowStart = asDate(addDays(today, -days - 1))
  return prisma.project.findMany({
      where: {
        status: { in: WON_STATUSES },
        OR: [
          { endDate: { gte: windowStart } },
          { endDate: null, startDate: { gte: windowStart } },
          { projectDates: { some: { OR: [{ startDate: { gte: windowStart } }, { endDate: { gte: windowStart } }] } } },
        ],
      },
      select: {
        id: true, name: true, division: true, picId: true, startDate: true, endDate: true,
        client: { select: { id: true, name: true } }, pic: { select: { name: true } },
        projectDates: { select: { startDate: true, endDate: true } },
      },
    })
}

/** Project yang ditandai "sudah ditagih di luar aplikasi". Tabel belum ada (sebelum migrasi) → kosong. */
async function loadSkips(projectIds) {
  if (!projectIds.length) return new Set()
  try {
    const rows = await prisma.invoiceSkip.findMany({ where: { projectId: { in: projectIds } }, select: { projectId: true } })
    return new Set(rows.map(r => r.projectId))
  } catch (e) {
    console.error('[invoice-stages] InvoiceSkip belum tersedia', e.message)
    return new Set()
  }
}

async function loadState(today) {
  const [staff, projects] = await Promise.all([
    prisma.user.findMany({ where: { role: 'FINANCE_STAFF', employeeStatus: 'ACTIVE' }, select: { id: true, name: true } }),
    loadEndedProjects(today, WINDOW_DAYS),
  ])
  const projectIds = projects.map(p => p.id)
  const tasks = staff.length
    ? await prisma.personalTask.findMany({
        where: { userId: { in: staff.map(s => s.id) }, description: { contains: '[inv-queue:' } },
        select: { id: true, userId: true, projectId: true, description: true, status: true },
      })
    : []
  const referencedIds = [...new Set(tasks.filter(t => t.status !== 'DONE')
    .map(t => ((t.description || '').match(/\[inv-queue:stage[2-5]:r:([^\]]+)\]/) || [])[1]).filter(Boolean))]
  const [receivables] = await Promise.all([
    prisma.receivable.findMany({
      where: { isDraft: false, OR: [{ projectId: { in: projectIds } }, { createdAt: { gte: asDate(GO_LIVE) } }, { id: { in: referencedIds } }] },
      select: {
        id: true, projectId: true, clientName: true, financeProjectName: true, invoiceNumber: true, isDraft: true,
        status: true, createdAt: true, issueDate: true, sentAt: true, receivedAt: true, expectedPaymentDate: true, dueDate: true,
        project: { select: { name: true } },
      },
    }),
  ])
  const skipped = await loadSkips(projectIds)
  return { staff, projects, receivables, tasks, skipped }
}

async function notifyProjectsDone(projects, staff, cfg) {
  if (!projects.length) return 0
  const divisions = [...new Set(projects.map(p => p.division))]
  const directors = await prisma.user.findMany({
    where: { role: 'DIRECTOR', employeeStatus: 'ACTIVE', divisi: { in: [...divisions, 'FINANCE_HRGA'] } },
    select: { id: true, divisi: true },
  })
  const perUser = new Map()
  const add = (userId, p) => { if (!userId) return; if (!perUser.has(userId)) perUser.set(userId, []); if (!perUser.get(userId).includes(p)) perUser.get(userId).push(p) }
  for (const p of projects) {
    add(p.picId, p)
    directors.filter(d => d.divisi === p.division || d.divisi === 'FINANCE_HRGA').forEach(d => add(d.id, p))
  }
  const finance = staff.map(s => s.name).join(', ') || 'Finance'
  // Penerima tambahan dari halaman Notifikasi WA mendapat semua project
  for (const u of await addedUsers(cfg.groups.all.add)) perUser.set(u.id, projects)
  for (const [userId, list] of perUser) {
    await notifyUser({ userId, whatsapp: waAllowed(cfg, 'all', userId), ...formatProjectsDoneMessage(list, finance, cfg.text) })
  }
  return perUser.size
}

/** Pesan H+1 project selesai (satu pesan per penerima, bisa berisi beberapa project). */
export function formatProjectsDoneMessage(projects, financeNames, { opening, closing }) {
  const lines = projects.map((p, i) => [
    `${i + 1}. *${projectLabel(p)}* (${DIV_LABEL[p.division] || p.division})`,
    `   Selesai: ${fmtLong(p.end)}${p.pic?.name ? ` · PIC: ${p.pic.name}` : ''}`,
  ].join('\n'))
  const n = projects.length
  const title = n === 1 ? `Project selesai: ${projectLabel(projects[0])} — siapkan report & invoice` : `${n} project selesai — siapkan report & invoice`
  return {
    type: 'INVOICE_PROJECT_DONE',
    title,
    waTitle: '*PROJECT SELESAI — SIAPKAN REPORT & INVOICE*',
    message: [
      // Kalimat bawaan disesuaikan bila project-nya lebih dari satu
      n > 1 && opening === PERSONAL_MESSAGES.projectDone.fields.opening.default ? opening.replace('Project berikut', 'Project-project berikut') : opening,
      lines.join('\n\n'),
      closing.replaceAll('{finance}', () => financeNames),
    ].filter(Boolean).join('\n\n'),
    link: '/invoice',
  }
}

/**
 * Sinkronkan to-do tahapan invoicing. `notify`: kirim notifikasi H+1 (hanya dari cron), sesuai `config` dari halaman Notifikasi WA.
 * Dipanggil juga setelah piutang disimpan agar tahap berikutnya langsung muncul.
 */
export async function syncInvoiceStages({ notify = false, today = todayWIB(), config = resolvePersonal('projectDone') } = {}) {
  const state = await loadState(today)
  if (!state.staff.length) return { staff: 0 }
  const plan = planInvoiceStages({ today, ...state, startStage1: notify })
  const now = new Date()
  if (plan.complete.length) {
    await prisma.personalTask.updateMany({ where: { id: { in: plan.complete }, status: { not: 'DONE' } }, data: { status: 'DONE', completedAt: now } })
  }
  for (const t of plan.tag) await prisma.personalTask.update({ where: { id: t.id }, data: { description: t.description } })
  for (const t of plan.create) {
    await prisma.personalTask.create({ data: { ...t, dueDate: asDate(t.dueDate), status: 'TODO' } })
  }
  const notified = notify ? await notifyProjectsDone(plan.notifyProjects, state.staff, config) : 0
  return {
    created: plan.create.length, completed: plan.complete.length, converted: plan.tag.length,
    projectsDone: plan.notifyProjects.map(p => projectLabel(p)), notified,
  }
}

export const STAGE_LABEL = {
  1: 'Menunggu invoice', 2: 'Belum terbit', 3: 'Belum dikirim', 4: 'Menunggu konfirmasi diterima',
  5: 'Menunggu pembayaran', 6: 'Lunas',
}
export const TRACKING_DAYS = 90

/**
 * Data halaman Tracking Invoice: project selesai yang belum diinvoice (≤ 90 hari)
 * + piutang belum lunas + piutang lunas 30 hari terakhir.
 */
export async function loadInvoiceTracking(today = todayWIB()) {
  const [projects, receivables] = await Promise.all([
    loadEndedProjects(today, TRACKING_DAYS),
    prisma.receivable.findMany({
      where: { isDraft: false, OR: [{ status: 'UNPAID' }, { paidAt: { gte: asDate(addDays(today, -30)) } }] },
      select: {
        id: true, projectId: true, clientName: true, financeProjectName: true, invoiceNumber: true, amount: true,
        status: true, createdAt: true, issueDate: true, sentAt: true, receivedAt: true, expectedPaymentDate: true,
        dueDate: true, paidAt: true, invoiceId: true, fileUrl: true, fileName: true, paidWithoutKas: true,
        project: { select: { name: true, division: true, client: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
  ])
  const ids = projects.map(p => p.id)
  const projRecs = ids.length
    ? await prisma.receivable.findMany({ where: { isDraft: false, projectId: { in: ids } }, select: { projectId: true, createdAt: true, issueDate: true } })
    : []
  const skipRows = ids.length
    ? await prisma.invoiceSkip.findMany({ where: { projectId: { in: ids } } }).catch(() => [])
    : []
  const skipped = new Set(skipRows.map(r => r.projectId))
  const ended = projects
    .map(p => ({ ...p, end: projectEndYmd(p) }))
    .filter(p => p.end && p.end < today && p.end >= addDays(today, -TRACKING_DAYS) && !skipped.has(p.id))
  const endedIds = ended.map(p => p.id)
  // Quotation WON per project + status tagihnya (invoice sendiri / digabung / ditagih di luar aplikasi)
  const [quotsRaw, values] = endedIds.length ? await Promise.all([
    prisma.quotation.findMany({
      where: { projectId: { in: endedIds }, status: 'WON' },
      select: QUOTATION_BILLING_SELECT,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.project.findMany({ where: { id: { in: endedIds } }, select: { id: true, projectValue: true } }),
  ]) : [[], []]
  const quots = await withBillingState(quotsRaw)
  const valueOf = Object.fromEntries(values.map(v => [v.id, v.projectValue]))
  const hrd = await getHrdFigures()
  const unbilledOf = id => quots.filter(q => q.projectId === id && !q.billed)
  const pub = q => ({ id: q.id, quotationNumber: q.quotationNumber, clientName: q.clientName, eventName: q.eventName,
    isAddCost: q.isAddCost, total: q.total, claimed: q.claimed })
  const base = p => ({
    id: p.id, name: p.name, division: p.division, client: p.client?.name || null, clientId: p.client?.id || null,
    pic: p.pic?.name || null, end: p.end, daysSinceEnd: Math.round((asDate(today) - asDate(p.end)) / 86400000),
    projectValue: valueOf[p.id] ?? null,
    billValue: billableValue({ id: p.id, projectValue: valueOf[p.id] ?? null }, hrd),
  })
  const pending = []
  for (const p of ended) {
    const open = unbilledOf(p.id)
    if (!projectInvoiced(p.id, p.end, projRecs)) {
      // Project belum ada invoice sama sekali. Estimasi = total quotation WON yang belum dipakai invoice
      // (utama + Add Cost; draft invoice sudah tercatat sebagai piutang → tidak dihitung lagi);
      // tanpa quotation → nilai project.
      const qSum = open.filter(q => !q.claimed).reduce((s, q) => s + (q.total || 0), 0)
      const pv = valueOf[p.id]
      pending.push({ ...base(p), quotations: open.map(pub), estValue: open.length ? qSum : pv > 0 ? pv : null })
    } else {
      // Project sudah ada invoice, tapi masih ada Add Cost yang belum dibuatkan invoice / belum tercakup
      // invoice lain (dicatat sejak fitur ini aktif). Draft invoice sudah tampil di tabel piutang.
      const addCosts = open.filter(q => q.isAddCost && !q.claimed && ymdWIB(q.createdAt) >= ADDCOST_GO_LIVE)
      if (!addCosts.length) continue
      const sum = addCosts.reduce((s, q) => s + (q.total || 0), 0)
      pending.push({ ...base(p), addCostOnly: true, quotations: addCosts.map(pub), estValue: sum > 0 ? sum : null })
    }
  }
  pending.sort((a, b) => a.end.localeCompare(b.end))
  // Ringkasan "belum ditagih" — dipakai halaman Invoice & Piutang (satu sumber hitungan)
  const summary = {
    pendingCount: pending.length,
    pendingValue: pending.reduce((s, p) => s + (p.estValue || 0), 0),
    pendingNoValue: pending.filter(p => p.estValue == null).length,
    windowDays: TRACKING_DAYS,
  }
  const rows = receivables.map(r => {
    const stage = receivableStage(r)
    return { ...r, stage, stageLabel: STAGE_LABEL[stage] }
  }).sort((a, b) => a.stage - b.stage || (a.createdAt < b.createdAt ? 1 : -1))
  // Daftar "sudah ditagih di luar aplikasi": tampilkan SEMUA (bukan hanya project 90 hari terakhir)
  const allSkips = await prisma.invoiceSkip.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }).catch(() => skipRows)
  const known = new Set(projects.map(p => p.id))
  const extraIds = allSkips.map(r => r.projectId).filter(id => !known.has(id))
  const extraProjects = extraIds.length
    ? await prisma.project.findMany({
        where: { id: { in: extraIds } },
        select: { id: true, name: true, division: true, startDate: true, endDate: true,
          client: { select: { name: true } }, projectDates: { select: { startDate: true, endDate: true } } },
      })
    : []
  const byId = Object.fromEntries([...projects, ...extraProjects].map(p => [p.id, p]))
  const skippedList = allSkips.filter(r => byId[r.projectId]).map(r => {
    const p = byId[r.projectId]
    return { id: p.id, name: p.name, division: p.division, client: p.client?.name || null,
      end: projectEndYmd(p), note: r.note, by: r.skippedByName, at: r.createdAt }
  }).sort((a, b) => (a.end || '').localeCompare(b.end || ''))
  return { today, pending, skipped: skippedList, receivables: rows, summary }
}
