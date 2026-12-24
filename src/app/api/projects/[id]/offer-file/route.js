export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canSeeProjectFinance } from '@/lib/projectAccess'
import { checkProjectRead } from '@/lib/projectAccessServer'
import { getHrdLink } from '@/lib/hrdFigures'

/**
 * Link file penawaran yang disimpan di HRD. Secret hanya dipakai di server; URL-nya berlaku
 * 10 menit sehingga tidak disimpan.
 */
const HRD_OFFER_FILE_URL = 'https://ckfkxvcsfwmpkziydjos.supabase.co/functions/v1/pm-offer-file'
const NOT_IN_HRD = 'Project ini tidak termasuk data kiriman HRD'

const fail = (error, status) => NextResponse.json({ error }, { status })

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return fail('Unauthorized', 401)
  if (!canSeeProjectFinance(session.user)) return fail('Forbidden', 403)
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return fail(access.error, access.status)

  const secret = process.env.HRD_SYNC_SECRET || ''
  if (secret.length < 16) return fail('HRD_SYNC_SECRET belum diisi', 503)

  try {
    const project = await prisma.project.findUnique({ where: { id: params.id }, select: { id: true, quotationNumber: true } })
    if (!project) return fail('Project tidak ditemukan', 404)
    const link = await getHrdLink(project)
    if (!link) return fail(NOT_IN_HRD, 404)

    const res = await fetch(HRD_OFFER_FILE_URL, {
      method: 'POST',
      headers: { 'x-hrd-secret': secret, 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: link.id }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
    const text = await res.text()
    if (res.status === 404 && text.includes('file_not_found')) return fail('File penawaran belum diupload di HRD', 404)
    if (res.status === 404 && text.includes('project_not_found')) return fail(NOT_IN_HRD, 404)
    // Bukan 401 ke browser: yang salah secret server, bukan login pengguna
    if (res.status === 401) return fail('Secret integrasi HRD salah. Hubungi admin.', 502)
    const data = res.ok ? JSON.parse(text) : null
    if (!data?.url?.startsWith('https://')) {
      console.error('[offer-file] jawaban HRD', res.status)
      return fail('Gagal mengambil file penawaran dari HRD', 502)
    }
    return NextResponse.json({ url: data.url, fileName: data.fileName || null }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[offer-file]', e)
    return fail('Gagal menghubungi HRD. Coba lagi.', 502)
  }
}
