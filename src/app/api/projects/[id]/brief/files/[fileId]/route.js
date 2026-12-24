import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { checkProjectRead, checkProjectEdit } from '@/lib/projectAccessServer'
import { getStorageClient } from '@/lib/vendorFileStorage'
import { BRIEF_FILE_BUCKET } from '@/lib/briefFiles'
import { ensureBriefFileTable, listBriefFiles, removeBriefStorage } from '@/lib/briefFilesServer'

const fail = (error, status) => NextResponse.json({ error }, { status })

async function findFile(params) {
  await ensureBriefFileTable()
  return prisma.projectBriefFile.findFirst({ where: { id: params.fileId, projectId: params.id } })
}

// Buka lampiran: cek hak akses, lalu alihkan ke signed URL berumur 60 detik.
// PDF dan gambar tampil di browser, jenis lain langsung terunduh dengan nama aslinya.
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return fail('Unauthorized', 401)
  const access = await checkProjectRead(session.user, params.id)
  if (!access.ok) return fail(access.error, access.status)

  const file = await findFile(params)
  const supabase = getStorageClient()
  if (!file || !supabase) return fail('Lampiran tidak ditemukan', 404)

  const inline = /\.(pdf|jpe?g|png|webp)$/i.test(file.name)
  const { data, error } = await supabase.storage.from(BRIEF_FILE_BUCKET)
    .createSignedUrl(file.path, 60, inline ? undefined : { download: file.name })
  if (error) return fail(`Gagal membuka file: ${error.message}`, 500)
  return NextResponse.redirect(data.signedUrl)
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return fail('Unauthorized', 401)
  const access = await checkProjectEdit(session.user, params.id)
  if (!access.ok) return fail(access.error, access.status)

  const file = await findFile(params)
  if (!file) return fail('Lampiran tidak ditemukan', 404)

  await prisma.projectBriefFile.delete({ where: { id: file.id } })
  await removeBriefStorage([file.path])
  return NextResponse.json(await listBriefFiles(params.id))
}
