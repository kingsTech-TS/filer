// QR code shapes for the style preview and the pickers. Mirrors filer-api's qr_service, which
// draws the real code: same layout and module shapes, in module units.

export type ModuleStyle =
  | "square"
  | "rounded"
  | "dots"
  | "classy"
  | "diamond"
  | "pixels"
  | "vertical"
  | "horizontal"
  | "lines"
  | "radial"
  | "sketch"
export type EyeStyle = "square" | "rounded" | "circle" | "leaf" | "sketch"
export type BgShape = "square" | "rounded"
export type Frame = "none" | "brackets"

/** Wider logos (and text) are letterboxed in a box up to this wide. */
export const LOGO_MAX_ASPECT = 4

export type Point = [number, number]
type Corners = [boolean, boolean, boolean, boolean] // tl, tr, br, bl
export const ALL: Corners = [true, true, true, true]
const LEAF: Corners = [true, false, true, false]

const f = (v: number) => +v.toFixed(3)

/** Small seeded random numbers, so hand-drawn shapes look the same on every render. */
function rng(seed: number) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

// ---------------- Paths ----------------
/** Rectangle subpath with the chosen corners rounded; holes run counter-clockwise. */
export function rectPath(x: number, y: number, w: number, h: number, r: number, corners: Corners, hole = false) {
  r = Math.min(r, w / 2, h / 2)
  const [tl, tr, br, bl] = corners.map((c) => (c ? r : 0))
  const arc = (rr: number, tx: number, ty: number) => (rr ? `A${f(rr)} ${f(rr)} 0 0 ${hole ? 0 : 1} ${f(tx)} ${f(ty)}` : "")
  if (!hole)
    return (
      `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}${arc(tr, x + w, y + tr)}V${f(y + h - br)}${arc(br, x + w - br, y + h)}` +
      `H${f(x + bl)}${arc(bl, x, y + h - bl)}V${f(y + tl)}${arc(tl, x + tl, y)}z`
    )
  return (
    `M${f(x + tl)} ${f(y)}${arc(tl, x, y + tl)}V${f(y + h - bl)}${arc(bl, x + bl, y + h)}` +
    `H${f(x + w - br)}${arc(br, x + w, y + h - br)}V${f(y + tr)}${arc(tr, x + w - tr, y)}z`
  )
}

export const polyPath = (pts: Point[]) => "M" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L") + "z"

/** Clockwise outline of a box with a point every module along each edge, grown by `grow`. */
function boxPoints(x: number, y: number, w: number, h: number, grow: number): Point[] {
  const [x0, y0, x1, y1] = [x - grow, y - grow, x + w + grow, y + h + grow]
  const pts: Point[] = []
  for (let i = 0; i < w; i++) pts.push([x0 + ((x1 - x0) * i) / w, y0])
  for (let i = 0; i < h; i++) pts.push([x1, y0 + ((y1 - y0) * i) / h])
  for (let i = 0; i < w; i++) pts.push([x1 - ((x1 - x0) * i) / w, y1])
  for (let i = 0; i < h; i++) pts.push([x0, y1 - ((y1 - y0) * i) / h])
  return pts
}

function wobbly(pts: Point[], seed: number, amount: number): Point[] {
  const r = rng(seed)
  return pts.map(([x, y]) => [x + (r() * 2 - 1) * amount, y + (r() * 2 - 1) * amount])
}

// ---------------- Modules ----------------
const key = (x: number, y: number) => `${x},${y}`

/** (start, length) runs of consecutive numbers in a sorted list. */
function runsOf(values: number[]) {
  const out: [number, number][] = []
  for (const v of values) {
    const last = out[out.length - 1]
    if (last && last[0] + last[1] === v) last[1]++
    else out.push([v, 1])
  }
  return out
}

function byLine(cells: Point[], horizontal: boolean) {
  const lines = new Map<number, number[]>()
  for (const [x, y] of cells) {
    const k = horizontal ? y : x
    if (!lines.has(k)) lines.set(k, [])
    lines.get(k)!.push(horizontal ? x : y)
  }
  for (const v of lines.values()) v.sort((a, b) => a - b)
  return lines
}

/** Path for dark modules (finder patterns excluded) in a style; `n` is the code's width, for "radial". */
export function modulesPath(cells: Point[], style: ModuleStyle, n: number) {
  const dark = new Set(cells.map(([x, y]) => key(x, y)))
  const has = (x: number, y: number) => dark.has(key(x, y))
  let d = ""
  if (style === "square") {
    for (const [y, xs] of byLine(cells, true)) for (const [x, len] of runsOf(xs)) d += rectPath(x, y, len, 1, 0, ALL)
  } else if (style === "vertical") {
    for (const [x, ys] of byLine(cells, false)) for (const [y, len] of runsOf(ys)) d += rectPath(x + 0.1, y + 0.05, 0.8, len - 0.1, 0.4, ALL)
  } else if (style === "horizontal") {
    for (const [y, xs] of byLine(cells, true)) for (const [x, len] of runsOf(xs)) d += rectPath(x + 0.05, y + 0.1, len - 0.1, 0.8, 0.4, ALL)
  } else if (style === "lines" || style === "radial") {
    const t = style === "lines" ? 0.7 : 0.62
    const e = (1 - t) / 2
    const c = n / 2
    const across = style === "lines" ? cells : cells.filter(([x, y]) => Math.abs(x + 0.5 - c) >= Math.abs(y + 0.5 - c))
    const down = style === "lines" ? cells : cells.filter(([x, y]) => Math.abs(x + 0.5 - c) < Math.abs(y + 0.5 - c))
    const joined = new Set<string>()
    for (const [y, xs] of byLine(across, true))
      for (const [x, len] of runsOf(xs))
        if (len > 1) {
          d += rectPath(x + e, y + e, len - 2 * e, t, t / 2, ALL)
          for (let i = 0; i < len; i++) joined.add(key(x + i, y))
        }
    for (const [x, ys] of byLine(down, false))
      for (const [y, len] of runsOf(ys))
        if (len > 1) {
          d += rectPath(x + e, y + e, t, len - 2 * e, t / 2, ALL)
          for (let i = 0; i < len; i++) joined.add(key(x, y + i))
        }
    for (const [x, y] of cells) if (!joined.has(key(x, y))) d += rectPath(x + e, y + e, t, t, t / 2, ALL)
  } else if (style === "sketch") {
    for (const [y, xs] of byLine(cells, true))
      for (const [x, len] of runsOf(xs)) d += polyPath(wobbly(boxPoints(x, y, len, 1, 0.04), x * 7919 + y * 104729, 0.07))
  } else {
    for (const [x, y] of cells) {
      if (style === "dots") d += rectPath(x + 0.08, y + 0.08, 0.84, 0.84, 0.42, ALL)
      else if (style === "pixels") d += rectPath(x + 0.1, y + 0.1, 0.8, 0.8, 0, ALL)
      else if (style === "diamond") d += polyPath([[x + 0.5, y - 0.02], [x + 1.02, y + 0.5], [x + 0.5, y + 1.02], [x - 0.02, y + 0.5]])
      else {
        const [up, down, left, right] = [has(x, y - 1), has(x, y + 1), has(x - 1, y), has(x + 1, y)]
        const [tl, tr, br, bl] = [!up && !left, !up && !right, !down && !right, !down && !left]
        d += rectPath(x, y, 1, 1, 0.5, style === "classy" ? [tl, false, br, false] : [tl, tr, br, bl])
      }
    }
  }
  return d
}

/** (radius, rounded corners) of an eye's outer ring, the hole inside it, and its center. */
const EYES: Record<Exclude<EyeStyle, "sketch">, [number, Corners][]> = {
  square: [
    [0, ALL],
    [0, ALL],
    [0, ALL],
  ],
  rounded: [
    [2, ALL],
    [1.3, ALL],
    [0.9, ALL],
  ],
  circle: [
    [3.5, ALL],
    [2.5, ALL],
    [1.5, ALL],
  ],
  leaf: [
    [2.5, LEAF],
    [1.8, LEAF],
    [1.1, LEAF],
  ],
}

export function eyePath(x: number, y: number, style: EyeStyle) {
  if (style === "sketch") {
    const seed = x * 31 + y * 17
    return (
      polyPath(wobbly(boxPoints(x, y, 7, 7, 0.05), seed, 0.1)) +
      polyPath(wobbly(boxPoints(x + 1, y + 1, 5, 5, 0.05), seed + 1, 0.08).reverse()) +
      polyPath(wobbly(boxPoints(x + 2, y + 2, 3, 3, 0.05), seed + 2, 0.1))
    )
  }
  const [[outer, oc], [hole, hc], [center, cc]] = EYES[style]
  return rectPath(x, y, 7, 7, outer, oc) + rectPath(x + 1, y + 1, 5, 5, hole, hc, true) + rectPath(x + 2, y + 2, 3, 3, center, cc)
}

// ---------------- Layout ----------------
export interface Layout {
  x: number
  y: number
  side: number
  /** The background's corner radius (0 = square). */
  radius: number
  frame: string
}

/** The drawing's square viewport, background radius and frame for a code of n modules with margin m. */
export function layout(n: number, m: number, shape: BgShape, frame: Frame): Layout {
  const core = n - 2 * m
  let frameD = ""
  let reach = 0
  if (frame === "brackets") [frameD, reach] = brackets(n, m, core)
  let pad = reach ? Math.max(0, reach + 0.8 - m) : 0
  let radius = 0
  if (shape === "rounded") {
    radius = Math.max(2, n * 0.1)
    pad = Math.max(pad, radius * (1 - Math.SQRT1_2) + 0.5 - (m - reach))
  }
  return { x: -pad, y: -pad, side: n + 2 * pad, radius, frame: frameD }
}

/** Four corner brackets outside the code's finder patterns: [path, how far past the code they reach]. */
function brackets(n: number, m: number, core: number): [string, number] {
  const t = 0.6
  const g = Math.max(1.5, Math.min(m * 0.5, 2.5))
  const arm = Math.max(3, core * 0.2)
  let d = ""
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const cx = sx < 0 ? m - g : n - m + g
      const cy = sy < 0 ? m - g : n - m + g
      const hx = sx < 0 ? cx - t / 2 : cx + t / 2 - arm
      const vy = sy < 0 ? cy - t / 2 : cy + t / 2 - arm
      d += rectPath(hx, cy - t / 2, arm, t, t / 2, ALL) + rectPath(cx - t / 2, vy, t, arm, t / 2, ALL)
    }
  return [d, g + t / 2]
}

/** The logo's box (x, y, w, h) for a code of n modules: same area as a square one, up to 4:1. */
export function logoBox(n: number, m: number, ratio: number, aspect: number): [number, number, number, number] {
  const side = (n - 2 * m) * ratio
  const stretch = Math.sqrt(Math.min(Math.max(aspect, 1 / LOGO_MAX_ASPECT), LOGO_MAX_ASPECT))
  const [w, h] = [side * stretch, side / stretch]
  return [(n - w) / 2, (n - h) / 2, w, h]
}

/** Icon of a background shape, drawn in a 7×7 box. */
export const shapeIcon = (shape: BgShape) => rectPath(0, 0, 7, 7, shape === "rounded" ? 1.8 : 0, ALL)
