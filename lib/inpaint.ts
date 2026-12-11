/**
 * Fills a masked area of an image from its surroundings ("inpainting"), all in the browser.
 *
 * Coarse-to-fine: the image is shrunk until the hole is tiny, the hole is filled
 * there, and each larger level starts from the smaller one's guess and smooths it
 * against the real pixels around the hole. A little grain matched to the nearby
 * texture is added at the end so the patch doesn't look plastic.
 *
 * Works best on watermarks, logos, date stamps and text over fairly even areas
 * (sky, walls, skin, gradients). Busy detail behind a big mark comes back smooth.
 */

interface Level {
  w: number
  h: number
  /** RGBA as floats, 4 per pixel. */
  px: Float32Array
  /** 1 = real pixel, 0 = to be filled. */
  known: Uint8Array
}

const CH = 4

/** Grows the mask by `r` pixels so the soft edge of a watermark is covered too. */
function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  let cur = mask
  for (let pass = 0; pass < r; pass++) {
    const next = cur.slice()
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (cur[i]) continue
        if ((x > 0 && cur[i - 1]) || (x < w - 1 && cur[i + 1]) || (y > 0 && cur[i - w]) || (y < h - 1 && cur[i + w])) {
          next[i] = 1
        }
      }
    }
    cur = next
  }
  return cur
}

function downsample(l: Level): Level {
  const w = Math.ceil(l.w / 2)
  const h = Math.ceil(l.h / 2)
  const px = new Float32Array(w * h * CH)
  const known = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0
      const sum = [0, 0, 0, 0]
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = 2 * x + dx
          const sy = 2 * y + dy
          if (sx >= l.w || sy >= l.h) continue
          const si = sy * l.w + sx
          if (!l.known[si]) continue
          n++
          for (let c = 0; c < CH; c++) sum[c] += l.px[si * CH + c]
        }
      }
      const i = y * w + x
      if (n) {
        known[i] = 1
        for (let c = 0; c < CH; c++) px[i * CH + c] = sum[c] / n
      }
    }
  }
  return { w, h, px, known }
}

/** Bilinear sample of a level at fractional pixel coordinates. */
function sample(l: Level, fx: number, fy: number, c: number): number {
  const x0 = Math.max(0, Math.min(l.w - 1, Math.floor(fx)))
  const y0 = Math.max(0, Math.min(l.h - 1, Math.floor(fy)))
  const x1 = Math.min(l.w - 1, x0 + 1)
  const y1 = Math.min(l.h - 1, y0 + 1)
  const tx = Math.max(0, Math.min(1, fx - x0))
  const ty = Math.max(0, Math.min(1, fy - y0))
  const a = l.px[(y0 * l.w + x0) * CH + c]
  const b = l.px[(y0 * l.w + x1) * CH + c]
  const d = l.px[(y1 * l.w + x0) * CH + c]
  const e = l.px[(y1 * l.w + x1) * CH + c]
  return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty
}

/** Gauss–Seidel smoothing of the unknown pixels against their 8 neighbours. */
function relax(l: Level, holes: Int32Array, iterations: number) {
  const { w, h, px } = l
  const D = Math.SQRT1_2
  const INNER = 1 / (4 + 4 * D)
  // Byte offsets of the neighbours: 4 edges, then 4 corners
  const S = w * CH
  const edges = [-CH, CH, -S, S]
  const corners = [-S - CH, -S + CH, S - CH, S + CH]
  const interior = new Uint8Array(holes.length)
  for (let k = 0; k < holes.length; k++) {
    const x = holes[k] % w
    const y = (holes[k] - x) / w
    interior[k] = x > 0 && y > 0 && x < w - 1 && y < h - 1 ? 1 : 0
  }

  for (let it = 0; it < iterations; it++) {
    const forward = it % 2 === 0
    for (let n = 0; n < holes.length; n++) {
      const k = forward ? n : holes.length - 1 - n
      const i = holes[k]
      const o = i * CH
      if (interior[k]) {
        for (let c = 0; c < CH; c++) {
          const q = o + c
          px[q] =
            (px[q + edges[0]] + px[q + edges[1]] + px[q + edges[2]] + px[q + edges[3]] +
              D * (px[q + corners[0]] + px[q + corners[1]] + px[q + corners[2]] + px[q + corners[3]])) *
            INNER
        }
        continue
      }
      // On the image edge: only count neighbours that exist
      const x = i % w
      const y = (i - x) / w
      let wsum = 0
      let r = 0, g = 0, b = 0, a = 0
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          const wt = dx && dy ? D : 1
          const j = (ny * w + nx) * CH
          r += px[j] * wt
          g += px[j + 1] * wt
          b += px[j + 2] * wt
          a += px[j + 3] * wt
          wsum += wt
        }
      }
      px[o] = r / wsum
      px[o + 1] = g / wsum
      px[o + 2] = b / wsum
      px[o + 3] = a / wsum
    }
  }
}

function holesOf(l: Level): Int32Array {
  let n = 0
  for (let i = 0; i < l.known.length; i++) if (!l.known[i]) n++
  const out = new Int32Array(n)
  n = 0
  for (let i = 0; i < l.known.length; i++) if (!l.known[i]) out[n++] = i
  return out
}

/** Typical pixel-to-pixel noise of the real pixels (robust: median absolute deviation). */
function grainOf(l: Level): number {
  const { w, h, px, known } = l
  const res: number[] = []
  const step = Math.max(1, Math.floor((w * h) / 40000))
  for (let i = 0; i < w * h; i += step) {
    const x = i % w
    const y = (i - x) / w
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue
    if (!known[i] || !known[i - 1] || !known[i + 1] || !known[i - w] || !known[i + w]) continue
    const lum = (j: number) => (px[j * CH] + px[j * CH + 1] + px[j * CH + 2]) / 3
    res.push(Math.abs(lum(i) - (lum(i - 1) + lum(i + 1) + lum(i - w) + lum(i + w)) / 4))
  }
  if (!res.length) return 0
  res.sort((a, b) => a - b)
  return Math.min(12, 1.4826 * res[Math.floor(res.length / 2)])
}

function gaussian() {
  const u = 1 - Math.random()
  const v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/**
 * Returns a copy of `image` with every pixel where `mask` is non-zero filled in.
 * `mask` has one byte per pixel (width × height).
 */
export function inpaint(image: ImageData, mask: Uint8Array, { grow = 2 }: { grow?: number } = {}): ImageData {
  const { width: W, height: H, data } = image
  const out = new ImageData(new Uint8ClampedArray(data), W, H)

  // Only work on the area around the mask
  let minX = W, minY = H, maxX = -1, maxY = -1
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return out
  minX = Math.max(0, minX - grow)
  minY = Math.max(0, minY - grow)
  maxX = Math.min(W - 1, maxX + grow)
  maxY = Math.min(H - 1, maxY + grow)

  const pad = Math.max(16, Math.round(0.35 * Math.max(maxX - minX, maxY - minY)))
  const x0 = Math.max(0, minX - pad)
  const y0 = Math.max(0, minY - pad)
  const x1 = Math.min(W - 1, maxX + pad)
  const y1 = Math.min(H - 1, maxY + pad)
  const cw = x1 - x0 + 1
  const ch = y1 - y0 + 1

  const base: Level = { w: cw, h: ch, px: new Float32Array(cw * ch * CH), known: new Uint8Array(cw * ch) }
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const si = (y + y0) * W + (x + x0)
      const i = y * cw + x
      base.known[i] = mask[si] ? 0 : 1
      for (let c = 0; c < CH; c++) base.px[i * CH + c] = data[si * CH + c]
    }
  }
  if (grow > 0) {
    const holes = dilate(base.known.map((k) => 1 - k), cw, ch, grow)
    for (let i = 0; i < holes.length; i++) base.known[i] = 1 - holes[i]
  }

  // Shrink until the hole is gone or the image is tiny
  const levels: Level[] = [base]
  while (true) {
    const top = levels[levels.length - 1]
    if (top.w <= 4 || top.h <= 4 || top.known.every(Boolean)) break
    levels.push(downsample(top))
  }

  // Fill the smallest level: start from the average of the real pixels, then smooth
  const top = levels[levels.length - 1]
  const topHoles = holesOf(top)
  if (topHoles.length) {
    const mean = [0, 0, 0, 0]
    let n = 0
    for (let i = 0; i < top.known.length; i++) {
      if (!top.known[i]) continue
      n++
      for (let c = 0; c < CH; c++) mean[c] += top.px[i * CH + c]
    }
    for (const i of topHoles) {
      for (let c = 0; c < CH; c++) top.px[i * CH + c] = n ? mean[c] / n : c === 3 ? 255 : 128
    }
    relax(top, topHoles, 200)
  }

  // Work back up, each level seeded from the one below
  for (let L = levels.length - 2; L >= 0; L--) {
    const fine = levels[L]
    const coarse = levels[L + 1]
    const holes = holesOf(fine)
    for (const i of holes) {
      const x = i % fine.w
      const y = (i - x) / fine.w
      for (let c = 0; c < CH; c++) fine.px[i * CH + c] = sample(coarse, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5, c)
    }
    relax(fine, holes, L === 0 ? 16 : 24)
  }

  // Add matching grain and write back
  const grain = grainOf(base) * 0.9
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = y * cw + x
      if (base.known[i]) continue
      const n = grain ? gaussian() * grain : 0
      const o = ((y + y0) * W + (x + x0)) * CH
      out.data[o] = base.px[i * CH] + n
      out.data[o + 1] = base.px[i * CH + 1] + n
      out.data[o + 2] = base.px[i * CH + 2] + n
      out.data[o + 3] = base.px[i * CH + 3]
    }
  }
  return out
}
