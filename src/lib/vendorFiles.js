// Lampiran vendor (company profile, pricelist, foto portofolio) di Supabase Storage.
export const VENDOR_FILE_BUCKET = 'vendor-files'
export const VENDOR_FILE_MAX_BYTES = 20 * 1024 * 1024 // 20 MB per file
export const VENDOR_FILE_MAX_COUNT = 20
export const VENDOR_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

// Path file di bucket; lampiran lama hanya menyimpan url.
export function vendorFilePath(file) {
  if (file?.path) return file.path
  const marker = `/object/public/${VENDOR_FILE_BUCKET}/`
  const url = String(file?.url || '')
  const i = url.indexOf(marker)
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length))
}
