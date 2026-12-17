'use client'
// Gambar poster "CALENDAR OF EVENT" ke <canvas> → PNG (tanpa library tambahan).
import { MONTHS_ID, divStyle, eventTitle } from '@/lib/eventCalendar'

const DAYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
const FONT = '"Inter", "Segoe UI", Arial, sans-serif'

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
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
export async function renderCalendarPng({ year, month, weeks }) {
  try { await document.fonts?.ready } catch {}
  const W = 2400, M = 60, colW = (W - 2 * M) / 7
  const HEAD = 260, DAYHEAD = 56, DAYNUM = 44, LANE = 132, LANE_GAP = 10, FOOT = 110
  const weekH = weeks.map(w => DAYNUM + Math.max(1, w.laneCount) * (LANE + LANE_GAP) + 14)
  const H = HEAD + DAYHEAD + weekH.reduce((a, b) => a + b, 0) + FOOT
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')

  // Latar & kepala poster
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H)
  // Warna kepala mengikuti navbar aplikasi (indigo → ungu), bukan hitam-kuning
  const g = ctx.createLinearGradient(0, 0, W, HEAD)
  g.addColorStop(0, '#1E1B4B'); g.addColorStop(0.5, '#312E81'); g.addColorStop(1, '#1E1B4B')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HEAD)
  const g2 = ctx.createLinearGradient(0, 0, W, 0)
  g2.addColorStop(0, '#A78BFA'); g2.addColorStop(0.5, '#818CF8'); g2.addColorStop(1, '#A78BFA')
  ctx.fillStyle = g2; ctx.fillRect(0, HEAD - 10, W, 10)
  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#ffffff'
  ctx.font = `800 92px ${FONT}`; ctx.fillText('CALENDAR OF EVENT', M, 130)
  ctx.fillStyle = '#C4B5FD'; ctx.font = `700 60px ${FONT}`
  ctx.fillText(`${MONTHS_ID[month].toUpperCase()} ${year}`, M, 208)
  ctx.fillStyle = '#ffffff'; ctx.font = `700 34px ${FONT}`; ctx.textAlign = 'right'
  ctx.fillText('WATERMARK INDONESIA', W - M, 130); ctx.textAlign = 'left'

  // Nama hari
  let y = HEAD
  ctx.fillStyle = '#f3f4f6'; ctx.fillRect(M, y, W - 2 * M, DAYHEAD)
  ctx.font = `700 24px ${FONT}`; ctx.textAlign = 'center'
  DAYS_EN.forEach((d, i) => { ctx.fillStyle = i === 0 ? '#dc2626' : '#374151'; ctx.fillText(d, M + colW * i + colW / 2, y + 37) })
  ctx.textAlign = 'left'; y += DAYHEAD

  weeks.forEach((w, wi) => {
    const h = weekH[wi]
    // sel & nomor tanggal
    w.days.forEach((d, i) => {
      const x = M + colW * i
      ctx.fillStyle = d.inMonth ? '#ffffff' : '#f9fafb'; ctx.fillRect(x, y, colW, h)
      ctx.strokeStyle = '#d1d5db'; ctx.lineWidth = 2; ctx.strokeRect(x, y, colW, h)
      ctx.font = `700 30px ${FONT}`
      ctx.fillStyle = !d.inMonth ? '#d1d5db' : i === 0 ? '#dc2626' : '#111827'
      ctx.fillText(String(d.day), x + 14, y + 36)
    })
    // bar acara
    for (const b of w.bars) {
      const st = divStyle(b.ev.division), p = b.ev.isPitching
      const x = M + colW * b.startCol + 8, bw = colW * (b.endCol - b.startCol + 1) - 16
      const by = y + DAYNUM + b.lane * (LANE + LANE_GAP)
      roundRect(ctx, x, by, bw, LANE, 12)
      ctx.fillStyle = p ? '#ffffff' : st.fill; ctx.fill()
      if (p) { ctx.setLineDash([12, 8]); ctx.strokeStyle = st.fill; ctx.lineWidth = 4; ctx.stroke(); ctx.setLineDash([]) }
      const fg = p ? st.text : '#ffffff'
      let tx = x + 14, tw = bw - 28
      if (b.contL) { ctx.fillStyle = fg; ctx.font = `700 26px ${FONT}`; ctx.fillText('‹', x + 8, by + 40); tx += 14; tw -= 14 }
      if (b.contR) { ctx.fillStyle = fg; ctx.font = `700 26px ${FONT}`; ctx.fillText('›', x + bw - 20, by + 40); tw -= 14 }
      // label kecil: AKB / PITCHING
      const tags = [b.ev.isAkb && 'AKB', p && 'PITCHING'].filter(Boolean)
      let tagW = 0
      ctx.font = `800 17px ${FONT}`
      for (const t of tags.reverse()) {
        const w2 = ctx.measureText(t).width + 16
        const tx2 = x + bw - 12 - tagW - w2 - (b.contR ? 14 : 0)
        roundRect(ctx, tx2, by + 12, w2, 26, 6)
        ctx.fillStyle = t === 'AKB' ? '#111827' : st.fill; ctx.fill()
        ctx.fillStyle = '#ffffff'; ctx.fillText(t, tx2 + 8, by + 31)
        tagW += w2 + 6
      }
      ctx.fillStyle = fg; ctx.font = `800 22px ${FONT}`
      const client = wrap(ctx, (b.ev.clientName || b.ev.code || '').toUpperCase(), tw - tagW, 1)[0] || ''
      ctx.fillText(client, tx, by + 33)
      ctx.font = `500 21px ${FONT}`
      wrap(ctx, eventTitle(b.ev), tw, 3).forEach((l, li) => ctx.fillText(l, tx, by + 62 + li * 26))
    }
    y += h
  })

  // Legenda
  y += 40; let lx = M
  ctx.font = `600 24px ${FONT}`
  const legend = [['EVENT', false], ['PH', false], ['CREATIVE', false], ['EVENT', true]]
  for (const [d, p] of legend) {
    const st = divStyle(d)
    roundRect(ctx, lx, y - 22, 40, 28, 6); ctx.fillStyle = p ? '#ffffff' : st.fill; ctx.fill()
    if (p) { ctx.setLineDash([8, 5]); ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]) }
    ctx.fillStyle = '#374151'; const label = p ? 'Pitching (proyeksi, belum pasti)' : st.label
    ctx.fillText(label, lx + 52, y); lx += 52 + ctx.measureText(label).width + 50
  }
  roundRect(ctx, lx, y - 22, 64, 28, 6); ctx.fillStyle = '#111827'; ctx.fill()
  ctx.fillStyle = '#fff'; ctx.font = `800 18px ${FONT}`; ctx.fillText('AKB', lx + 13, y - 2)
  ctx.fillStyle = '#374151'; ctx.font = `600 24px ${FONT}`; ctx.fillText('Atas nama AKB', lx + 76, y)

  return new Promise(res => c.toBlob(res, 'image/png'))
}
