/** Color math shared by the color picker and gradient generator. Mirrors services/color_service.py. */

export interface Rgba {
  r: number
  g: number
  b: number
  /** 0–1 */
  a: number
}

export interface Hsva {
  /** 0–360 */
  h: number
  /** 0–100 */
  s: number
  /** 0–100 */
  v: number
  /** 0–1 */
  a: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Rounds and drops trailing zeros: 24.50 → "24.5", 100.0 → "100". */
export function num(v: number, digits = 1) {
  const s = v.toFixed(digits).replace(/\.?0+$/, "")
  return s === "-0" || s === "" ? "0" : s
}

export function hsvToRgb({ h, s, v, a }: Hsva): Rgba {
  const S = s / 100
  const V = v / 100
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((V - V * S * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
  }
  return { r: f(5), g: f(3), b: f(1), a }
}

export function rgbToHsv({ r, g, b, a }: Rgba, keepHue = 0): Hsva {
  const R = r / 255
  const G = g / 255
  const B = b / 255
  const max = Math.max(R, G, B)
  const d = max - Math.min(R, G, B)
  let h = keepHue
  if (d) {
    if (max === R) h = 60 * (((G - B) / d + 6) % 6)
    else if (max === G) h = 60 * ((B - R) / d + 2)
    else h = 60 * ((R - G) / d + 4)
  }
  return { h, s: max ? (d / max) * 100 : 0, v: max * 100, a }
}

export function rgbToHsl({ r, g, b }: Rgba) {
  const R = r / 255
  const G = g / 255
  const B = b / 255
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  const { h } = rgbToHsv({ r, g, b, a: 1 })
  return { h, s: s * 100, l: l * 100 }
}

export function hslToRgb(h: number, s: number, l: number, a = 1): Rgba {
  const S = s / 100
  const L = l / 100
  const k = (n: number) => (n + h / 30) % 12
  const c = S * Math.min(L, 1 - L)
  const f = (n: number) => Math.round((L - c * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255)
  return { r: f(0), g: f(8), b: f(4), a }
}

const hex2 = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")

export function toHex({ r, g, b }: Rgba) {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`
}

export function toHex8(c: Rgba) {
  return toHex(c) + hex2(c.a * 255)
}

/** The CSS forms shown in the picker, matching /color/convert. */
export function cssStrings(c: Rgba) {
  const a = Math.round(c.a * 1000) / 1000
  const alpha = a < 1 ? ` / ${num(a * 100)}%` : ""
  const hsl = rgbToHsl(c)
  const hsv = rgbToHsv(c)
  return {
    hex: a < 1 ? toHex8(c) : toHex(c),
    rgb: `rgb(${Math.round(c.r)} ${Math.round(c.g)} ${Math.round(c.b)}${alpha})`,
    hsl: `hsl(${num(hsl.h % 360)} ${num(hsl.s)}% ${num(hsl.l)}%${alpha})`,
    hsv: `hsv(${num(hsv.h % 360)}, ${num(hsv.s)}%, ${num(hsv.v)}%${a < 1 ? `, ${num(a, 3)}` : ""})`,
  }
}

/** Shortest exact CSS for a gradient stop, as the server writes it. */
export function stopCss(c: Rgba) {
  return c.a >= 1 ? toHex(c) : `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${num(c.a, 3)})`
}

const FUNC = /^(rgba?|hsla?|hs[vb]a?)\((.*)\)$/

function channel(raw: string, max: number) {
  const pct = raw.endsWith("%")
  const n = Number(pct ? raw.slice(0, -1) : raw)
  if (!Number.isFinite(n)) return null
  return clamp(pct ? (n / 100) * max : n, 0, max)
}

function alphaOf(raw: string | undefined) {
  if (raw === undefined) return 1
  const v = channel(raw, raw.endsWith("%") ? 100 : 1)
  if (v === null) return null
  return raw.endsWith("%") ? v / 100 : v
}

function hue(raw: string) {
  const n = Number(raw.replace(/deg$/, ""))
  return Number.isFinite(n) ? ((n % 360) + 360) % 360 : null
}

/**
 * Parses #rgb, #rgba, #rrggbb, #rrggbbaa (with or without #), rgb()/rgba(),
 * hsl()/hsla(), hsv()/hsb(), "255, 102, 0" and "transparent". Named colors
 * are left to the browser (see parseAnyColor).
 */
export function parseColor(value: string): Rgba | null {
  const v = value.trim().toLowerCase()
  if (!v) return null
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 }
  const hex = v.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)
  if (hex) {
    let h = hex[1]
    if (h.length <= 4) h = [...h].map((c) => c + c).join("")
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 }
  }
  const m = v.match(FUNC)
  const kind = m ? m[1].replace(/a$/, "") : "rgb"
  const body = m ? m[2] : v
  const [main, slashAlpha] = body.split("/")
  const parts = main.split(/[\s,]+/).filter(Boolean)
  const legacyAlpha = parts.length === 4 && slashAlpha === undefined
  if (parts.length !== 3 && !legacyAlpha) return null
  if (!m && !/^[\d.\s,%]+$/.test(body)) return null
  const a = alphaOf((slashAlpha ?? parts[3])?.trim())
  if (a === null) return null
  if (kind === "rgb") {
    const [r, g, b] = parts.slice(0, 3).map((p) => channel(p, 255))
    return r === null || g === null || b === null ? null : { r: Math.round(r), g: Math.round(g), b: Math.round(b), a }
  }
  const h = hue(parts[0])
  const s = channel(parts[1].endsWith("%") ? parts[1] : `${parts[1]}%`, 100)
  const third = channel(parts[2].endsWith("%") ? parts[2] : `${parts[2]}%`, 100)
  if (h === null || s === null || third === null) return null
  return kind === "hsl" ? hslToRgb(h, s, third, a) : hsvToRgb({ h, s, v: third, a })
}

let probe: CanvasRenderingContext2D | null = null

/** parseColor, plus CSS color names (orange, rebeccapurple…) read through a canvas. */
export function parseAnyColor(value: string): Rgba | null {
  const parsed = parseColor(value)
  if (parsed || typeof document === "undefined" || !/^[a-z]+$/i.test(value.trim())) return parsed
  probe ??= document.createElement("canvas").getContext("2d")
  if (!probe) return null
  probe.fillStyle = "#010203"
  probe.fillStyle = value.trim()
  const out = probe.fillStyle
  if (out === "#010203" && value.trim().toLowerCase() !== "#010203") return null
  return parseColor(out)
}

/** WCAG relative luminance. */
export function luminance({ r, g, b }: Rgba) {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrast(a: Rgba, b: Rgba) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Black or white, whichever reads better on this color. */
export function readableOn(c: Rgba) {
  return contrast(c, { r: 0, g: 0, b: 0, a: 1 }) >= contrast(c, { r: 255, g: 255, b: 255, a: 1 }) ? "#000000" : "#ffffff"
}
