import { createClient } from '@supabase/supabase-js'
import { VENDOR_FILE_BUCKET, vendorFilePath } from '@/lib/vendorFiles'

export function getStorageClient() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key)
}

// Hapus semua file milik satu vendor (dipakai saat vendor dihapus).
export async function removeVendorFiles(vendor) {
  const supabase = getStorageClient()
  const files = Array.isArray(vendor?.photos) ? vendor.photos : []
  const paths = files.map(vendorFilePath).filter(p => p && p.startsWith(`${vendor.id}/`))
  if (!supabase || !paths.length) return
  await supabase.storage.from(VENDOR_FILE_BUCKET).remove(paths).catch(e => console.error('[vendor-file] gagal hapus', e))
}
