import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isFinanceDirector } from '@/lib/rbac'
import { loadInvoiceTracking, syncInvoiceStages } from '@/lib/invoiceStages'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { logAudit } from '@/lib/audit'
import { createPaymentKas } from '@/lib/receivableKas'
import { resolveClientForReceivable } from '@/lib/clientResolve'

export const dynamic = 'force-dynamic'

// Tracking Invoice: dilihat seluruh direksi + Finance; diisi Finance (Bima, Antoni) & Direktur Finance (Anung).
function canEditInvoiceTracking(user) {
  return !!user && (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role) || isFinanceDirector(user))
}
function canViewInvoiceTracking(user) {
  return !!user && (canEditInvoiceTracking(user) || user.role === 'DIRECTOR')
}

export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const data = await loadInvoiceTracking()
  // ?summary=1 → hanya ringkasan "belum ditagih" (kartu di halaman Piutang)
  if (new URL(req.url).searchParams.get('summary') === '1') return NextResponse.json({ summary: data.summary })
  return NextResponse.json({ ...data, canEdit: canEditInvoiceTracking(session.user) })
}

const BUCKET = 'quotations'
const MAX_FILE = 4 * 1024 * 1024
const FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }

function getSupabase() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key) : null
}
// 'YYYY-MM-DD' → Date (UTC 00:00); kosong → null; format salah → undefined
function parseDay(v) {
  if (!v) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v))
  if (!m || +m[1] < 2000 || +m[1] > 2100) return undefined
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z`)
  return isNaN(d) || d.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}` ? undefined : d
}
// angka / '12.500.000' → number; kosong → null; tidak valid → undefined
function parseMoney(v) {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : undefined
}
const bad = (error, status = 400) => NextResponse.json({ error }, { status })

// action:
//  - 'external' : catat invoice yang sudah ditagih DI LUAR aplikasi → dibuat sebagai PIUTANG.
//                 Belum lunas → piutang UNPAID (muncul di Tracking & laporan piutang).
//                 Sudah lunas → piutang PAID; Kas Masuk hanya dibuat bila recordKas = true
//                 (default: tidak, karena biasanya pembayarannya sudah tercatat di buku kas).
//  - 'skip'     : tandai saja "sudah ditagih di luar aplikasi" tanpa data (tidak membuat piutang / kas).
//  - 'unskip'   : batalkan tanda 'skip'.
// Body: JSON, atau multipart/form-data dengan `data` (JSON) + `file` (lampiran PDF/JPG/PNG, opsional; hanya 'external').
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body = {}, file = null
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const fd = await req.formData().catch(() => null)
    if (!fd) return bad('Data tidak valid')
    try { body = JSON.parse(fd.get('data') || '{}') } catch { return bad('Data tidak valid') }
    const f = fd.get('file')
    if (f && typeof f !== 'string' && f.size > 0) file = f
  } else {
    body = await req.json().catch(() => ({}))
  }
  if (!body.projectId) return bad('projectId wajib')
  const project = await prisma.project.findUnique({
    where: { id: body.projectId },
    select: { id: true, code: true, name: true, client: { select: { name: true } } },
  })
  if (!project) return bad('Project tidak ditemukan', 404)

  if (body.action === 'external') {
    const invoiceNumber = (body.invoiceNumber || '').toString().trim().slice(0, 100) || null
    const notes = (body.notes || '').toString().trim().slice(0, 1000) || null
    const amount = parseMoney(body.amount)
    const issueDate = parseDay(body.issueDate)
    const dueDate = parseDay(body.dueDate)
    const isPaid = !!body.isPaid
    if (amount === undefined || !amount) return bad('Nilai invoice wajib diisi (lebih dari 0)')
    if (!issueDate) return bad(issueDate === undefined ? 'Tanggal terbit tidak valid' : 'Tanggal terbit wajib diisi')
    if (dueDate === undefined) return bad('Tanggal jatuh tempo tidak valid')

    let paidAt = null, paidAmount = null, pphAmount = 0
    const recordKas = isPaid && !!body.recordKas
    if (isPaid) {
      paidAt = parseDay(body.paidAt)
      if (!paidAt) return bad(paidAt === undefined ? 'Tanggal dibayar tidak valid' : 'Tanggal dibayar wajib diisi')
      if (paidAt < issueDate) return bad('Tanggal dibayar tidak boleh sebelum tanggal terbit')
      paidAmount = parseMoney(body.paidAmount)
      pphAmount = parseMoney(body.pphAmount)
      if (paidAmount === undefined || pphAmount === undefined) return bad('Nominal pembayaran tidak valid')
      pphAmount = pphAmount || 0
      if (pphAmount >= amount) return bad('PPh tidak boleh sebesar / melebihi nilai invoice')
      // Kosong → nilai invoice dikurangi PPh yang dipotong klien
      if (paidAmount === null || paidAmount === 0) paidAmount = amount - pphAmount
      if (paidAmount + pphAmount > amount * 1.5) return bad('Nominal diterima + PPh jauh melebihi nilai invoice — periksa lagi')
    }
    if (invoiceNumber) {
      const dup = await prisma.receivable.findFirst({ where: { invoiceNumber, isDraft: false }, select: { id: true } })
      if (dup) return bad(`No. invoice ${invoiceNumber} sudah tercatat di piutang`, 409)
    }

    // Nama klien dari master Klien; project tanpa klien ikut dipasangi klien ini
    const rc = await resolveClientForReceivable({ clientId: body.clientId, projectId: project.id, user: session.user })
    if (rc.error) return bad(rc.error, rc.status)
    const clientName = rc.client.name

    // Lampiran diunggah dulu (sebelum menulis ke piutang)
    let fileData = {}
    if (file) {
      const ext = FILE_TYPES[file.type]
      if (!ext) return bad('Lampiran harus PDF, JPG, atau PNG')
      if (file.size > MAX_FILE) return bad('Lampiran maksimal 4 MB')
      const supabase = getSupabase()
      if (!supabase) return bad('Penyimpanan file belum dikonfigurasi', 500)
      const path = `invoice-archive/${project.id}/${Date.now()}.${ext}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: true })
      if (error) return bad(`Gagal upload lampiran: ${error.message}`, 500)
      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path)
      fileData = { fileUrl: pub.publicUrl, fileName: (file.name || `lampiran.${ext}`).slice(0, 200) }
    }

    let kas = {}
    try {
      if (recordKas) {
        kas = await createPaymentKas({ clientName, invoiceNumber, paidAmount, pphAmount, paidDate: paidAt, userId: session.user.id })
        if (!kas.kasTransactionOutId) delete kas.kasTransactionOutId
      }
      const receivable = await prisma.receivable.create({
        data: {
          projectId: project.id, clientName, invoiceNumber, amount, issueDate, dueDate,
          notes: notes ? `[Ditagih di luar aplikasi] ${notes}` : '[Ditagih di luar aplikasi]',
          isDraft: false,
          status: isPaid ? 'PAID' : 'UNPAID',
          paidAt, paidAmount, pphAmount,
          paidWithoutKas: isPaid && !recordKas,
          ...kas, ...fileData,
        },
      })
      // Data invoice menggantikan tanda "skip" lama (bila ada)
      await prisma.invoiceSkip.deleteMany({ where: { projectId: project.id } }).catch(() => {})
      const rp = n => `Rp ${Math.round(n).toLocaleString('id-ID')}`
      await logAudit({
        userId: session.user.id, action: 'RECEIVABLE_CREATE', entity: 'Receivable', entityId: receivable.id,
        summary: `${session.user.name} mencatat invoice luar aplikasi ${invoiceNumber || ''} untuk ${project.code || project.name} (${clientName}) sebesar ${rp(amount)}`
          + (isPaid ? ` — lunas ${rp(paidAmount)}${recordKas ? ', dicatat ke Kas Masuk' : ', kas dicatat terpisah'}` : ' — belum lunas'),
      })
      await syncInvoiceStages().catch(e => console.error('[invoice-stages] sync gagal', e))
      return NextResponse.json({ ok: true, receivable, linkedProject: rc.linkedProject }, { status: 201 })
    } catch (e) {
      console.error('POST /api/invoice-tracking external error:', e)
      // Bersihkan kas yang sudah terlanjur dibuat bila piutang gagal disimpan
      const ids = [kas.kasTransactionInId, kas.kasTransactionOutId].filter(Boolean)
      if (ids.length) await prisma.cashTransaction.deleteMany({ where: { id: { in: ids } } }).catch(() => {})
      return bad('Gagal menyimpan invoice', 500)
    }
  }

  if (body.action === 'skip') {
    const note = (body.note || '').toString().trim().slice(0, 500) || null
    await prisma.invoiceSkip.upsert({
      where: { projectId: project.id },
      create: { projectId: project.id, note, skippedById: session.user.id, skippedByName: session.user.name || null },
      update: { note, skippedById: session.user.id, skippedByName: session.user.name || null },
    })
  } else if (body.action === 'unskip') {
    await prisma.invoiceSkip.deleteMany({ where: { projectId: project.id } })
  } else {
    return bad('action tidak dikenal')
  }
  await syncInvoiceStages().catch(e => console.error('[invoice-stages] sync gagal', e))
  return NextResponse.json({ ok: true })
}
