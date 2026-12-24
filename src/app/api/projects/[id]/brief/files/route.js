import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { checkProjectRead, checkProjectEdit } from '@/lib/projectAccessServer'
import { getStorageClient } from '@/lib/vendorFileStorage'
import { BRIEF_FILE_BUCKET, BRIEF_FILE_MAX_COUNT, briefFileError } from '@/lib/briefFiles'
import { ensureBriefFileTable, ensureBriefBucket, listBriefFiles } from '@/lib/briefFilesServer'

const fail = (error, status) => NextResponse.json({ error }, { status })
const safeName = name => String(name || 'file').replace(/[^a-zA-Z0-9.\-_]/g, '_').replace(/\.{2,}/g, '.').slice(-120)

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return fail('Unauthorized', 401)
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return fail(access.error, access.status)
  return NextResponse.json(await listBriefFiles(params.id))
}

// File dikirim langsung dari browser ke Supabase Storage (tidak kena batas 4,5 MB Vercel):
//   1. POST { action: 'sign', name, size }           -> { signedUrl, path }
//   2. browser PUT file ke signedUrl
//   3. POST { action: 'confirm', path, name, size }  -> daftar lampiran
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return fail('Unauthorized', 401)
  const access = await checkProjectEdit(session.user, params.id)
  if (!access.ok) return fail(access.error, access.status)

  const supabase = getStorageClient()
  if (!supabase) return fail('Penyimpanan file belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diset di server).', 500)

  const body = await req.json().catch(() => ({}))
  const invalid = briefFileError(body.name, body.size)
  if (invalid) return fail(invalid, 400)

  await ensureBriefFileTable()

  if (body.action === 'sign') {
    if (await prisma.projectBriefFile.count({ where: { projectId: params.id } }) >= BRIEF_FILE_MAX_COUNT) {
      return fail(`Maksimal ${BRIEF_FILE_MAX_COUNT} lampiran per project.`, 400)
    }
    const bucketErr = await ensureBriefBucket(supabase)
    if (bucketErr) return fail(`Gagal menyiapkan penyimpanan: ${bucketErr}`, 500)

    const path = `${params.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName(body.name)}`
    const { data, error } = await supabase.storage.from(BRIEF_FILE_BUCKET).createSignedUploadUrl(path)
    if (error) return fail(`Gagal menyiapkan upload: ${error.message}`, 500)
    return NextResponse.json({ signedUrl: data.signedUrl, path: data.path || path })
  }

  if (body.action === 'confirm') {
    const path = String(body.path || '')
    if (!path.startsWith(`${params.id}/`) || path.includes('..')) return fail('Path file tidak valid', 400)
    const fileName = path.slice(params.id.length + 1)
    const { data: listed } = await supabase.storage.from(BRIEF_FILE_BUCKET).list(params.id, { search: fileName, limit: 5 })
    const stored = listed?.find(o => o.name === fileName)
    if (!stored) return fail(`${body.name}: upload belum masuk ke penyimpanan.`, 400)

    await prisma.projectBriefFile.upsert({
      where: { path },
      update: {},
      create: {
        projectId: params.id,
        path,
        name: String(body.name).slice(0, 200),
        size: Number(stored.metadata?.size ?? body.size),
        uploadedByName: session.user.name || null,
      },
    })
    return NextResponse.json(await listBriefFiles(params.id))
  }

  return fail('Aksi tidak dikenal', 400)
}
