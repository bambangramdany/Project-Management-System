// POST /api/quotations/from-file
// Finance (Bima/Antoni/Anung/Owner) mencatat quotation yang dibuat PM di Excel → langsung WON, tanpa approval.
// Body: multipart/form-data — `data` (JSON) + `file` (PDF asli, opsional; disimpan sebagai dokumen quotation)
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { COMPANY_CODES } from '@/lib/pdfConstants'
import { canRecordQuotationFromFile, projectPdfPath } from '@/lib/quotationFromFile'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const num = (v, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(v)
  return Number.isFinite(n) ? n : d
}
const str = (v, max = 300) => {
  const s = (v ?? '').toString().trim()
  return s ? s.slice(0, max) : null
}

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canRecordQuotationFromFile(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const fd = await req.formData()
  let body
  try { body = JSON.parse(fd.get('data') || '{}') } catch { return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 }) }
  const file = fd.get('file')

  const company = COMPANY_CODES.includes(body.company) ? body.company : null
  if (!company) return NextResponse.json({ error: 'Pilih perusahaan penerbit' }, { status: 400 })
  const quotationNumber = str(body.quotationNumber, 100)
  if (!quotationNumber) return NextResponse.json({ error: 'No. quotation wajib diisi' }, { status: 400 })
  if (!body.projectId) return NextResponse.json({ error: 'Pilih project' }, { status: 400 })

  const project = await prisma.project.findUnique({
    where: { id: body.projectId },
    select: { id: true, name: true, division: true, projectValue: true, quotationNumber: true, quotationFileUrl: true, quotationFileName: true },
  })
  if (!project) return NextResponse.json({ error: 'Project tidak ditemukan' }, { status: 404 })

  // Susun section & item; subtotal = rate × qty × days (rate kosong = By Client)
  const sections = (Array.isArray(body.sections) ? body.sections : [])
    .map((sec, si) => ({
      letter: str(sec.letter, 5) || String.fromCharCode(65 + si),
      name: str(sec.name, 200) || 'ITEM',
      order: si,
      items: (Array.isArray(sec.items) ? sec.items : [])
        .filter(it => str(it.description, 500))
        .map((it, ii) => {
          const rate = it.rate === null || it.rate === '' || it.rate === undefined ? null : num(it.rate, null)
          const qty = num(it.qty, 1) || 1
          const days = num(it.days, 1) || 1
          return {
            no: ii + 1,
            description: str(it.description, 500),
            detailText: str(it.detailText, 5000),
            rate,
            unitType: str(it.unitType, 40) || 'Unit',
            qty,
            days,
            subtotal: rate == null ? 0 : rate * qty * days,
            includeAgencyFee: rate != null && !!it.includeAgencyFee,
            order: ii,
          }
        }),
    }))
    .filter(sec => sec.items.length > 0)
  if (sections.length === 0) return NextResponse.json({ error: 'Minimal satu item' }, { status: 400 })
  if (sections.some(s => s.items.some(i => i.rate != null && i.rate < 0))) {
    return NextResponse.json({ error: 'Rate tidak boleh negatif' }, { status: 400 })
  }

  const isAddCost = !!body.isAddCost
  const dupNumber = await prisma.quotation.findFirst({
    where: { quotationNumber: { equals: quotationNumber, mode: 'insensitive' }, status: { not: 'CANCELLED' } },
    select: { id: true },
  })
  if (dupNumber) return NextResponse.json({ error: `No. quotation ${quotationNumber} sudah tercatat di aplikasi`, quotationId: dupNumber.id }, { status: 409 })
  if (!isAddCost) {
    const main = await prisma.quotation.findFirst({
      where: { projectId: project.id, status: 'WON', isAddCost: false },
      select: { id: true, quotationNumber: true },
    })
    if (main) {
      return NextResponse.json({
        error: `Project ini sudah punya quotation WON ${main.quotationNumber}. Centang "Add Cost" bila ini quotation tambahan.`,
        quotationId: main.id,
      }, { status: 409 })
    }
  }

  const agencyFeePercent = Math.max(0, Math.min(100, num(body.agencyFeePercent, 0)))
  const includesPpn = !!body.includesPpn
  const ppnPercent = num(body.ppnPercent, 11) || 11

  const created = await prisma.quotation.create({
    data: {
      quotationNumber,
      numberMode: 'MANUAL',
      company,
      division: project.division || 'EVENT',
      status: 'WON',
      clientName: str(body.clientName, 200) || '-',
      eventName: str(body.eventName, 200) || project.name,
      venue: str(body.venue, 200),
      eventDate: str(body.eventDate, 100),
      location: str(body.location, 200),
      agencyFeePercent,
      includesPpn,
      ppnPercent,
      isAddCost,
      projectId: project.id,
      createdById: session.user.id,
      sections: {
        create: sections.map(sec => ({
          letter: sec.letter, name: sec.name, order: sec.order,
          items: { create: sec.items },
        })),
      },
    },
    select: { id: true, quotationNumber: true },
  })

  // Nilai project (hanya quotation utama & bila belum diisi) — budget forecast TIDAK disinkron otomatis
  // karena quotation dari file tidak punya HPP (harga jual ≠ biaya).
  if (!isAddCost) {
    let base = 0, agencyBase = 0
    for (const sec of sections) for (const it of sec.items) { base += it.subtotal; if (it.includeAgencyFee) agencyBase += it.subtotal }
    const fee = agencyBase * agencyFeePercent / 100
    const grand = base + fee + (includesPpn ? (base + fee) * ppnPercent / 100 : 0)
    const data = {}
    if (!project.projectValue && grand > 0) { data.projectValue = grand; data.includesPpn = includesPpn }
    if (!project.quotationNumber) data.quotationNumber = quotationNumber
    if (Object.keys(data).length) await prisma.project.update({ where: { id: project.id }, data }).catch(() => {})
  }

  // Simpan PDF asli dari PM
  let fileWarning = null
  if (file && typeof file !== 'string' && file.size > 0) {
    const url = process.env.SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    const buf = Buffer.from(await file.arrayBuffer())
    if (!url || !key) fileWarning = 'Penyimpanan file belum dikonfigurasi — PDF asli tidak tersimpan.'
    else if (buf.subarray(0, 5).toString() !== '%PDF-') fileWarning = 'File bukan PDF — tidak disimpan.'
    else if (buf.length > 4 * 1024 * 1024) fileWarning = 'PDF lebih dari 4 MB — tidak disimpan.'
    else {
      const supabase = createClient(url, key)
      const safeName = (file.name || 'quotation.pdf').replace(/[^a-zA-Z0-9.\-_]/g, '_')
      const path = `signed/${created.id}/${Date.now()}-${safeName}`
      const { error } = await supabase.storage.from('quotations').upload(path, buf, { contentType: 'application/pdf', upsert: true })
      if (error) fileWarning = `PDF asli gagal disimpan: ${error.message}`
      else {
        const { data: pub } = supabase.storage.from('quotations').getPublicUrl(path)
        await prisma.quotation.update({ where: { id: created.id }, data: { signedPdfUrl: pub.publicUrl, signedPdfName: file.name || safeName } })
      }
    }
  } else if (body.useProjectFile && projectPdfPath(project)) {
    // PDF yang dibaca adalah file quotation project → tautkan saja, tanpa unggah ulang
    await prisma.quotation.update({ where: { id: created.id }, data: { signedPdfUrl: project.quotationFileUrl, signedPdfName: project.quotationFileName || 'quotation.pdf' } })
  }

  return NextResponse.json({ id: created.id, quotationNumber: created.quotationNumber, fileWarning })
}
