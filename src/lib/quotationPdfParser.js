// src/lib/quotationPdfParser.js
// Membaca quotation PDF hasil ekspor Excel (format tabel NO | ITEM | RATE | UNIT | DAY | SUB TOTAL)
// dari posisi teks per halaman. Murni (tanpa I/O) supaya mudah diuji.
//
// Input : pages = [[{ x, y, w, str }, ...], ...]   (y = koordinat PDF, makin besar makin atas)
// Output: { meta, company, sections, totals, agencyFeePercent, includesPpn, ppnPercent, checks, warnings }
//
// Hasil SELALU harus dicek manusia: angka total yang tercetak di PDF dipakai sebagai pembanding
// (checks) agar salah baca langsung kelihatan.

const LINE_TOL = 3 // toleransi beda y (pt) untuk dianggap satu baris

const TOTAL_RE = /(sub\s*total|agency\s*fee|asf|management\s*fee|ppn|vat|pajak|grand\s*total|^total|discount|diskon|potongan)/i

export function parseAmount(raw) {
  if (raw == null) return null
  let s = String(raw).replace(/rp\.?/gi, '').replace(/[()\s]/g, '').replace(/^-+|-+$/g, '')
  if (!s) return null
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '')       // 15,000,000 | 15.000.000
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.')            // 1,5
  else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '')   // 1,234.50
  else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  return parseFloat(s)
}

const isNumToken = (str) => parseAmount(str) != null
const isFiller = (str) => /^[\s()\-–]*(rp\.?)?[\s()\-–]*$/i.test(str)

// Kelompokkan potongan teks per baris (atas → bawah), urut kiri → kanan
function groupLines(items) {
  const sorted = [...items].filter(i => i.str && i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const lines = []
  for (const it of sorted) {
    const line = lines.find(l => Math.abs(l.y - it.y) <= LINE_TOL)
    if (line) line.items.push(it)
    else lines.push({ y: it.y, items: [it] })
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x)
  lines.sort((a, b) => b.y - a.y)
  return lines
}

function findHeader(lines) {
  for (const l of lines) {
    const find = (re) => l.items.find(i => re.test(i.str.trim()))
    const item = find(/^(item|deskripsi|description|uraian)$/i)
    const rate = find(/^(rate|harga|harga satuan|unit price)$/i)
    const sub = find(/^(sub\s*total|total|jumlah)$/i)
    if (item && rate && sub) {
      return {
        y: l.y,
        noX: (find(/^(no\.?|#)$/i) || l.items[0]).x,
        rateX: rate.x,
        unitX: (find(/^(unit|qty|vol)$/i) || rate).x,
        dayX: (find(/^(day|days|hari)$/i) || null)?.x ?? null,
        subX: sub.x,
      }
    }
  }
  return null
}

function joinText(items) {
  let out = ''
  let prevEnd = null
  for (const it of items) {
    const t = it.str.trim()
    if (!t) continue
    if (prevEnd == null) out = t
    else out += (it.x - prevEnd > 15 ? ', ' : ' ') + t
    prevEnd = it.x + (it.w || 0)
  }
  return out
}

function detectCompany(text) {
  if (/aliansi\s+kreatif|\bAKB\//i.test(text)) return 'AKB'
  if (/sinematik|watermark|\bWTM\//i.test(text)) return 'WATERMARK'
  return null
}

function readMeta(firstPageLines, header) {
  const meta = {}
  const labels = [
    ['clientName', /^(client|klien|kepada)$/i],
    ['eventName', /^(project title|event|nama event|project)$/i],
    ['location', /^(location|lokasi|venue)$/i],
    ['quotationNumber', /^(quote no\.?|quotation no\.?|no\.? quotation|nomor)$/i],
    ['date', /^(date|tanggal)$/i],
  ]
  const top = firstPageLines.filter(l => !header || l.y > header.y + LINE_TOL)
  const labelXs = []
  for (const l of top) for (const it of l.items) for (const [, re] of labels) if (re.test(it.str.trim())) labelXs.push(it.x)
  for (const l of top) {
    l.items.forEach((it, idx) => {
      for (const [key, re] of labels) {
        if (meta[key] || !re.test(it.str.trim())) continue
        const nextLabelX = labelXs.filter(x => x > it.x).sort((a, b) => a - b)[0] ?? Infinity
        const vals = l.items.slice(idx + 1).filter(v => v.x < nextLabelX && !labels.some(([, r]) => r.test(v.str.trim())))
        const val = joinText(vals)
        if (val) meta[key] = val
      }
    })
  }
  // Tanggal event: sel gabungan di kolom kanan di bawah baris DATE
  const evLabel = top.flatMap(l => l.items).find(i => /^(event day|event date|tanggal event|tgl event)$/i.test(i.str.trim()))
  const dateLine = top.find(l => l.items.some(i => /^(date|tanggal)$/i.test(i.str.trim())))
  if (evLabel && dateLine) {
    const valX = Math.min(...dateLine.items.filter(i => i.x > evLabel.x + 5).map(i => i.x))
    const vals = top.filter(l => l.y < dateLine.y - LINE_TOL)
      .flatMap(l => l.items.filter(i => Math.abs(i.x - valX) < 6))
      .map(i => i.str.trim()).filter(Boolean)
    if (vals.length) meta.eventDate = vals[0] + (vals[1] ? ` (${vals[1]})` : '')
  }
  if (!meta.quotationNumber) {
    const all = firstPageLines.flatMap(l => l.items).map(i => i.str).join(' ')
    const m = all.match(/\b[A-Z]{2,5}\/[A-Z]+\/(QUOT|INV)\/\d{4}\/\d+\b/i)
    if (m) meta.quotationNumber = m[0].toUpperCase()
  }
  return meta
}

export function parseQuotationPages(pages) {
  const warnings = []
  const pageLines = pages.map(groupLines)
  const allText = pages.flat().map(i => i.str).join(' ')
  const header = pageLines.map(findHeader).find(Boolean)
  if (!header) {
    return { error: 'Tabel quotation tidak ditemukan. Pastikan PDF berisi kolom ITEM, RATE dan SUB TOTAL (PDF hasil ekspor Excel, bukan hasil scan/foto).' }
  }
  const meta = readMeta(pageLines[0], header)
  const company = detectCompany(allText)

  const priceZoneX = header.rateX - Math.max(12, (header.unitX - header.rateX) * 0.5)
  const subZoneX = header.subX - Math.max(15, (header.subX - (header.dayX ?? header.unitX)) * 0.6)
  const noZoneMax = header.noX + 6

  const sections = []
  let section = null
  let item = null
  let descBaseX = null          // x deskripsi item tingkat utama (mis. 62)
  let groupLabel = null         // item bernomor tanpa harga → jadi awalan sub-item berharga
  let pendingNote = null        // teks tanpa item (sub-judul) → masuk detail item berikutnya
  const totals = {}
  let ended = false
  let itemCounter = 0

  const addDetail = (txt) => {
    if (!txt) return
    if (item) item.detailText = item.detailText ? `${item.detailText}\n${txt}` : txt
    else pendingNote = pendingNote ? `${pendingNote}\n${txt}` : txt
  }
  const flushGroup = () => {
    // Label grup yang tak pernah punya sub-item berharga → item tanpa harga
    if (groupLabel && !groupLabel.used) {
      warnings.push(`Item "${groupLabel.text}" tidak punya harga — dicatat sebagai "By Client"/tanpa biaya. Cek kembali.`)
      pushItem({ no: groupLabel.no, description: groupLabel.text, rate: null, byClient: true, detailText: groupLabel.detail })
    }
    groupLabel = null
  }
  const pushItem = (it) => {
    if (!section) {
      section = { letter: 'A', name: 'ITEM', items: [] }
      sections.push(section)
    }
    itemCounter = section.items.length + 1
    const obj = {
      no: it.no ?? itemCounter,
      description: it.description,
      detailText: it.detailText || null,
      rate: it.rate ?? null,
      unitType: it.unitType || 'Unit',
      qty: it.qty ?? 1,
      days: it.days ?? 1,
      subtotal: it.subtotal ?? 0,
      byClient: !!it.byClient,
    }
    if (pendingNote) { obj.detailText = obj.detailText ? `${pendingNote}\n${obj.detailText}` : pendingNote; pendingNote = null }
    section.items.push(obj)
    item = obj
  }

  for (const lines of pageLines) {
    for (const line of lines) {
      if (ended) break
      if (line.y >= header.y - LINE_TOL && lines === pageLines[0]) continue // di atas/baris header
      const its = line.items
      // Baris header yang terulang di halaman berikutnya
      if (its.some(i => /^item$/i.test(i.str.trim())) && its.some(i => /^rate$/i.test(i.str.trim()))) continue

      const noTok = its.find(i => i.x <= noZoneMax && /^([A-Z]|\d{1,3})\.?$/.test(i.str.trim()))
      const descItems = its.filter(i => i !== noTok && i.x < priceZoneX)
      const priceItems = its.filter(i => i.x >= priceZoneX)
      const priceText = priceItems.map(i => i.str).join(' ')

      // ── Baris total ──
      if (TOTAL_RE.test(priceText) && /[a-z]/i.test(priceText)) {
        const label = priceItems.filter(i => /[a-z]/i.test(i.str)).map(i => i.str.trim()).join(' ')
        const amt = priceItems.filter(i => i.x >= subZoneX && isNumToken(i.str)).map(i => parseAmount(i.str)).pop()
        const pct = label.match(/(\d+(?:[.,]\d+)?)\s*%/)
        if (/sub\s*total/i.test(label)) totals.subtotal = amt
        else if (/agency|asf|management/i.test(label)) { totals.agencyFee = amt; if (pct) totals.agencyFeePercent = parseFloat(pct[1].replace(',', '.')) }
        else if (/ppn|vat|pajak/i.test(label)) { totals.ppn = amt; if (pct) totals.ppnPercent = parseFloat(pct[1].replace(',', '.')) }
        else if (/grand\s*total|^total/i.test(label)) { totals.grandTotal = amt; ended = true }
        else if (/discount|diskon|potongan/i.test(label)) { totals.discount = amt; warnings.push(`Ada baris "${label}" — diskon belum didukung, mohon cek total.`) }
        continue
      }

      // ── Baris section (A, B, C …) ──
      if (noTok && /^[A-Z]$/.test(noTok.str.trim()) && priceItems.length === 0) {
        flushGroup()
        section = { letter: noTok.str.trim(), name: joinText(descItems) || noTok.str.trim(), items: [] }
        sections.push(section)
        item = null
        pendingNote = null
        continue
      }

      const descText = joinText(descItems.filter(i => !/^by client$/i.test(i.str.trim())))
      const byClient = its.some(i => /^by client$/i.test(i.str.trim()))
      const descX = descItems[0]?.x ?? null
      const indented = descBaseX != null && descX != null && descX > descBaseX + 4

      // Angka di zona harga: rate, qty, day, subtotal
      const nums = priceItems.filter(i => !isFiller(i.str) && isNumToken(i.str))
      const subTok = nums.filter(i => i.x >= subZoneX).pop()
      const words = priceItems.filter(i => !isFiller(i.str) && !isNumToken(i.str)).map(i => i.str.trim())

      if (subTok) {
        const subtotal = parseAmount(subTok.str)
        const lead = nums.filter(i => i !== subTok).map(i => parseAmount(i.str))
        const [rate, qty, days] = [lead[0] ?? subtotal, lead[1] ?? 1, lead[2] ?? 1]
        const unitType = words[0] || 'Unit'
        if (noTok) { flushGroup(); if (descX != null) descBaseX = descX }
        let description = descText
        if (!noTok && indented && groupLabel) { description = `${groupLabel.text} – ${descText}`; groupLabel.used = true }
        pushItem({ no: noTok ? parseInt(noTok.str) : undefined, description, rate, qty, days, unitType, subtotal })
        if (Math.abs(rate * qty * days - subtotal) > 1) {
          warnings.push(`"${description}": ${fmt(rate)} × ${qty} × ${days} ≠ ${fmt(subtotal)} — dipakai Sub Total dari PDF.`)
        }
        continue
      }

      if (noTok && /^\d+/.test(noTok.str.trim())) {
        flushGroup()
        if (descX != null) descBaseX = descX
        if (byClient) {
          pushItem({ no: parseInt(noTok.str), description: descText, rate: null, byClient: true })
        } else {
          // Item bernomor tanpa harga: kemungkinan label grup (mis. "Documentation" → Photographer, Videographer)
          groupLabel = { no: parseInt(noTok.str), text: descText, used: false, detail: null }
          item = null
        }
        continue
      }

      // Baris rincian
      const extra = priceItems.filter(i => !isFiller(i.str)).map(i => i.str.trim()).join(' ')
      const txt = [descText, byClient ? '(By Client)' : '', extra].filter(Boolean).join(' ')
      if (!txt) continue
      if (groupLabel && !groupLabel.used && !item) {
        groupLabel.detail = groupLabel.detail ? `${groupLabel.detail}\n${txt}` : txt
      } else addDetail(txt)
    }
  }
  flushGroup()

  // ── Agency fee & PPN ──
  const itemSum = sections.reduce((s, sec) => s + sec.items.reduce((a, i) => a + (i.subtotal || 0), 0), 0)
  let agencyFeePercent = totals.agencyFeePercent ?? 0
  if (!agencyFeePercent && totals.agencyFee && itemSum) agencyFeePercent = Math.round((totals.agencyFee / itemSum) * 10000) / 100
  const ppnFromTotals = totals.ppn != null && totals.ppn > 0
  let includesPpn = ppnFromTotals
  if (!ppnFromTotals && /(include|termasuk)\s*(vat|ppn)/i.test(allText) && !/not\s+include|tidak\s+termasuk|belum\s+termasuk|exclud/i.test(allText)) {
    warnings.push('PDF menyebut harga termasuk PPN tetapi tidak ada baris PPN — mohon cek pengaturan PPN.')
  }
  const ppnPercent = totals.ppnPercent ?? 11

  // ── Pemeriksaan total ──
  const checks = []
  const near = (a, b) => a != null && b != null && Math.abs(a - b) <= 1
  if (totals.subtotal != null) checks.push({ label: 'Sub Total', expected: totals.subtotal, actual: itemSum, ok: near(itemSum, totals.subtotal) })
  else warnings.push('Baris SUB TOTAL tidak ditemukan di PDF — total tidak bisa dicocokkan.')
  const feeCalc = itemSum * (agencyFeePercent / 100)
  if (totals.agencyFee != null) checks.push({ label: `Agency Fee ${agencyFeePercent}%`, expected: totals.agencyFee, actual: feeCalc, ok: near(feeCalc, totals.agencyFee) })
  const ppnCalc = includesPpn ? (itemSum + feeCalc) * (ppnPercent / 100) : 0
  if (totals.ppn != null) checks.push({ label: `PPN ${ppnPercent}%`, expected: totals.ppn, actual: ppnCalc, ok: near(ppnCalc, totals.ppn) })
  if (totals.grandTotal != null) {
    const g = itemSum + feeCalc + ppnCalc
    checks.push({ label: 'Grand Total', expected: totals.grandTotal, actual: g, ok: near(g, totals.grandTotal) })
  }

  for (const sec of sections) for (const it of sec.items) if (!it.description) warnings.push(`Ada item tanpa nama di bagian ${sec.letter}.`)

  return {
    meta,
    company,
    sections: sections.filter(s => s.items.length > 0),
    totals,
    agencyFeePercent,
    includesPpn,
    ppnPercent,
    checks,
    warnings,
  }
}

function fmt(n) {
  return n == null ? '-' : Number(n).toLocaleString('id-ID')
}
