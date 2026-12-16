import { isFinanceDirector } from '@/lib/rbac'

// Siapa yang boleh mencatat quotation dari file PM (langsung WON, tanpa approval)
export function canRecordQuotationFromFile(user) {
  if (!user) return false
  return ['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user.role) || isFinanceDirector(user)
}

// PDF quotation yang diunggah PM ke project (Supabase storage, bucket "quotations").
// Hanya file di storage kita sendiri yang dibaca — link Drive/luar tidak diambil.
export function projectPdfPath(project) {
  const url = project?.quotationFileUrl
  const base = process.env.SUPABASE_URL
  if (!url || !base || !url.startsWith(`${base.replace(/\/$/, '')}/storage/v1/`)) return null
  const name = (project.quotationFileName || url).toLowerCase()
  if (!name.endsWith('.pdf')) return null
  const path = decodeURIComponent(url.split('/quotations/')[1] || '')
  return path || null
}

export async function downloadProjectPdf(project) {
  const path = projectPdfPath(project)
  if (!path) return null
  const { createClient } = await import('@supabase/supabase-js')
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const { data, error } = await supabase.storage.from('quotations').download(path)
  if (error || !data) return null
  return Buffer.from(await data.arrayBuffer())
}
