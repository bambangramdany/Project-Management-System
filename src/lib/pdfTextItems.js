// Ambil potongan teks + posisinya dari setiap halaman PDF (server-side, via unpdf/pdf.js)
import { getDocumentProxy } from 'unpdf'

export async function extractPdfTextItems(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer))
  const pages = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const tc = await page.getTextContent()
    pages.push(tc.items
      .filter(it => typeof it.str === 'string' && it.str.trim())
      .map(it => ({ x: it.transform[4], y: it.transform[5], w: it.width || 0, str: it.str })))
  }
  return pages
}
