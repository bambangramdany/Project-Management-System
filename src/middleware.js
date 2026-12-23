import { NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { isQuotationPreviewUser } from '@/lib/quotationPreview'

// Halaman buat/daftar quotation: selain akun reviewer tetap dialihkan seperti sebelumnya
const FALLBACK = { '/quotation': '/dashboard', '/quotation/new': '/projects', '/quotation/import': '/dashboard' }

export async function middleware(req) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (isQuotationPreviewUser(token)) return NextResponse.next()
  return NextResponse.redirect(new URL(FALLBACK[req.nextUrl.pathname] || '/dashboard', req.url))
}

export const config = { matcher: ['/quotation', '/quotation/new', '/quotation/import'] }
