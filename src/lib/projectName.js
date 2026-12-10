/**
 * Pencocokan nama project untuk mendeteksi data ganda walau ejaannya beda:
 * "SKK MIGAS | Motion Graphics" ≈ "SKK MIGAS - Graphic Motion".
 * Huruf kecil, tanda baca diabaikan, urutan kata diabaikan, akhiran -s pada kata
 * panjang dibuang (graphics → graphic).
 */
export function nameWords(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .filter(Boolean).map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
}

export function nameKey(name) {
  return [...new Set(nameWords(name))].sort().join(' ')
}

/** Kemiripan 0..1 (Jaccard kata). */
export function nameSimilarity(a, b) {
  const A = new Set(nameWords(a)), B = new Set(nameWords(b))
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const w of A) if (B.has(w)) inter++
  return inter / (A.size + B.size - inter)
}

/** Dianggap kemungkinan ganda: kata sama persis, atau mirip ≥ 0.75 dengan ≥ 3 kata sama. */
export function looksDuplicate(a, b) {
  if (nameKey(a) === nameKey(b)) return true
  const A = new Set(nameWords(a)), B = new Set(nameWords(b))
  let inter = 0
  for (const w of A) if (B.has(w)) inter++
  return inter >= 3 && nameSimilarity(a, b) >= 0.75
}
