"use client"

import { useEffect, useMemo, useState } from "react"
import { ExternalLink, Link2, Pencil, QrCode, RotateCcw, Scissors, TriangleAlert, X } from "lucide-react"
import TaskView from "@/components/task-view"
import DownloadButton, { DownloadIconButton } from "@/components/download-button"
import FileBadge from "@/components/file-badge"
import Dropzone from "@/components/dropzone"
import {
  ColorField,
  CopyButton,
  Field,
  InlineError,
  PrimaryButton,
  SecondaryButton,
  Segmented,
  Slider,
  inputClass,
} from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { API_URL, getJson, postForm } from "@/lib/api"
import { formatSize, getExtension } from "@/lib/files"

// ---------------- Types & defaults ----------------
type Mode = "qr" | "qr-short" | "short"
type Level = "L" | "M" | "Q" | "H"
type ModuleStyle = "square" | "rounded" | "dots" | "classy" | "diamond" | "pixels" | "vertical" | "horizontal"
type EyeStyle = "square" | "rounded" | "circle" | "leaf"
type LogoSize = "small" | "medium" | "large"
type BgShape = "square" | "rounded" | "circle"

interface Options {
  size_range: [number, number]
  margin_range: [number, number]
  error_correction: Level[]
  module_styles: ModuleStyle[]
  eye_styles: EyeStyle[]
  background_shapes: BgShape[]
  logo_sizes: LogoSize[]
  logo_formats: string[]
  max_logo_mb: number
  max_url_length: number
}

// Used until /qr/options loads (mirrors filer-api)
const DEFAULT_OPTIONS: Options = {
  size_range: [128, 2048],
  margin_range: [0, 10],
  error_correction: ["L", "M", "Q", "H"],
  module_styles: ["square", "rounded", "dots", "classy", "diamond", "pixels", "vertical", "horizontal"],
  eye_styles: ["square", "rounded", "circle", "leaf"],
  background_shapes: ["square", "rounded", "circle"],
  logo_sizes: ["small", "medium", "large"],
  logo_formats: ["bmp", "gif", "jpeg", "jpg", "png", "webp"],
  max_logo_mb: 5,
  max_url_length: 2048,
}

const SIZE_PRESETS = [256, 512, 1024, 2048]

/** What each size suits, shown next to the size picker. */
function sizeUse(size: number) {
  if (size <= 256) return "Small · web & email"
  if (size <= 512) return "Medium · screens & slides"
  if (size <= 1024) return "Large · print"
  return "Extra large · posters & banners"
}

/** Preview width (% of its box) for a size, so picking a size visibly changes the preview. */
function previewWidth(size: number) {
  const [min, max] = [256, 2048]
  const t = Math.log2(Math.min(Math.max(size, min), max) / min) / Math.log2(max / min)
  return 40 + 60 * t // 256px → 40%, 2048px → 100%
}

const LEVEL_HINT: Record<Level, string> = {
  L: "Smallest code · ~7% damage tolerance",
  M: "Balanced · ~15% damage tolerance",
  Q: "Sturdier · ~25% damage tolerance",
  H: "Most robust · ~30% damage tolerance",
}

interface Config {
  mode: Mode
  url: string
  size: number
  margin: number
  level: Level
  fg: string
  bg: string
  moduleStyle: ModuleStyle
  eyeStyle: EyeStyle
  bgShape: BgShape
  logoSize: LogoSize
}

const DEFAULT_CONFIG: Config = {
  mode: "qr",
  url: "",
  size: 512,
  margin: 4,
  level: "M",
  fg: "#000000",
  bg: "#ffffff",
  moduleStyle: "square",
  eyeStyle: "square",
  bgShape: "square",
  logoSize: "medium",
}

interface QrFile {
  index: number
  name: string
  size: number
  download_url: string
}

type Result =
  | {
      kind: "qr"
      job_id: string
      url: string
      short_url: string | null
      encoded_url: string
      warning: string | null
      download_url: string
      files: QrFile[]
    }
  | { kind: "short"; url: string; short_url: string }

/** Mirrors the backend: adds https:// when missing, catches obvious typos before sending. */
function checkUrl(raw: string, maxLength: number): string | null {
  const url = raw.trim()
  if (!url) return "Paste a link to get started."
  if (url.length > maxLength) return `That link is too long (max ${maxLength} characters).`
  if (/\s/.test(url)) return "Links can't contain spaces."
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`)
    if (!["http:", "https:"].includes(parsed.protocol)) return "Only http:// and https:// links are supported."
    if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") return "That doesn't look like a valid link (e.g. example.com)."
  } catch {
    return "That doesn't look like a valid link (e.g. example.com)."
  }
  return null
}

// ---------------- Shapes (mirror filer-api's qr_service) ----------------
const MODULE_LABEL: Record<ModuleStyle, string> = {
  square: "Square",
  rounded: "Rounded",
  dots: "Dots",
  classy: "Classy",
  diamond: "Diamond",
  pixels: "Pixels",
  vertical: "Vertical",
  horizontal: "Horizontal",
}
const EYE_LABEL: Record<EyeStyle, string> = { square: "Square", rounded: "Rounded", circle: "Circle", leaf: "Leaf" }
const BG_LABEL: Record<BgShape, string> = { square: "Square", rounded: "Rounded", circle: "Circle" }
const LOGO_LABEL: Record<LogoSize, string> = { small: "Small", medium: "Medium", large: "Large" }
/** Logo width as a share of the code's width. */
const LOGO_RATIO: Record<LogoSize, number> = { small: 0.16, medium: 0.22, large: 0.28 }

/**
 * Extra room (pad) added around a code of n modules (margin included) so it sits fully inside
 * the background shape, and the shape's corner radius — both in modules.
 */
function backgroundLayout(n: number, margin: number, shape: BgShape): [number, number] {
  if (shape === "rounded") {
    const radius = Math.max(2, n * 0.1)
    return [Math.max(0, radius * (1 - Math.SQRT1_2) + 0.5 - margin), radius]
  }
  if (shape === "circle") {
    const diameter = (n - 2 * margin) * Math.SQRT2 + 2 * Math.max(margin / 2, 1)
    return [(diameter - n) / 2, diameter / 2]
  }
  return [0, 0]
}

type Corners = [boolean, boolean, boolean, boolean] // tl, tr, br, bl
const ALL: Corners = [true, true, true, true]
const LEAF: Corners = [true, false, true, false]

/** (radius, rounded corners) of an eye's outer ring, the hole inside it, and its center. */
const EYES: Record<EyeStyle, [number, Corners][]> = {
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

const f = (v: number) => +v.toFixed(3)

/** Rectangle subpath with the chosen corners rounded; holes run counter-clockwise. */
function rectPath(x: number, y: number, w: number, h: number, r: number, corners: Corners, hole = false) {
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

function runs(cells: boolean[]) {
  const out: [number, number][] = []
  for (let i = 0; i < cells.length; ) {
    if (!cells[i]) {
      i++
      continue
    }
    const start = i
    while (i < cells.length && cells[i]) i++
    out.push([start, i - start])
  }
  return out
}

/** Path for the modules in `on` (rows of booleans, finder patterns excluded) in the given style. */
function modulesPath(on: boolean[][], style: ModuleStyle) {
  const has = (x: number, y: number) => !!on[y]?.[x]
  let d = ""
  if (style === "square") {
    on.forEach((row, y) => runs(row).forEach(([x, len]) => (d += rectPath(x, y, len, 1, 0, ALL))))
  } else if (style === "vertical") {
    const cols = Math.max(...on.map((r) => r.length))
    for (let x = 0; x < cols; x++)
      runs(on.map((row) => !!row[x])).forEach(([y, len]) => (d += rectPath(x + 0.1, y + 0.05, 0.8, len - 0.1, 0.4, ALL)))
  } else if (style === "horizontal") {
    on.forEach((row, y) => runs(row).forEach(([x, len]) => (d += rectPath(x + 0.05, y + 0.1, len - 0.1, 0.8, 0.4, ALL))))
  } else {
    on.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (!dark) return
        if (style === "dots") d += rectPath(x + 0.08, y + 0.08, 0.84, 0.84, 0.42, ALL)
        else if (style === "pixels") d += rectPath(x + 0.1, y + 0.1, 0.8, 0.8, 0, ALL)
        else if (style === "diamond") d += `M${x + 0.5} ${y - 0.02}L${x + 1.02} ${y + 0.5}L${x + 0.5} ${y + 1.02}L${x - 0.02} ${y + 0.5}z`
        else {
          const up = has(x, y - 1),
            down = has(x, y + 1),
            left = has(x - 1, y),
            right = has(x + 1, y)
          const [tl, tr, br, bl] = [!up && !left, !up && !right, !down && !right, !down && !left]
          d += rectPath(x, y, 1, 1, 0.5, style === "classy" ? [tl, false, br, false] : [tl, tr, br, bl])
        }
      }),
    )
  }
  return d
}

function eyePath(x: number, y: number, style: EyeStyle) {
  const [[outer, oc], [hole, hc], [center, cc]] = EYES[style]
  return rectPath(x, y, 7, 7, outer, oc) + rectPath(x + 1, y + 1, 5, 5, hole, hc, true) + rectPath(x + 2, y + 2, 3, 3, center, cc)
}

// ---------------- Preview helpers ----------------
const GRID = 25
const EYE_SPOTS = [
  [0, 0],
  [GRID - 7, 0],
  [0, GRID - 7],
]

interface PreviewProps {
  fg: string
  bg: string
  margin: number
  size: number
  moduleStyle: ModuleStyle
  eyeStyle: EyeStyle
  bgShape: BgShape
  logoUrl: string | null
  logoSize: LogoSize
}

/** Decorative QR-style pattern in the chosen colors, shapes and logo — the real code is drawn on the server. */
function StylePreview({ fg, bg, margin, size, moduleStyle, eyeStyle, bgShape, logoUrl, logoSize }: PreviewProps) {
  const pattern = useMemo(() => {
    const finder = (x: number, y: number) => EYE_SPOTS.some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7)
    const rows: boolean[][] = []
    let seed = 7
    for (let y = 0; y < GRID; y++) {
      const row: boolean[] = []
      for (let x = 0; x < GRID; x++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff
        row.push(!finder(x, y) && seed % 100 < 48)
      }
      rows.push(row)
    }
    return rows
  }, [])

  const logoSide = GRID * LOGO_RATIO[logoSize]
  const logoStart = (GRID - logoSide) / 2

  const d = useMemo(() => {
    const [lo, hi] = [logoStart - 0.5, logoStart + logoSide + 0.5]
    const on = logoUrl
      ? pattern.map((row, y) => row.map((dark, x) => dark && !(x + 1 > lo && x < hi && y + 1 > lo && y < hi)))
      : pattern
    return EYE_SPOTS.map(([x, y]) => eyePath(x, y, eyeStyle)).join("") + modulesPath(on, moduleStyle)
  }, [pattern, moduleStyle, eyeStyle, logoUrl, logoStart, logoSide])

  const transparent = bg === "transparent"
  const shape = transparent ? "square" : bgShape
  const [pad, radius] = backgroundLayout(GRID + margin * 2, margin, shape)
  const start = -margin - pad
  const total = GRID + (margin + pad) * 2

  return (
    <div className="grid place-items-center aspect-square rounded-2xl p-4 ring-1 ring-inset ring-tint/10 bg-tint/[0.03]">
      <svg
        viewBox={`${start} ${start} ${total} ${total}`}
        className={`h-auto transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${transparent ? "bg-checker rounded-lg" : ""}`}
        style={{ width: `${previewWidth(size)}%` }}
        shapeRendering={moduleStyle === "square" && eyeStyle === "square" && shape === "square" ? "crispEdges" : "geometricPrecision"}
        aria-hidden
      >
        {!transparent &&
          (shape === "circle" ? (
            <circle cx={GRID / 2} cy={GRID / 2} r={total / 2} fill={bg} />
          ) : (
            <rect x={start} y={start} width={total} height={total} rx={radius} fill={bg} />
          ))}
        <path d={d} fill={fg} />
        {logoUrl && (
          <image href={logoUrl} x={logoStart} y={logoStart} width={logoSide} height={logoSide} preserveAspectRatio="xMidYMid meet" />
        )}
      </svg>
    </div>
  )
}

/** Small sample of a module style: a vertical pair, a horizontal pair, and one on its own. */
const MODULE_SAMPLE = [
  [true, false, true],
  [true, true, false],
]

function ShapePicker<T extends string>({
  value,
  onChange,
  options,
  label,
  icon,
  viewBox,
  disabled = false,
}: {
  value: T
  onChange: (v: T) => void
  options: T[]
  label: Record<T, string>
  icon: (v: T) => string
  viewBox: string
  disabled?: boolean
}) {
  return (
    <div role="radiogroup" aria-disabled={disabled} className={`grid grid-cols-4 gap-2 ${disabled ? "opacity-50" : ""}`}>
      {options.map((o) => {
        const active = o === value
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o)}
            className={`flex flex-col items-center gap-1.5 rounded-xl py-2.5 ring-1 ring-inset transition-colors disabled:cursor-not-allowed ${
              active ? "bg-violet-500/15 ring-violet-400/60" : "bg-tint/[0.03] ring-tint/10 hover:bg-tint/[0.06]"
            }`}
          >
            <svg viewBox={viewBox} className={`w-7 h-7 ${active ? "text-violet-600 dark:text-brand" : "text-fg-3"}`} aria-hidden>
              <path d={icon(o)} fill="currentColor" />
            </svg>
            <span className={`text-[11px] ${active ? "font-semibold text-fg" : "text-fg-subtle"}`}>{label[o]}</span>
          </button>
        )
      })}
    </div>
  )
}

const moduleIcon = (style: ModuleStyle) => modulesPath(MODULE_SAMPLE, style)
const eyeIcon = (style: EyeStyle) => eyePath(0, 0, style)
const bgIcon = (shape: BgShape) => rectPath(0, 0, 7, 7, { square: 0, rounded: 1.8, circle: 3.5 }[shape], ALL)

function LinkRow({ label, href, accent = false }: { label: string; href: string; accent?: boolean }) {
  return (
    <div
      className={`space-y-1.5 rounded-xl p-3 ring-1 ring-inset ${
        accent ? "bg-violet-500/[0.08] ring-violet-400/30" : "bg-tint/[0.03] ring-tint/[0.07]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-fg-subtle">{label}</span>
        <div className="flex items-center gap-1.5">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title="Open link"
            aria-label={`Open ${label.toLowerCase()}`}
            className="grid place-items-center w-7 h-7 rounded-md text-fg-muted hover:text-fg hover:bg-tint/10 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <CopyButton text={href} />
        </div>
      </div>
      <p className={`break-all font-mono text-sm ${accent ? "text-violet-100" : "text-fg-3"}`}>{href}</p>
    </div>
  )
}

// ---------------- Component ----------------
export default function QrTool() {
  const task = useTask<Result>()
  const [cfg, setCfg] = useState<Config>(DEFAULT_CONFIG)
  const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS)
  const [formError, setFormError] = useState<string | null>(null)
  // Real pixel size of the generated PNG, read from the image itself
  const [pngSize, setPngSize] = useState<number | null>(null)
  // Optional logo for the middle of the code, and a preview URL for it
  const [logo, setLogo] = useState<File | null>(null)
  const logoUrl = useMemo(() => (logo ? URL.createObjectURL(logo) : null), [logo])
  useEffect(() => () => void (logoUrl && URL.revokeObjectURL(logoUrl)), [logoUrl])

  const set = <K extends keyof Config>(key: K, value: Config[K]) => setCfg((c) => ({ ...c, [key]: value }))

  useEffect(() => {
    const controller = new AbortController()
    getJson<Partial<Options>>("/qr/options", controller.signal)
      .then((o) => setOptions((d) => ({ ...d, ...o })))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const makesQr = cfg.mode !== "short"
  // A logo hides part of the code, so the server always uses the strongest error correction with one
  const level: Level = logo ? "H" : cfg.level

  const pickLogo = (file: File | undefined) => {
    if (!file) return
    const ext = getExtension(file.name)
    if (!options.logo_formats.includes(ext)) {
      setFormError(`Logos can be ${options.logo_formats.map((e) => e.toUpperCase()).join(", ")}.`)
      return
    }
    if (file.size > options.max_logo_mb * 1024 * 1024) {
      setFormError(`${file.name} is ${formatSize(file.size)} — logos can be up to ${options.max_logo_mb} MB.`)
      return
    }
    setFormError(null)
    setLogo(file)
  }

  const submit = () => {
    const err = checkUrl(cfg.url, options.max_url_length)
    setFormError(err)
    if (err) return
    setPngSize(null)

    task.run(async (ctx): Promise<Result> => {
      const body = new FormData()
      body.append("url", cfg.url.trim())

      if (cfg.mode === "short") {
        const data = await postForm<{ url: string; short_url: string }>("/shorten", body, ctx, "Couldn't shorten the link")
        return { kind: "short", ...data }
      }

      body.append("shorten", String(cfg.mode === "qr-short"))
      body.append("size", String(cfg.size))
      body.append("margin", String(cfg.margin))
      body.append("error_correction", level)
      body.append("foreground_color", cfg.fg)
      body.append("background_color", cfg.bg)
      body.append("module_style", cfg.moduleStyle)
      body.append("eye_style", cfg.eyeStyle)
      body.append("background_shape", cfg.bgShape)
      if (logo) {
        body.append("logo", logo)
        body.append("logo_size", cfg.logoSize)
      }
      const data = await postForm<Omit<Extract<Result, { kind: "qr" }>, "kind">>("/qr", body, ctx, "Couldn't create the QR code")
      return { kind: "qr", ...data }
    })
  }

  const startOver = () => {
    task.reset()
    setCfg(DEFAULT_CONFIG)
    setLogo(null)
    setFormError(null)
  }

  // ---------- Status / result ----------
  if (task.status !== "idle") {
    const result = task.result
    const busyTitle = cfg.mode === "short" ? "Shortening your link" : "Creating your QR code"

    return (
      <TaskView
        tool="qr"
        status={task.status}
        progress={task.progress}
        error={task.error}
        onRetry={task.reset}
        title={{
          uploading: busyTitle,
          processing: busyTitle,
          finished: result?.kind === "short" ? "Your short link is ready" : "Your QR code is ready",
        }}
        summary={
          task.status !== "finished" && (
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-tint/[0.04] ring-1 ring-inset ring-tint/10">
              <div className="grid place-items-center w-10 h-10 shrink-0 rounded-xl bg-violet-500/15 ring-1 ring-inset ring-violet-400/30">
                {makesQr ? <QrCode className="w-5 h-5 text-violet-200" /> : <Scissors className="w-5 h-5 text-violet-200" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate font-mono">{cfg.url.trim()}</p>
                <p className="text-xs text-fg-subtle">
                  {cfg.mode === "qr" ? "QR code" : cfg.mode === "qr-short" ? "Short link + QR code" : "Short link"}
                </p>
              </div>
            </div>
          )
        }
      >
        {result?.kind === "short" && (
          <div className="space-y-4">
            <LinkRow label="Short link" href={result.short_url} accent />
            <LinkRow label="Original" href={result.url} />
            <div className="grid grid-cols-2 gap-2">
              <SecondaryButton
                onClick={() => {
                  task.reset()
                  set("mode", "qr-short")
                }}
                icon={QrCode}
              >
                Make a QR code
              </SecondaryButton>
              <SecondaryButton onClick={startOver} icon={RotateCcw}>
                Start over
              </SecondaryButton>
            </div>
          </div>
        )}

        {result?.kind === "qr" && (
          <div className="grid gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="space-y-3">
              <div
                className={`animate-pop-in rounded-2xl p-3 ring-1 ring-inset ring-tint/10 ${
                  cfg.bg === "transparent" ? "bg-checker" : "bg-tint/[0.03]"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${API_URL}${result.files[0].download_url}`}
                  alt={`QR code for ${result.encoded_url}`}
                  className="w-full h-auto rounded-lg [image-rendering:pixelated]"
                  onLoad={(e) => setPngSize(e.currentTarget.naturalWidth)}
                />
              </div>
              <div className="text-center space-y-0.5">
                <p className="text-xs font-mono text-fg-3">
                  PNG: {pngSize ?? cfg.size}×{pngSize ?? cfg.size}px
                </p>
                <p className="text-[11px] text-fg-subtle">
                  Shown scaled to fit · point your phone camera at it to test
                </p>
              </div>
            </div>

            <div className="space-y-4 min-w-0">
              {result.short_url && <LinkRow label="Short link" href={result.short_url} accent />}
              <LinkRow label={result.short_url ? "Original" : "Opens"} href={result.url} />

              {result.warning && (
                <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm text-amber-200 bg-amber-500/10 ring-1 ring-inset ring-amber-400/20">
                  <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{result.warning}</span>
                </div>
              )}

              <ul className="space-y-1.5">
                {result.files.map((f) => (
                  <li key={f.index} className="flex items-center gap-3 px-2.5 py-1.5 rounded-xl bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.07]">
                    <FileBadge ext={getExtension(f.name)} size="sm" />
                    <span className="flex-1 truncate text-sm font-mono text-fg-3">{f.name}</span>
                    <span className="text-xs text-fg-subtle">
                      {f.name.endsWith(".png") ? `${cfg.size}px · ` : "Scalable · "}
                      {formatSize(f.size)}
                    </span>
                    <DownloadIconButton path={f.download_url} fileName={f.name} />
                  </li>
                ))}
              </ul>

              <DownloadButton path={result.download_url} fileName="qr-code.png" label="Download PNG" />
              <div className="grid grid-cols-2 gap-2">
                <SecondaryButton onClick={task.reset} icon={Pencil}>
                  Edit
                </SecondaryButton>
                <SecondaryButton onClick={startOver} icon={RotateCcw}>
                  New link
                </SecondaryButton>
              </div>
            </div>
          </div>
        )}
      </TaskView>
    )
  }

  // ---------- Form ----------
  return (
    <div className={`grid gap-6 ${makesQr ? "md:grid-cols-[minmax(0,1fr)_220px]" : ""}`}>
      {makesQr && (
        <aside className="order-1 space-y-3 md:order-2">
          <div className="md:sticky md:top-6 space-y-3 max-w-[220px] mx-auto md:max-w-none">
            <span className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Style preview</span>
            <StylePreview
              fg={cfg.fg}
              bg={cfg.bg}
              margin={cfg.margin}
              size={cfg.size}
              moduleStyle={cfg.moduleStyle}
              eyeStyle={cfg.eyeStyle}
              bgShape={cfg.bgShape}
              logoUrl={logoUrl}
              logoSize={cfg.logoSize}
            />
            <p className="text-center text-xs font-mono text-fg-muted">
              {cfg.size}×{cfg.size}px
            </p>
            <p className="text-[11px] text-center text-fg-faint">Shows your colors, shape and margin — the real code is generated on the server.</p>
          </div>
        </aside>
      )}

      <div className="order-2 space-y-5 md:order-1">
        <Field label="Link" htmlFor="qr-url">
          <div className="relative">
            <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input
              id="qr-url"
              type="url"
              inputMode="url"
              autoComplete="url"
              value={cfg.url}
              maxLength={options.max_url_length}
              onChange={(e) => {
                set("url", e.target.value)
                setFormError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit()
              }}
              placeholder="https://example.com/your/link"
              className={`${inputClass} h-12 pl-9 font-mono`}
            />
          </div>
        </Field>

        <Field label="Create">
          <Segmented<Mode>
            value={cfg.mode}
            onChange={(v) => set("mode", v)}
            options={[
              { value: "qr", label: "QR code", icon: QrCode },
              { value: "qr-short", label: "QR + short", icon: Link2 },
              { value: "short", label: "Short link", icon: Scissors },
            ]}
          />
        </Field>
        <p className="-mt-3 text-xs text-fg-subtle">
          {cfg.mode === "qr"
            ? "The QR code opens your link exactly as entered."
            : cfg.mode === "qr-short"
              ? "Your link is shortened first, so the QR code is simpler and easier to scan."
              : "Get a short TinyURL link, no QR code."}
        </p>

        {makesQr && (
          <div key="qr-fields" className="space-y-5 animate-fade-up">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="QR color">
                <ColorField value={cfg.fg} onChange={(v) => set("fg", v)} />
              </Field>
              <Field label="Background">
                <ColorField value={cfg.bg} onChange={(v) => set("bg", v)} allowTransparent />
              </Field>
            </div>

            <Field label="Logo" hint="Optional">
              {logo && logoUrl ? (
                <div className="flex items-center gap-3 rounded-xl p-2.5 ring-1 ring-inset ring-tint/10 bg-tint/[0.03]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
                  <img src={logoUrl} alt="" className="w-10 h-10 shrink-0 rounded-lg object-contain bg-checker" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg-2">{logo.name}</p>
                    <p className="text-xs text-fg-subtle">{formatSize(logo.size)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLogo(null)}
                    aria-label="Remove logo"
                    title="Remove logo"
                    className="grid place-items-center w-8 h-8 rounded-lg text-fg-muted hover:text-fg hover:bg-tint/10 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <Dropzone compact accept={options.logo_formats} onFiles={(files) => pickLogo(files[0])} title="Add a logo to the middle" />
              )}
            </Field>
            {logo && (
              <Field label="Logo size">
                <Segmented<LogoSize>
                  value={cfg.logoSize}
                  onChange={(v) => set("logoSize", v)}
                  options={options.logo_sizes.map((s) => ({ value: s, label: LOGO_LABEL[s] }))}
                />
              </Field>
            )}

            <div className="space-y-5">
              <Field label="Pattern">
                <ShapePicker<ModuleStyle>
                  value={cfg.moduleStyle}
                  onChange={(v) => set("moduleStyle", v)}
                  options={options.module_styles}
                  label={MODULE_LABEL}
                  icon={moduleIcon}
                  viewBox="-0.5 -1 4 4"
                />
              </Field>
              <Field label="Corners">
                <ShapePicker<EyeStyle>
                  value={cfg.eyeStyle}
                  onChange={(v) => set("eyeStyle", v)}
                  options={options.eye_styles}
                  label={EYE_LABEL}
                  icon={eyeIcon}
                  viewBox="-0.5 -0.5 8 8"
                />
              </Field>
              <Field label="Background shape">
                <ShapePicker<BgShape>
                  value={cfg.bgShape}
                  onChange={(v) => set("bgShape", v)}
                  options={options.background_shapes}
                  label={BG_LABEL}
                  icon={bgIcon}
                  viewBox="-0.5 -0.5 8 8"
                  disabled={cfg.bg === "transparent"}
                />
              </Field>
            </div>
            {cfg.bg === "transparent" && (
              <p className="-mt-3 text-xs text-fg-subtle">Pick a background color to give the background a shape.</p>
            )}
            {cfg.eyeStyle !== "square" && (
              <p className="-mt-3 text-xs text-fg-subtle">
                Phone cameras read curved corners fine, but a few older scanner apps don&apos;t — test it before you print.
              </p>
            )}

            <Field label="Size" hint={`${cfg.size}×${cfg.size}px · ${sizeUse(cfg.size)}`}>
              <Segmented<string>
                value={String(cfg.size)}
                onChange={(v) => set("size", Number(v))}
                options={SIZE_PRESETS.filter((s) => s >= options.size_range[0] && s <= options.size_range[1]).map((s) => ({
                  value: String(s),
                  label: `${s}`,
                }))}
              />
            </Field>

            <Field label="Margin" htmlFor="qr-margin" hint={`${cfg.margin} module${cfg.margin === 1 ? "" : "s"}`}>
              <Slider id="qr-margin" value={cfg.margin} onChange={(v) => set("margin", v)} min={options.margin_range[0]} max={options.margin_range[1]} />
            </Field>

            <Field label="Error correction" hint={logo ? "H · always used with a logo" : LEVEL_HINT[level]}>
              <Segmented<Level>
                value={level}
                onChange={(v) => set("level", v)}
                options={options.error_correction.map((l) => ({ value: l, label: l }))}
                disabled={!!logo}
              />
            </Field>
          </div>
        )}

        {formError && <InlineError>{formError}</InlineError>}

        <PrimaryButton onClick={submit} icon={cfg.mode === "short" ? Scissors : QrCode}>
          {cfg.mode === "qr" ? "Generate QR code" : cfg.mode === "qr-short" ? "Shorten & generate QR code" : "Shorten link"}
        </PrimaryButton>
      </div>
    </div>
  )
}
