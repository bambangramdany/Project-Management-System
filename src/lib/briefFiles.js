// Lampiran brief dari klien. Aman dipakai di server dan browser.
export const BRIEF_FILE_BUCKET = 'brief-files'
export const BRIEF_FILE_MAX_BYTES = 25 * 1024 * 1024 // 25 MB per file
export const BRIEF_FILE_MAX_COUNT = 20
export const BRIEF_FILE_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'key', 'jpg', 'jpeg', 'png', 'webp', 'zip', 'rar']
export const BRIEF_FILE_ACCEPT = BRIEF_FILE_EXTENSIONS.map(e => `.${e}`).join(',')

/** Pesan penolakan, atau null kalau file boleh diupload. */
export function briefFileError(name, size) {
  const label = name || 'File'
  const ext = String(name || '').split('.').pop().toLowerCase()
  if (!BRIEF_FILE_EXTENSIONS.includes(ext)) return `${label}: jenis file ini tidak didukung.`
  if (!(Number(size) > 0)) return `${label}: file kosong.`
  if (Number(size) > BRIEF_FILE_MAX_BYTES) return `${label}: maksimal ${BRIEF_FILE_MAX_BYTES / 1024 / 1024} MB per file.`
  return null
}
