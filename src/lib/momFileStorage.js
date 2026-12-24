import { getStorageClient } from '@/lib/vendorFileStorage'
import { MOM_FILE_BUCKET } from '@/lib/momFields'

export async function removeMomFiles(files) {
  const supabase = getStorageClient()
  const paths = (Array.isArray(files) ? files : []).map(f => f?.path).filter(Boolean)
  if (!supabase || !paths.length) return
  await supabase.storage.from(MOM_FILE_BUCKET).remove(paths).catch(e => console.error('[mom-file] gagal hapus', e))
}
