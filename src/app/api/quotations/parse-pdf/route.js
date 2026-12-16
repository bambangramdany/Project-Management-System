// POST /api/quotations/parse-pdf — baca quotation PDF (hasil ekspor Excel) → pratinjau. TIDAK menulis ke DB.
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { extractPdfTextItems } from '@/lib/pdfTextItems'
import { parseQuotationPages } from '@/lib/quotationPdfParser'
import { canRecordQuotationFromFile, downloadProjectPdf } from '@/lib/quotationFromFile'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canRecordQuotationFromFile(session.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const fd = await req.formData()
  const file = fd.get('file')
  let buf
  if (file && typeof file !== 'string') {
    if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: 'File terlalu besar (maks 4 MB)' }, { status: 400 })
    buf = Buffer.from(await file.arrayBuffer())
  } else if (fd.get('projectId')) {
    // Baca PDF yang sudah diunggah PM ke project
    const project = await prisma.project.findUnique({
      where: { id: String(fd.get('projectId')) },
      select: { quotationFileUrl: true, quotationFileName: true },
    })
    buf = project ? await downloadProjectPdf(project) : null
    if (!buf) return NextResponse.json({ error: 'File quotation project tidak bisa diambil (bukan PDF yang diunggah ke aplikasi).' }, { status: 422 })
  } else {
    return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 400 })
  }
  if (buf.subarray(0, 5).toString() !== '%PDF-') return NextResponse.json({ error: 'File bukan PDF' }, { status: 400 })

  try {
    const pages = await extractPdfTextItems(buf)
    if (!pages.some(p => p.length)) {
      return NextResponse.json({ error: 'PDF tidak berisi teks (kemungkinan hasil scan/foto). Isi item secara manual.' }, { status: 422 })
    }
    const result = parseQuotationPages(pages)
    if (result.error) return NextResponse.json({ error: result.error }, { status: 422 })
    return NextResponse.json(result)
  } catch (e) {
    console.error('[parse-pdf]', e)
    return NextResponse.json({ error: 'PDF tidak bisa dibaca. Isi item secara manual.' }, { status: 422 })
  }
}
