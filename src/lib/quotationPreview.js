// Sementara: fitur buat quotation sedang direview, hanya aktif untuk akun di bawah ini.
// Untuk membuka ke semua role, hapus pembatasan yang memakai isQuotationPreviewUser.
const QUOTATION_PREVIEW_EMAILS = ['david@watermark.co.id', 'setyawandavid@gmail.com']

export function isQuotationPreviewUser(user) {
  return QUOTATION_PREVIEW_EMAILS.includes(user?.email?.toLowerCase())
}
