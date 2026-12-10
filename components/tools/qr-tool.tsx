"use client"

import { useEffect, useId, useMemo, useState } from "react"
import { Ban, ExternalLink, ImageIcon, Link2, Pencil, QrCode, RotateCcw, Scissors, TriangleAlert, Type, X } from "lucide-react"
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
import {
  ALL,
  eyePath,
  layout,
  logoBox,
  modulesPath,
  rectPath,
  shapeIcon,
  type BgShape,
  type EyeStyle,
  type Frame,
  type ModuleStyle,
  type Point,
} from "@/lib/qr-shapes"

// ---------------- Types & defaults ----------------
type Mode = "qr" | "qr-short" | "short"
type Level = "L" | "M" | "Q" | "H"
type LogoSize = "small" | "medium" | "large"
type Center = "none" | "logo" | "text"

interface Options {
  size_range: [number, number]
  margin_range: [number, number]
  error_correction: Level[]
  module_styles: ModuleStyle[]
  eye_styles: EyeStyle[]
  background_shapes: BgShape[]
  frames: Frame[]
  max_text_length: number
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
  module_styles: ["square", "rounded", "dots", "classy", "diamond", "pixels", "vertical", "horizontal", "lines", "radial", "sketch"],
  eye_styles: ["square", "rounded", "circle", "leaf", "sketch"],
  background_shapes: ["square", "rounded"],
  frames: ["none", "brackets"],
  max_text_length: 20,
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
  frame: Frame
  center: Center
  text: string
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
  frame: "none",
  center: "none",
  text: "",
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

// ---------------- Shapes (geometry in lib/qr-shapes mirrors filer-api) ----------------
const MODULE_LABEL: Record<ModuleStyle, string> = {
  square: "Square",
  rounded: "Rounded",
  dots: "Dots",
  classy: "Classy",
  diamond: "Diamond",
  pixels: "Pixels",
  vertical: "Vertical",
  horizontal: "Horizontal",
  lines: "Lines",
  radial: "Radial",
  sketch: "Sketch",
}
const EYE_LABEL: Record<EyeStyle, string> = { square: "Square", rounded: "Rounded", circle: "Circle", leaf: "Leaf", sketch: "Sketch" }
const BG_LABEL: Record<BgShape, string> = { square: "Square", rounded: "Rounded" }
const FRAME_LABEL: Record<Frame, string> = { none: "None", brackets: "Brackets" }
const LOGO_LABEL: Record<LogoSize, string> = { small: "Small", medium: "Medium", large: "Large" }
/** Logo width as a share of the code's width. */
const LOGO_RATIO: Record<LogoSize, number> = { small: 0.16, medium: 0.22, large: 0.28 }

/** Text width as a share of the code's width; its height is capped at TEXT_MAX_HEIGHT (mirrors filer-api). */
const TEXT_RATIO: Record<LogoSize, number> = { small: 0.5, medium: 0.62, large: 0.75 }
const TEXT_MAX_HEIGHT = 0.3
const TEXT_ONE_LINE = 8
const TEXT_BOLD = 0.03 // share of the font size
const TEXT_HALO = 0.3 // modules

/** Longer text with spaces goes on two lines of similar length, as the server does. */
function textLines(text: string) {
  const words = text.split(" ")
  if (words.length < 2 || text.length <= TEXT_ONE_LINE) return [text]
  let best = 1
  const longest = (i: number) => Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length)
  for (let i = 2; i < words.length; i++) if (longest(i) < longest(best)) best = i
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")]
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
  frame: Frame
  logoUrl: string | null
  logoAspect: number
  text: string
  logoSize: LogoSize
}

/** Decorative QR-style pattern in the chosen colors, shapes and logo — the real code is drawn on the server. */
function StylePreview({ fg, bg, margin, size, moduleStyle, eyeStyle, bgShape, frame, logoUrl, logoAspect, text, logoSize }: PreviewProps) {
  const pattern = useMemo(() => {
    const finder = (x: number, y: number) => EYE_SPOTS.some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7)
    const cells: Point[] = []
    let seed = 7
    for (let y = 0; y < GRID; y++)
      for (let x = 0; x < GRID; x++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff
        if (!finder(x, y) && seed % 100 < 48) cells.push([x, y])
      }
    return cells
  }, [])

  const n = GRID + margin * 2
  const transparent = bg === "transparent"
  const shape = transparent && bgShape === "rounded" ? "square" : bgShape
  const lay = useMemo(() => layout(n, margin, shape, frame), [n, margin, shape, frame])
  const box = useMemo(() => (logoUrl ? logoBox(n, margin, LOGO_RATIO[logoSize], logoAspect) : null), [logoUrl, n, margin, logoSize, logoAspect])
  const maskId = "qr-text-" + useId().replace(/[^a-zA-Z0-9]/g, "")

  const d = useMemo(() => {
    let cells = pattern.map(([x, y]): Point => [x + margin, y + margin])
    if (box) {
      const [bx, by, bw, bh] = box
      cells = cells.filter(([x, y]) => !(x + 1 > bx - 0.5 && x < bx + bw + 0.5 && y + 1 > by - 0.5 && y < by + bh + 0.5))
    }
    return (
      EYE_SPOTS.map(([x, y]) => eyePath(x + margin, y + margin, eyeStyle)).join("") +
      modulesPath(cells, moduleStyle, n) +
      lay.frame
    )
  }, [pattern, margin, box, lay, moduleStyle, eyeStyle, n])

  return (
    <div className="grid place-items-center aspect-square rounded-2xl p-4 ring-1 ring-inset ring-tint/10 bg-tint/[0.03]">
      <svg
        viewBox={`${lay.x} ${lay.y} ${lay.side} ${lay.side}`}
        className={`h-auto transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${transparent ? "bg-checker rounded-lg" : ""}`}
        style={{ width: `${previewWidth(size)}%` }}
        shapeRendering={
          moduleStyle === "square" && eyeStyle === "square" && shape === "square" && frame === "none" ? "crispEdges" : "geometricPrecision"
        }
        aria-hidden
      >
        {!transparent && <rect x={lay.x} y={lay.y} width={lay.side} height={lay.side} rx={lay.radius} fill={bg} />}
        {text ? (
          <TextArt text={text} n={n} core={GRID} ratio={TEXT_RATIO[logoSize]} fg={fg} maskId={maskId} view={lay}>
            {(mask) => <path d={d} fill={fg} mask={mask} />}
          </TextArt>
        ) : (
          <path d={d} fill={fg} />
        )}
        {box && <image href={logoUrl!} x={box[0]} y={box[1]} width={box[2]} height={box[3]} preserveAspectRatio="xMidYMid meet" />}
      </svg>
    </div>
  )
}

/**
 * Big bold text across the middle of the code, like the server draws it: an outline around the
 * letters is cut out of the pattern (passed to `children` as a mask), then the letters go on top.
 */
function TextArt({
  text,
  n,
  core,
  ratio,
  fg,
  maskId,
  view,
  children,
}: {
  text: string
  n: number
  core: number
  ratio: number
  fg: string
  maskId: string
  view: { x: number; y: number; side: number }
  children: (mask: string) => React.ReactNode
}) {
  const lines = textLines(text)
  const longest = Math.max(...lines.map((l) => l.length))
  // Bold sans letters are ~0.6em wide on average; lines sit 1.05em apart
  const fontSize = Math.min((core * ratio) / (longest * 0.6), (core * TEXT_MAX_HEIGHT) / (lines.length * 1.05))
  const bold = fontSize * TEXT_BOLD * 2
  const letters = (props: React.SVGProps<SVGTextElement>) => (
    <text
      x={n / 2}
      textAnchor="middle"
      fontSize={fontSize}
      fontWeight={800}
      strokeLinejoin="round"
      style={{ fontFamily: "system-ui, sans-serif" }}
      {...props}
    >
      {lines.map((line, i) => (
        <tspan key={i} x={n / 2} y={n / 2 + (i - (lines.length - 1) / 2) * fontSize * 1.05} dominantBaseline="central">
          {line}
        </tspan>
      ))}
    </text>
  )
  return (
    <>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={view.x} y={view.y} width={view.side} height={view.side}>
          <rect x={view.x} y={view.y} width={view.side} height={view.side} fill="#fff" />
          {letters({ fill: "#000", stroke: "#000", strokeWidth: bold + TEXT_HALO * 2 })}
        </mask>
      </defs>
      {children(`url(#${maskId})`)}
      {letters({ fill: fg, stroke: fg, strokeWidth: bold })}
    </>
  )
}

/** Small sample of a module style: a vertical pair, a horizontal pair, and one on its own. */
const MODULE_SAMPLE: Point[] = [
  [0, 0],
  [2, 0],
  [0, 1],
  [1, 1],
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

const moduleIcon = (style: ModuleStyle) => modulesPath(MODULE_SAMPLE, style, 3)
const eyeIcon = (style: EyeStyle) => eyePath(0, 0, style)
const frameIcon = (frame: Frame) => {
  // A small code in the middle; with brackets around it
  const code = rectPath(2, 2, 3, 3, 0.4, ALL)
  if (frame === "none") return code
  const t = 0.7
  return (
    code +
    rectPath(0, 0, 2.2, t, t / 2, ALL) + rectPath(0, 0, t, 2.2, t / 2, ALL) +
    rectPath(4.8, 0, 2.2, t, t / 2, ALL) + rectPath(7 - t, 0, t, 2.2, t / 2, ALL) +
    rectPath(0, 7 - t, 2.2, t, t / 2, ALL) + rectPath(0, 4.8, t, 2.2, t / 2, ALL) +
    rectPath(4.8, 7 - t, 2.2, t, t / 2, ALL) + rectPath(7 - t, 4.8, t, 2.2, t / 2, ALL)
  )
}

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
  // Width ÷ height of the logo, so the preview gives it the same box as the server
  const [logoAspect, setLogoAspect] = useState(1)
  useEffect(() => {
    if (!logoUrl) return
    const img = new Image()
    img.onload = () => setLogoAspect(img.naturalWidth / img.naturalHeight || 1)
    img.src = logoUrl
  }, [logoUrl])

  const set = <K extends keyof Config>(key: K, value: Config[K]) => setCfg((c) => ({ ...c, [key]: value }))

  useEffect(() => {
    const controller = new AbortController()
    getJson<Partial<Options>>("/qr/options", controller.signal)
      .then((o) => setOptions((d) => ({ ...d, ...o })))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const makesQr = cfg.mode !== "short"
  // What goes in the middle of the code, if anything
  const centerLogo = cfg.center === "logo" ? logo : null
  const centerText = cfg.center === "text" ? cfg.text.trim().replace(/\s+/g, " ") : ""
  const covered = !!centerLogo || !!centerText
  // A logo or text hides part of the code, so the server always uses the strongest error correction with one
  const level: Level = covered ? "H" : cfg.level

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
    const err = checkUrl(cfg.url, options.max_url_length) ?? (cfg.center === "logo" && !logo ? "Add a logo, or pick Nothing for the middle." : null)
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
      body.append("frame", cfg.frame)
      if (centerLogo) body.append("logo", centerLogo)
      else if (centerText) body.append("center_text", centerText)
      if (covered) body.append("logo_size", cfg.logoSize)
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
              frame={cfg.frame}
              logoUrl={centerLogo ? logoUrl : null}
              logoAspect={logoAspect}
              text={centerText}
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

            <Field label="Middle" hint="Optional">
              <Segmented<Center>
                value={cfg.center}
                onChange={(v) => set("center", v)}
                options={[
                  { value: "none", label: "Nothing", icon: Ban },
                  { value: "logo", label: "Logo", icon: ImageIcon },
                  { value: "text", label: "Text", icon: Type },
                ]}
              />
            </Field>
            {cfg.center === "logo" &&
              (logo && logoUrl ? (
                <div className="-mt-2 flex items-center gap-3 rounded-xl p-2.5 ring-1 ring-inset ring-tint/10 bg-tint/[0.03]">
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
                <div className="-mt-2">
                  <Dropzone compact accept={options.logo_formats} onFiles={(files) => pickLogo(files[0])} title="Add a logo to the middle" />
                </div>
              ))}
            {cfg.center === "text" && (
              <div className="-mt-2">
                <input
                  aria-label="Text in the middle"
                  value={cfg.text}
                  maxLength={options.max_text_length}
                  onChange={(e) => set("text", e.target.value)}
                  placeholder="e.g. SCAN ME"
                  className={`${inputClass} h-11`}
                />
                <p className="mt-1.5 text-xs text-fg-subtle">
                  Up to {options.max_text_length} characters, drawn big across the code. Two or more words split onto two lines.
                </p>
              </div>
            )}
            {covered && (
              <Field label={centerLogo ? "Logo size" : "Text size"}>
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
                  options={options.module_styles.filter((o) => o in MODULE_LABEL)}
                  label={MODULE_LABEL}
                  icon={moduleIcon}
                  viewBox="-0.5 -1 4 4"
                />
              </Field>
              <Field label="Corners">
                <ShapePicker<EyeStyle>
                  value={cfg.eyeStyle}
                  onChange={(v) => set("eyeStyle", v)}
                  options={options.eye_styles.filter((o) => o in EYE_LABEL)}
                  label={EYE_LABEL}
                  icon={eyeIcon}
                  viewBox="-0.5 -0.5 8 8"
                />
              </Field>
              <Field label="Background shape">
                <ShapePicker<BgShape>
                  value={cfg.bgShape}
                  onChange={(v) => set("bgShape", v)}
                  options={options.background_shapes.filter((o) => o in BG_LABEL)}
                  label={BG_LABEL}
                  icon={shapeIcon}
                  viewBox="-0.5 -0.5 8 8"
                />
              </Field>
              <Field label="Frame">
                <ShapePicker<Frame>
                  value={cfg.frame}
                  onChange={(v) => set("frame", v)}
                  options={options.frames.filter((o) => o in FRAME_LABEL)}
                  label={FRAME_LABEL}
                  icon={frameIcon}
                  viewBox="-0.5 -0.5 8 8"
                />
              </Field>
            </div>
            {cfg.bg === "transparent" && cfg.bgShape === "rounded" && (
              <p className="-mt-3 text-xs text-fg-subtle">Pick a background color to see the rounded background.</p>
            )}
            {cfg.eyeStyle !== "square" && cfg.eyeStyle !== "sketch" && (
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

            <Field label="Error correction" hint={covered ? `H · always used with ${centerLogo ? "a logo" : "text"}` : LEVEL_HINT[level]}>
              <Segmented<Level>
                value={level}
                onChange={(v) => set("level", v)}
                options={options.error_correction.map((l) => ({ value: l, label: l }))}
                disabled={covered}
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
