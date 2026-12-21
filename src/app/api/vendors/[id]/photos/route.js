import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import {
  VENDOR_FILE_BUCKET as BUCKET,
  VENDOR_FILE_MAX_BYTES,
  VENDOR_FILE_MAX_COUNT,
  VENDOR_FILE_TYPES,
  vendorFilePath,
} from '@/lib/vendorFiles'
import { getStorageClient } from '@/lib/vendorFileStorage'

// Lampiran vendor (gambar & PDF).
// File dikirim langsung dari browser ke Supabase Storage lewat signed upload URL,
// supaya tidak kena batas body request Vercel (4.5 MB). Alurnya:
//   1. POST { action: 'sign', name, type, size }          -> { signedUrl, path }
//   2. browser PUT file ke signedUrl
//   3. POST { action: 'confirm', path, name, type, size } -> vendor (photos bertambah)

// Bucket dibuat otomatis kalau belum ada (public, batas ukuran & tipe file).
async function ensureBucket(supabase) {
  const opts = { public: true, fileSizeLimit: VENDOR_FILE_MAX_BYTES, allowedMimeTypes: VENDOR_FILE_TYPES }
  const { data, error } = await supabase.storage.getBucket(BUCKET)
  if (error || !data) {
    const { error: createErr } = await supabase.storage.createBucket(BUCKET, opts)
    if (createErr && !/exist/i.test(createErr.message)) return createErr.message
    return null
  }
  const limit = Number(data.file_size_limit) || 0
  if (!data.public || (limit && limit < VENDOR_FILE_MAX_BYTES)) {
    const { error: updErr } = await supabase.storage.updateBucket(BUCKET, opts)
    if (updErr) return updErr.message
  }
  return null
}

function safeName(name) {
  return String(name || 'file').replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(-120)
}

const include = { enteredBy: { select: { id: true, name: true } } }

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const vendor = await prisma.vendor.findUnique({ where: { id: params.id } })
  if (!vendor) return NextResponse.json({ error: 'Vendor tidak ditemukan' }, { status: 404 })

  const supabase = getStorageClient()
  if (!supabase) {
    return NextResponse.json({ error: 'Penyimpanan file belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diset di server).' }, { status: 500 })
  }

  const body = await req.json().catch(() => ({}))
  const { action, name, type, size } = body
  const photos = Array.isArray(vendor.photos) ? vendor.photos : []
  const label = name || 'File'

  if (!VENDOR_FILE_TYPES.includes(type)) {
    return NextResponse.json({ error: `${label}: hanya gambar (JPG, PNG, WEBP) atau PDF.` }, { status: 400 })
  }
  if (!(Number(size) > 0) || Number(size) > VENDOR_FILE_MAX_BYTES) {
    return NextResponse.json({ error: `${label}: maksimal ${VENDOR_FILE_MAX_BYTES / 1024 / 1024} MB per file.` }, { status: 400 })
  }
  if (photos.length >= VENDOR_FILE_MAX_COUNT) {
    return NextResponse.json({ error: `Maksimal ${VENDOR_FILE_MAX_COUNT} lampiran per vendor.` }, { status: 400 })
  }

  if (action === 'sign') {
    const bucketErr = await ensureBucket(supabase)
    if (bucketErr) return NextResponse.json({ error: `Gagal menyiapkan penyimpanan: ${bucketErr}` }, { status: 500 })

    const path = `${params.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName(name)}`
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path)
    if (error) return NextResponse.json({ error: `Gagal menyiapkan upload: ${error.message}` }, { status: 500 })
    return NextResponse.json({ signedUrl: data.signedUrl, path: data.path || path })
  }

  if (action === 'confirm') {
    const path = String(body.path || '')
    if (!path.startsWith(`${params.id}/`) || path.includes('..')) {
      return NextResponse.json({ error: 'Path file tidak valid' }, { status: 400 })
    }
    if (photos.some(p => p.path === path)) {
      return NextResponse.json(await prisma.vendor.findUnique({ where: { id: params.id }, include }))
    }
    const fileName = path.slice(params.id.length + 1)
    const { data: listed } = await supabase.storage.from(BUCKET).list(params.id, { search: fileName, limit: 5 })
    if (!listed?.some(o => o.name === fileName)) {
      return NextResponse.json({ error: `${label}: upload belum masuk ke penyimpanan.` }, { status: 400 })
    }

    const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path)
    photos.push({
      url: pub.publicUrl,
      path,
      name: String(name || fileName).slice(0, 200),
      type,
      size: Number(size),
      uploadedAt: new Date().toISOString(),
      uploadedByName: session.user.name || null,
    })
    const updated = await prisma.vendor.update({ where: { id: params.id }, data: { photos }, include })
    return NextResponse.json(updated)
  }

  return NextResponse.json({ error: 'Aksi tidak dikenal' }, { status: 400 })
}

// Hapus lampiran berdasarkan url (dikirim di body); file di storage ikut dihapus.
export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const vendor = await prisma.vendor.findUnique({ where: { id: params.id } })
  if (!vendor) return NextResponse.json({ error: 'Vendor tidak ditemukan' }, { status: 404 })

  const { url } = await req.json().catch(() => ({}))
  const list = Array.isArray(vendor.photos) ? vendor.photos : []
  const target = list.find(p => p.url === url)
  if (!target) return NextResponse.json({ error: 'Lampiran tidak ditemukan' }, { status: 404 })

  const updated = await prisma.vendor.update({
    where: { id: params.id },
    data: { photos: list.filter(p => p.url !== url) },
    include,
  })

  const path = vendorFilePath(target)
  const supabase = getStorageClient()
  if (supabase && path && path.startsWith(`${params.id}/`)) {
    await supabase.storage.from(BUCKET).remove([path]).catch(e => console.error('[vendor-file] gagal hapus', e))
  }

  return NextResponse.json(updated)
}
