import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isFinanceDirector } from '@/lib/rbac'
import { loadInvoiceTracking, syncInvoiceStages } from '@/lib/invoiceStages'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

// Tracking Invoice: dilihat seluruh direksi + Finance; diisi Finance (Bima, Antoni) & Direktur Finance (Anung).
function canEditInvoiceTracking(user) {
  return !!user && (['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role) || isFinanceDirector(user))
}
function canViewInvoiceTracking(user) {
  return !!user && (canEditInvoiceTracking(user) || user.role === 'DIRECTOR')
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const data = await loadInvoiceTracking()
  return NextResponse.json({ ...data, canEdit: canEditInvoiceTracking(session.user) })
}

const BUCKET = 'quotations'
const MAX_FILE = 4 * 1024 * 1024
const FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }

function getSupabase() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key) : null
}
function storagePath(url) {
  return url && url.includes(`/${BUCKET}/`) ? decodeURIComponent(url.split(`/${BUCKET}/`)[1]) : null
}
function parseDay(v) {
  if (!v) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v))
  if (!m) return undefined
  const y = +m[1]
  if (y < 2000 || y > 2100) return undefined
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z`)
  return isNaN(d) ? undefined : d
}
function parseMoney(v) {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

// Tandai project "sudah ditagih di luar aplikasi" (action: 'skip') atau batalkan tanda itu ('unskip').
// Data invoice (nominal, tanggal, lunas, lampiran) disimpan sebagai ARSIP — tidak membuat piutang / kas,
// hanya mengeluarkan project dari daftar & menutup to-do tahap 1.
// Body: JSON, atau multipart/form-data dengan `data` (JSON) + `file` (lampiran PDF/JPG/PNG, opsional).
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditInvoiceTracking(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body = {}, file = null
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const fd = await req.formData()
    try { body = JSON.parse(fd.get('data') || '{}') } catch { return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 }) }
    const f = fd.get('file')
    if (f && typeof f !== 'string' && f.size > 0) file = f
  } else {
    body = await req.json().catch(() => ({}))
  }
  if (!body.projectId) return NextResponse.json({ error: 'projectId wajib' }, { status: 400 })
  const project = await prisma.project.findUnique({ where: { id: body.projectId }, select: { id: true } })
  if (!project) return NextResponse.json({ error: 'Project tidak ditemukan' }, { status: 404 })

  if (body.action === 'skip') {
    const note = (body.note || '').toString().trim().slice(0, 500) || null
    const invoiceNumber = (body.invoiceNumber || '').toString().trim().slice(0, 100) || null
    const amount = parseMoney(body.amount)
    const paidAmount = parseMoney(body.paidAmount)
    const issueDate = parseDay(body.issueDate)
    const paidAt = parseDay(body.paidAt)
    if (amount === undefined || paidAmount === undefined) return NextResponse.json({ error: 'Nominal tidak valid' }, { status: 400 })
    if (issueDate === undefined || paidAt === undefined) return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 })
    const isPaid = !!body.isPaid

    const existing = await prisma.invoiceSkip.findUnique({ where: { projectId: project.id } })
    let fileData = {}
    if (file) {
      const ext = FILE_TYPES[file.type]
      if (!ext) return NextResponse.json({ error: 'Lampiran harus PDF, JPG, atau PNG' }, { status: 400 })
      if (file.size > MAX_FILE) return NextResponse.json({ error: 'Lampiran maksimal 4 MB' }, { status: 400 })
      const supabase = getSupabase()
      if (!supabase) return NextResponse.json({ error: 'Penyimpanan file belum dikonfigurasi' }, { status: 500 })
      const path = `invoice-archive/${project.id}/${Date.now()}.${ext}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: true })
      if (error) return NextResponse.json({ error: `Gagal upload lampiran: ${error.message}` }, { status: 500 })
      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path)
      fileData = { fileUrl: pub.publicUrl, fileName: (file.name || `lampiran.${ext}`).slice(0, 200) }
    } else if (body.removeFile) {
      fileData = { fileUrl: null, fileName: null }
    }
    // Lampiran lama dihapus bila diganti / dibuang
    if (existing?.fileUrl && 'fileUrl' in fileData) {
      const old = storagePath(existing.fileUrl), sb = getSupabase()
      if (old && sb) await sb.storage.from(BUCKET).remove([old]).catch(() => {})
    }

    const data = {
      note, invoiceNumber, amount, issueDate, isPaid,
      paidAt: isPaid ? paidAt : null,
      paidAmount: isPaid ? (paidAmount ?? amount) : null,
      updatedAt: new Date(),
      ...fileData,
    }
    await prisma.invoiceSkip.upsert({
      where: { projectId: project.id },
      create: { projectId: project.id, skippedById: session.user.id, skippedByName: session.user.name || null, ...data },
      update: data,
    })
  } else if (body.action === 'unskip') {
    const existing = await prisma.invoiceSkip.findUnique({ where: { projectId: project.id } })
    if (existing?.fileUrl) {
      const old = storagePath(existing.fileUrl), sb = getSupabase()
      if (old && sb) await sb.storage.from(BUCKET).remove([old]).catch(() => {})
    }
    await prisma.invoiceSkip.deleteMany({ where: { projectId: project.id } })
  } else {
    return NextResponse.json({ error: 'action tidak dikenal' }, { status: 400 })
  }
  await syncInvoiceStages().catch(e => console.error('[invoice-stages] sync gagal', e))
  return NextResponse.json({ ok: true })
}
