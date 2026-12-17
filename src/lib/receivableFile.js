/**
 * Lampiran piutang (PDF invoice / bukti transfer) di Supabase Storage bucket `quotations`,
 * folder `invoice-archive/{projectId|tanpa-project}/`.
 */
import { createClient } from '@supabase/supabase-js'

export const ATTACH_BUCKET = 'quotations'
export const ATTACH_MAX = 4 * 1024 * 1024
export const ATTACH_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }

function getSupabase() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key) : null
}

/** Unggah lampiran → { fileUrl, fileName } atau { error, status }. */
export async function uploadReceivableFile(file, folder) {
  const ext = ATTACH_TYPES[file.type]
  if (!ext) return { error: 'Lampiran harus PDF, JPG, atau PNG', status: 400 }
  if (file.size > ATTACH_MAX) return { error: 'Lampiran maksimal 4 MB', status: 400 }
  const supabase = getSupabase()
  if (!supabase) return { error: 'Penyimpanan file belum dikonfigurasi', status: 500 }
  const path = `invoice-archive/${folder || 'tanpa-project'}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(ATTACH_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: true })
  if (error) return { error: `Gagal upload lampiran: ${error.message}`, status: 500 }
  const { data: pub } = supabase.storage.from(ATTACH_BUCKET).getPublicUrl(path)
  return { fileUrl: pub.publicUrl, fileName: (file.name || `lampiran.${ext}`).slice(0, 200) }
}

/** Hapus file lampiran dari storage (hanya file di folder invoice-archive). Gagal → diabaikan. */
export async function removeReceivableFile(fileUrl) {
  if (!fileUrl) return
  const marker = `/object/public/${ATTACH_BUCKET}/`
  const i = fileUrl.indexOf(marker)
  if (i < 0) return
  const path = decodeURIComponent(fileUrl.slice(i + marker.length).split('?')[0])
  if (!path.startsWith('invoice-archive/')) return
  const supabase = getSupabase()
  if (!supabase) return
  await supabase.storage.from(ATTACH_BUCKET).remove([path]).catch(e => console.error('[receivable-file] gagal hapus', e))
}
