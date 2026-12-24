import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { checkProjectRead } from '@/lib/projectAccessServer'
import {
  MOM_FILE_BUCKET as BUCKET, MOM_FILE_MAX_BYTES, MOM_FILE_MAX_COUNT, MOM_FILE_MIME, MOM_WRITE_ROLES, momFileExt,
} from '@/lib/momFields'
import { ensureMomColumns, MOM_INCLUDE } from '@/lib/momColumns'
import { removeMomFiles } from '@/lib/momFileStorage'
import { getStorageClient } from '@/lib/vendorFileStorage'

export const dynamic = 'force-dynamic'

// Lampiran MoM (doc/pdf). Bucket privat: file hanya bisa dibuka lewat GET di bawah,
// yang mengecek akses project lalu memberi signed URL berumur pendek.
// Upload langsung dari browser ke Storage (tidak kena batas body Vercel 4.5 MB):
//   POST { action: 'sign', name, size } -> { signedUrl, path, contentType }
//   PUT file ke signedUrl
//   POST { action: 'confirm', path, name, size } -> MoM terbaru

const fail = (error, status) => NextResponse.json({ error }, { status })

async function load(params, { write = false } = {}) {
  const session = await getServerSession(authOptions)
  if (!session) return { error: fail('Unauthorized', 401) }
  if (write && !MOM_WRITE_ROLES.includes(session.user.role)) return { error: fail('Forbidden', 403) }
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return { error: fail(access.error, access.status) }
  await ensureMomColumns()
  const note = await prisma.meetingNote.findFirst({ where: { id: params.noteId, projectId: params.id } })
  if (!note) return { error: fail('MoM tidak ditemukan', 404) }
  const supabase = getStorageClient()
  if (!supabase) return { error: fail('Penyimpanan file belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diset di server).', 500) }
  return { session, note, supabase, files: Array.isArray(note.files) ? note.files : [] }
}

async function ensureBucket(supabase) {
  const { data } = await supabase.storage.getBucket(BUCKET)
  if (data) return null
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: MOM_FILE_MAX_BYTES,
    allowedMimeTypes: Object.values(MOM_FILE_MIME),
  })
  return error && !/exist/i.test(error.message) ? error.message : null
}

const saveFiles = (id, files) => prisma.meetingNote.update({ where: { id }, data: { files }, include: MOM_INCLUDE })

export async function GET(req, { params }) {
  const { error, supabase, files } = await load(params)
  if (error) return error
  const path = new URL(req.url).searchParams.get('path')
  const file = files.find(f => f.path === path)
  if (!file) return fail('Lampiran tidak ditemukan', 404)
  const opts = momFileExt(file.name) === 'pdf' ? undefined : { download: file.name }
  const { data, error: signErr } = await supabase.storage.from(BUCKET).createSignedUrl(file.path, 300, opts)
  if (signErr) return fail(`Gagal membuka file: ${signErr.message}`, 500)
  return NextResponse.redirect(data.signedUrl)
}

export async function POST(req, { params }) {
  const { error, session, note, supabase, files } = await load(params, { write: true })
  if (error) return error

  const body = await req.json().catch(() => ({}))
  const { action, name, size } = body
  const label = name || 'File'
  const contentType = MOM_FILE_MIME[momFileExt(name)]
  if (!contentType) return fail(`${label}: hanya file PDF, DOC, atau DOCX.`, 400)
  if (!(Number(size) > 0) || Number(size) > MOM_FILE_MAX_BYTES) {
    return fail(`${label}: maksimal ${MOM_FILE_MAX_BYTES / 1024 / 1024} MB per file.`, 400)
  }
  if (files.length >= MOM_FILE_MAX_COUNT) return fail(`Maksimal ${MOM_FILE_MAX_COUNT} lampiran per MoM.`, 400)

  const folder = `${params.id}/${note.id}`
  if (action === 'sign') {
    const bucketErr = await ensureBucket(supabase)
    if (bucketErr) return fail(`Gagal menyiapkan penyimpanan: ${bucketErr}`, 500)
    const safe = String(name).replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(-120)
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`
    const { data, error: signErr } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path)
    if (signErr) return fail(`Gagal menyiapkan upload: ${signErr.message}`, 500)
    return NextResponse.json({ signedUrl: data.signedUrl, path, contentType })
  }

  if (action === 'confirm') {
    const path = String(body.path || '')
    if (!path.startsWith(`${folder}/`) || path.includes('..')) return fail('Path file tidak valid', 400)
    if (files.some(f => f.path === path)) return NextResponse.json(await saveFiles(note.id, files))
    const fileName = path.slice(folder.length + 1)
    const { data: listed } = await supabase.storage.from(BUCKET).list(folder, { search: fileName, limit: 5 })
    if (!listed?.some(o => o.name === fileName)) return fail(`${label}: upload belum masuk ke penyimpanan.`, 400)
    return NextResponse.json(await saveFiles(note.id, [...files, {
      path,
      name: String(name).slice(0, 200),
      size: Number(size),
      uploadedAt: new Date().toISOString(),
      uploadedByName: session.user.name || null,
    }]))
  }

  return fail('Aksi tidak dikenal', 400)
}

export async function DELETE(req, { params }) {
  const { error, note, supabase, files } = await load(params, { write: true })
  if (error) return error
  const { path } = await req.json().catch(() => ({}))
  const target = files.find(f => f.path === path)
  if (!target) return fail('Lampiran tidak ditemukan', 404)
  const updated = await saveFiles(note.id, files.filter(f => f.path !== path))
  await removeMomFiles([target])
  return NextResponse.json(updated)
}
