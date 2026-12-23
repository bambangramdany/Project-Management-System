'use client'
// Gambar poster "CALENDAR OF EVENT" ke <canvas> → PNG (tanpa library tambahan).
import { MONTHS_ID, divStyle, eventTitle, PROSPECT_STYLE } from '@/lib/eventCalendar'
import { calendarHoliday, isRedDate } from '@/lib/holidays'

const DAYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
const FONT = '"Inter", "Segoe UI", Arial, sans-serif'

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}

// Latar kotak: penuh (pasti), putus-putus (pitching), titik-titik abu-abu (potensi)
function boxBg(ctx, x, y, w, h, st, pitching, prospect, r = 12) {
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = prospect ? PROSPECT_STYLE.fill : pitching ? '#ffffff' : st.fill; ctx.fill()
  if (pitching || prospect) {
    ctx.setLineDash(prospect ? [2, 8] : [12, 8]); ctx.lineCap = prospect ? 'round' : 'butt'
    ctx.strokeStyle = st.fill; ctx.lineWidth = prospect ? 5 : 4; ctx.stroke()
    ctx.setLineDash([]); ctx.lineCap = 'butt'
  }
}

// Pecah teks jadi maksimal `max` baris selebar `w`; baris terakhir diberi elipsis bila terpotong
function wrap(ctx, text, w, max) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []; let cur = ''
  for (const word of words) {
    const t = cur ? cur + ' ' + word : word
    if (!cur || ctx.measureText(t).width <= w) cur = t
    else { lines.push(cur); cur = word }
  }
  if (cur) lines.push(cur)
  const ell = (l, force) => {
    if (!force && ctx.measureText(l).width <= w) return l
    while (l && ctx.measureText(l + '…').width > w) l = l.slice(0, -1)
    return l.trimEnd() + '…'
  }
  const out = lines.slice(0, max).map(l => ell(l, false))
  if (lines.length > max) out[max - 1] = ell(lines[max - 1], true)
  return out
}

/** weeks = hasil layoutWeeks(); return Promise<Blob> PNG */
export async function renderCalendarPng({ year, month, weeks, prospectMonth = [], divisionLabel = '' }) {
  try { await document.fonts?.ready } catch {}
  const W = 2400, M = 60, colW = (W - 2 * M) / 7
  const HEAD = 260, DAYHEAD = 56, DAYNUM = 44, LANE = 132, LANE_GAP = 10, FOOT = 110
  const weekH = weeks.map(w => DAYNUM + Math.max(1, w.laneCount) * (LANE + LANE_GAP) + 14)
  const PCOLS = 4, PBOX = 96, PGAP = 14
  const prospectH = prospectMonth.length ? 100 + Math.ceil(prospectMonth.length / PCOLS) * (PBOX + PGAP) : 0
  const H = HEAD + DAYHEAD + weekH.reduce((a, b) => a + b, 0) + prospectH + FOOT
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')

  // Latar & kepala poster
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H)
  // Warna kepala mengikuti navbar aplikasi (navy brand Watermark), bukan hitam-kuning
  const g = ctx.createLinearGradient(0, 0, W, HEAD)
  g.addColorStop(0, '#0C2532'); g.addColorStop(1, '#0C2532')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HEAD)
  const g2 = ctx.createLinearGradient(0, 0, W, 0)
  g2.addColorStop(0, '#25536A'); g2.addColorStop(1, '#25536A')
  ctx.fillStyle = g2; ctx.fillRect(0, HEAD - 10, W, 10)
  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#ffffff'
  ctx.font = `800 92px ${FONT}`; ctx.fillText('CALENDAR OF EVENT', M, 130)
  ctx.fillStyle = '#C2D5E0'; ctx.font = `700 60px ${FONT}`
  ctx.fillText(`${MONTHS_ID[month].toUpperCase()} ${year}${divisionLabel ? ' · ' + divisionLabel.toUpperCase() : ''}`, M, 208)
  ctx.fillStyle = '#ffffff'; ctx.font = `700 34px ${FONT}`; ctx.textAlign = 'right'
  ctx.fillText('WATERMARK INDONESIA', W - M, 130); ctx.textAlign = 'left'

  // Nama hari
  let y = HEAD
  ctx.fillStyle = '#f3f4f6'; ctx.fillRect(M, y, W - 2 * M, DAYHEAD)
  ctx.font = `700 24px ${FONT}`; ctx.textAlign = 'center'
  DAYS_EN.forEach((d, i) => { ctx.fillStyle = i === 0 || i === 6 ? '#dc2626' : '#374151'; ctx.fillText(d, M + colW * i + colW / 2, y + 37) })
  ctx.textAlign = 'left'; y += DAYHEAD

  weeks.forEach((w, wi) => {
    const h = weekH[wi]
    // sel & nomor tanggal
    w.days.forEach((d, i) => {
      const x = M + colW * i
      ctx.fillStyle = d.inMonth ? '#ffffff' : '#f9fafb'; ctx.fillRect(x, y, colW, h)
      ctx.strokeStyle = '#d1d5db'; ctx.lineWidth = 2; ctx.strokeRect(x, y, colW, h)
      ctx.font = `700 30px ${FONT}`
      ctx.fillStyle = !d.inMonth ? '#d1d5db' : isRedDate(d.ymd) ? '#dc2626' : '#111827'
      ctx.fillText(String(d.day), x + 14, y + 36)
      if (d.inMonth && calendarHoliday(d.ymd)) {
        ctx.font = `600 19px ${FONT}`; ctx.fillStyle = '#dc2626'
        ctx.fillText(wrap(ctx, calendarHoliday(d.ymd), colW - 74, 1)[0] || '', x + 60, y + 35)
      }
    })
    // bar acara
    for (const b of w.bars) {
      const st = divStyle(b.ev.division), p = b.ev.isPitching, pr = b.ev.isProspect
      const x = M + colW * b.startCol + 8, bw = colW * (b.endCol - b.startCol + 1) - 16
      const by = y + DAYNUM + b.lane * (LANE + LANE_GAP)
      boxBg(ctx, x, by, bw, LANE, st, p, pr)
      const fg = pr ? PROSPECT_STYLE.text : p ? st.text : '#ffffff'
      let tx = x + 14, tw = bw - 28
      if (b.contL) { ctx.fillStyle = fg; ctx.font = `700 26px ${FONT}`; ctx.fillText('‹', x + 8, by + 40); tx += 14; tw -= 14 }
      if (b.contR) { ctx.fillStyle = fg; ctx.font = `700 26px ${FONT}`; ctx.fillText('›', x + bw - 20, by + 40); tw -= 14 }
      // label kecil: AKB / PITCHING
      const tags = [b.ev.isAkb && 'AKB', p && 'PITCHING', pr && 'POTENSI'].filter(Boolean)
      let tagW = 0
      ctx.font = `800 17px ${FONT}`
      for (const t of tags.reverse()) {
        const w2 = ctx.measureText(t).width + 16
        const tx2 = x + bw - 12 - tagW - w2 - (b.contR ? 14 : 0)
        roundRect(ctx, tx2, by + 12, w2, 26, 6)
        ctx.fillStyle = t === 'AKB' ? '#111827' : t === 'POTENSI' ? '#4b5563' : st.fill; ctx.fill()
        ctx.fillStyle = '#ffffff'; ctx.fillText(t, tx2 + 8, by + 31)
        tagW += w2 + 6
      }
      ctx.fillStyle = fg; ctx.font = `800 22px ${FONT}`
      const client = wrap(ctx, (b.ev.clientName || '').toUpperCase(), tw - tagW, 1)[0] || ''
      ctx.fillText(client, tx, by + 33)
      ctx.font = `500 21px ${FONT}`
      wrap(ctx, eventTitle(b.ev), tw, 3).forEach((l, li) => ctx.fillText(l, tx, by + 62 + li * 26))
    }
    y += h
  })

  // Potensi tanpa tanggal pasti (hanya bulan)
  if (prospectMonth.length) {
    y += 30
    ctx.fillStyle = '#374151'; ctx.font = `800 26px ${FONT}`
    ctx.fillText(`POTENSI ${MONTHS_ID[month].toUpperCase()} ${year} — TANGGAL BELUM PASTI`, M, y + 14)
    y += 34
    const pw = (W - 2 * M - (PCOLS - 1) * PGAP) / PCOLS
    prospectMonth.forEach((ev, i) => {
      const st = divStyle(ev.division)
      const px = M + (i % PCOLS) * (pw + PGAP), py = y + Math.floor(i / PCOLS) * (PBOX + PGAP)
      boxBg(ctx, px, py, pw, PBOX, st, false, true)
      let tagW = 0
      ctx.font = `800 17px ${FONT}`
      for (const t of [ev.isAkb && 'AKB', 'POTENSI'].filter(Boolean).reverse()) {
        const w2 = ctx.measureText(t).width + 16, tx2 = px + pw - 12 - tagW - w2
        roundRect(ctx, tx2, py + 12, w2, 26, 6); ctx.fillStyle = t === 'AKB' ? '#111827' : '#4b5563'; ctx.fill()
        ctx.fillStyle = '#fff'; ctx.fillText(t, tx2 + 8, py + 31); tagW += w2 + 6
      }
      ctx.fillStyle = PROSPECT_STYLE.text; ctx.font = `800 22px ${FONT}`
      ctx.fillText(wrap(ctx, (ev.clientName || '').toUpperCase(), pw - 28 - tagW, 1)[0] || '', px + 14, py + 33)
      ctx.font = `500 21px ${FONT}`
      wrap(ctx, ev.projectName, pw - 28, 2).forEach((l, li) => ctx.fillText(l, px + 14, py + 62 + li * 25))
    })
    y += Math.ceil(prospectMonth.length / PCOLS) * (PBOX + PGAP)
  }

  // Legenda
  y += 40; let lx = M
  ctx.font = `600 24px ${FONT}`
  const legend = [['EVENT', 0], ['PH', 0], ['CREATIVE', 0], ['OTHER', 1], ['OTHER', 2]]
  for (const [d, kind] of legend) {
    const st = divStyle(d)
    boxBg(ctx, lx, y - 22, 40, 28, st, kind === 1, kind === 2, 6)
    ctx.fillStyle = '#374151'; ctx.font = `600 24px ${FONT}`
    const label = kind === 1 ? 'Pitching (belum pasti)' : kind === 2 ? 'Potensi (project belum dibuat)' : st.label
    ctx.fillText(label, lx + 52, y); lx += 52 + ctx.measureText(label).width + 50
  }
  roundRect(ctx, lx, y - 22, 64, 28, 6); ctx.fillStyle = '#111827'; ctx.fill()
  ctx.fillStyle = '#fff'; ctx.font = `800 18px ${FONT}`; ctx.fillText('AKB', lx + 13, y - 2)
  ctx.fillStyle = '#374151'; ctx.font = `600 24px ${FONT}`; ctx.fillText('Atas nama AKB', lx + 76, y)

  return new Promise(res => c.toBlob(res, 'image/png'))
}
