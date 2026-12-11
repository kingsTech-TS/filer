"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowRight, Laugh, RotateCcw } from "lucide-react"
import Dropzone from "@/components/dropzone"
import SelectedFile from "@/components/selected-file"
import TaskView from "@/components/task-view"
import DownloadButton from "@/components/download-button"
import JobImage from "@/components/job-image"
import { ColorField, Field, InlineError, PrimaryButton, SecondaryButton, Segmented, Slider, Switch, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { useObjectUrl } from "@/hooks/use-object-url"
import { postForm } from "@/lib/api"
import { formatSize, getExtension, validateFile } from "@/lib/files"
import { parseAnyColor, toHex } from "@/lib/color"
import { MEME_FONTS, type MemeFontId } from "@/lib/meme-fonts"

// Must match services/effects_service.py in filer-api, so the preview matches the download
const IMAGE_INPUTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif"]
const PREVIEWABLE = ["png", "jpg", "jpeg", "webp", "gif", "bmp"]
const SIZE_RANGE = [3, 20] as const
const MAX_TEXT = 200
const LINE_HEIGHT = 1.15
const STROKE = 0.08
const MARGIN = 0.03
const MAX_BLOCK = 0.3
/** Longest side the preview is drawn at; the layout is worked out at full size. */
const PREVIEW_MAX = 1200

type Style = "classic" | "caption"
type OutputFormat = "keep" | "jpg" | "png" | "webp"

interface MemeResponse {
  job_id: string
  download_name: string
  width: number
  height: number
  size: number
}

interface Block {
  lines: string[]
  size: number
}

interface Settings {
  top: string
  bottom: string
  style: Style
  font: (typeof MEME_FONTS)[number]
  size: number
  color: string
  outline: string
  uppercase: boolean
}

function effectiveFormat(choice: OutputFormat, ext: string) {
  if (choice !== "keep") return choice
  const e = ext === "jpeg" ? "jpg" : ext
  return ["jpg", "png", "webp"].includes(e) ? e : "png"
}

/** Greedy word wrap; null if one word is wider than the line. Same as _wrap() on the server. */
function wrap(measure: (t: string) => number, text: string, maxWidth: number, extra: number): string[] | null {
  const lines: string[] = []
  for (const paragraph of text.split("\n")) {
    let line = ""
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const trial = `${line} ${word}`.trim()
      if (measure(trial) + extra <= maxWidth) {
        line = trial
        continue
      }
      if (measure(word) + extra > maxWidth) return null
      lines.push(line)
      line = word
    }
    lines.push(line)
  }
  return lines.length ? lines : [""]
}

/** The biggest size (up to start) at which the text fits. Same as _fit() on the server. */
function fit(ctx: CanvasRenderingContext2D, s: Settings, text: string, width: number, maxHeight: number, start: number, stroke: boolean): Block {
  // Measured at 1000px and scaled, without kerning, exactly like the server
  ctx.font = `${s.font.weight} 1000px ${s.font.family}`
  ctx.fontKerning = "none"
  let size = start
  for (;;) {
    const scale = size / 1000
    const extra = stroke ? 2 * Math.round(size * STROKE) : 0
    const lines = wrap((t) => ctx.measureText(t).width * scale, text, width, extra)
    if (lines && lines.length * size * LINE_HEIGHT <= maxHeight) return { lines, size }
    if (size <= 8) return { lines: lines ?? [text], size }
    size = Math.max(8, Math.floor(size * 0.92))
  }
}

/** Draws the meme the way the server does, onto canvas, scaled to fit PREVIEW_MAX. */
function drawMeme(canvas: HTMLCanvasElement, img: HTMLImageElement, s: Settings) {
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const W = img.naturalWidth
  const H = img.naturalHeight
  const classic = s.style === "classic"
  const top = s.uppercase ? s.top.toUpperCase() : s.top
  const bottom = s.uppercase ? s.bottom.toUpperCase() : s.bottom
  const margin = Math.round(MARGIN * Math.min(W, H))
  const start = Math.max(8, Math.round((s.size / 100) * W))
  const blocks = [top, bottom].map((t) => (t ? fit(ctx, s, t, W - 2 * margin, MAX_BLOCK * H, start, classic) : null))
  const height = (b: Block | null) => (b ? b.lines.length * b.size * LINE_HEIGHT : 0)

  const bars = classic ? [0, 0] : blocks.map((b) => (b ? Math.round(height(b) + 2 * margin) : 0))
  const fullH = H + bars[0] + bars[1]
  const k = Math.min(1, PREVIEW_MAX / Math.max(W, fullH))
  canvas.width = Math.max(1, Math.round(W * k))
  canvas.height = Math.max(1, Math.round(fullH * k))
  ctx.setTransform(k, 0, 0, k, 0, 0)

  if (!classic) {
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, W, fullH)
  }
  ctx.drawImage(img, 0, bars[0], W, H)

  const yTop = margin
  const yBottom = classic ? H - margin - height(blocks[1]) : bars[0] + H + margin
  const fill = parseAnyColor(s.color) ? s.color : classic ? "#ffffff" : "#000000"
  const outline = parseAnyColor(s.outline) ? s.outline : "#000000"
  ctx.fontKerning = "none"
  ctx.textAlign = "center"
  // Pillow's "mm" anchor centers each line between the font's ascender and descender
  ctx.textBaseline = "alphabetic"
  ctx.lineJoin = "round"
  blocks.forEach((block, i) => {
    if (!block) return
    const y0 = i === 0 ? yTop : yBottom
    ctx.font = `${s.font.weight} ${block.size}px ${s.font.family}`
    const stroke = classic ? Math.round(block.size * STROKE) : 0
    const m = ctx.measureText("Hg")
    const shift = m.fontBoundingBoxAscent !== undefined ? (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 : block.size * 0.35
    block.lines.forEach((line, j) => {
      const cy = y0 + (j + 0.5) * block.size * LINE_HEIGHT + shift
      if (stroke) {
        ctx.strokeStyle = outline
        ctx.lineWidth = stroke * 2
        ctx.strokeText(line, W / 2, cy)
      }
      ctx.fillStyle = fill
      ctx.fillText(line, W / 2, cy)
    })
  })
}

export default function MemeTool() {
  const task = useTask<MemeResponse>()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [top, setTop] = useState("")
  const [bottom, setBottom] = useState("")
  const [style, setStyle] = useState<Style>("classic")
  const [fontId, setFontId] = useState<MemeFontId>("Anton")
  const [size, setSize] = useState(10)
  const [classicColor, setClassicColor] = useState("#ffffff")
  const [captionColor, setCaptionColor] = useState("#000000")
  const [outline, setOutline] = useState("#000000")
  const [uppercase, setUppercase] = useState(true)
  const [format, setFormat] = useState<OutputFormat>("jpg")
  const ext = file ? getExtension(file.name) : ""
  const out = effectiveFormat(format, ext)
  const font = MEME_FONTS.find((f) => f.id === fontId) ?? MEME_FONTS[0]
  const color = style === "classic" ? classicColor : captionColor
  const setColor = style === "classic" ? setClassicColor : setCaptionColor

  const settings: Settings = { top: top.trim(), bottom: bottom.trim(), style, font, size, color, outline, uppercase }
  const colorError = !parseAnyColor(color) ? "Text color isn't a color." : style === "classic" && !parseAnyColor(outline) ? "Outline color isn't a color." : null
  const noText = !settings.top && !settings.bottom

  const select = (f: File) => {
    const err = validateFile(f, IMAGE_INPUTS)
    setError(err)
    if (!err) setFile(f)
  }

  const submit = () => {
    if (!file || noText || colorError) return
    task.run(async (ctx) => {
      const body = new FormData()
      body.append("file", file)
      if (settings.top) body.append("top_text", settings.top)
      if (settings.bottom) body.append("bottom_text", settings.bottom)
      body.append("style", style)
      body.append("font", fontId)
      body.append("size", String(size))
      body.append("color", toHex(parseAnyColor(color)!))
      if (style === "classic") body.append("stroke_color", toHex(parseAnyColor(outline)!))
      body.append("uppercase", String(uppercase))
      body.append("output_format", format)
      return postForm<MemeResponse>("/image/meme", body, ctx, "Making the meme failed")
    })
  }

  if (task.status !== "idle") {
    const r = task.result
    return (
      <TaskView
        tool="meme"
        status={task.status}
        progress={task.progress}
        error={task.error}
        onRetry={task.reset}
        inputExt={ext}
        outputExt={out}
        title={{ finished: "Your meme is ready", uploading: "Uploading your picture" }}
      >
        {r && (
          <div className="space-y-4">
            <JobImage jobId={r.job_id} alt="Your meme" width={r.width} height={r.height} />
            <p className="text-center text-sm text-fg-muted">
              {r.width}×{r.height} · {formatSize(r.size)}
            </p>
            <DownloadButton path={`/download/${r.job_id}`} fileName={r.download_name} />
            <SecondaryButton onClick={task.reset} icon={RotateCcw}>
              Edit the text
            </SecondaryButton>
          </div>
        )}
      </TaskView>
    )
  }

  return (
    <div className="space-y-5">
      {file ? (
        <>
          <SelectedFile file={file} onRemove={() => setFile(null)} size="sm" />
          <MemePreview file={file} settings={settings} />
        </>
      ) : (
        <Dropzone accept={IMAGE_INPUTS} onFiles={(f) => select(f[0])} title="Click or drag a picture here" hint="Then add top and bottom text" icon={Laugh} />
      )}
      {error && <InlineError>{error}</InlineError>}

      {file && (
        <div className="animate-fade-up space-y-5">
          <Field label="Top text" hint={`${top.length}/${MAX_TEXT}`} htmlFor="meme-top">
            <textarea
              id="meme-top"
              value={top}
              onChange={(e) => setTop(e.target.value)}
              maxLength={MAX_TEXT}
              rows={2}
              placeholder="When the build finally passes"
              className={`${inputClass} h-auto py-2 resize-none`}
            />
          </Field>
          <Field label="Bottom text" hint={`${bottom.length}/${MAX_TEXT}`} htmlFor="meme-bottom">
            <textarea
              id="meme-bottom"
              value={bottom}
              onChange={(e) => setBottom(e.target.value)}
              maxLength={MAX_TEXT}
              rows={2}
              placeholder="On a Friday"
              className={`${inputClass} h-auto py-2 resize-none`}
            />
          </Field>

          <Field label="Style" hint={style === "classic" ? "Outlined text on the picture" : "Text on white bars above and below"}>
            <Segmented
              options={[
                { value: "classic", label: "Classic" },
                { value: "caption", label: "Caption" },
              ]}
              value={style}
              onChange={setStyle}
            />
          </Field>

          <Field label="Font">
            <div className="grid grid-cols-4 gap-2">
              {MEME_FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFontId(f.id)}
                  aria-pressed={f.id === fontId}
                  className={`h-11 rounded-lg text-base transition-all ${
                    f.id === fontId
                      ? "text-fg bg-violet-500/20 ring-1 ring-inset ring-violet-400/60"
                      : "text-fg-muted bg-tint/[0.03] ring-1 ring-inset ring-tint/10 hover:text-fg hover:bg-tint/[0.06]"
                  }`}
                  style={{ fontFamily: f.family, fontWeight: f.weight }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Text size" hint={`Up to ${size}% of the width · long text shrinks to fit`}>
            <Slider value={size} onChange={setSize} min={SIZE_RANGE[0]} max={SIZE_RANGE[1]} step={0.5} />
          </Field>

          <div className={`grid gap-4 ${style === "classic" ? "sm:grid-cols-2" : ""}`}>
            <Field label="Text color">
              <ColorField value={color} onChange={setColor} />
            </Field>
            {style === "classic" && (
              <Field label="Outline">
                <ColorField value={outline} onChange={setOutline} />
              </Field>
            )}
          </div>

          <Switch checked={uppercase} onChange={setUppercase} label="ALL CAPS" />

          <Field label="Output format" hint={format === "keep" ? out.toUpperCase() : undefined}>
            <Segmented
              options={[
                { value: "jpg", label: "JPG" },
                { value: "png", label: "PNG" },
                { value: "webp", label: "WebP" },
                { value: "keep", label: "Same" },
              ]}
              value={format}
              onChange={setFormat}
            />
          </Field>

          {colorError && <InlineError>{colorError}</InlineError>}
          <PrimaryButton onClick={submit} disabled={noText || !!colorError} icon={Laugh}>
            {noText ? "Write some text first" : "Make meme"}
            {!noText && <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />}
          </PrimaryButton>
        </div>
      )}
    </div>
  )
}

function MemePreview({ file, settings }: { file: File; settings: Settings }) {
  const ext = getExtension(file.name)
  const url = useObjectUrl(PREVIEWABLE.includes(ext) ? file : null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<{ url: string; el: HTMLImageElement } | null>(null)
  const [fontsReady, setFontsReady] = useState(0)

  useEffect(() => {
    if (!url) return
    const el = new Image()
    el.onload = () => setImg({ url, el })
    el.src = url
    return () => {
      el.onload = null
    }
  }, [url])

  // Redraw once the chosen font has downloaded
  const { family, weight } = settings.font
  useEffect(() => {
    let live = true
    document.fonts.load(`${weight} 48px ${family}`).then(() => live && setFontsReady((n) => n + 1), () => {})
    return () => {
      live = false
    }
  }, [family, weight])

  const ready = img && img.url === url ? img.el : null
  useEffect(() => {
    if (ready && canvasRef.current) drawMeme(canvasRef.current, ready, settings)
  })

  if (!url) {
    return <p className="text-center text-xs text-fg-subtle">There&apos;s no preview for .{ext} files, but the meme can still be made.</p>
  }
  return (
    <div className="relative overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10" data-fonts={fontsReady}>
      {ready ? <canvas ref={canvasRef} className="block mx-auto w-auto h-auto max-w-full max-h-[28rem]" aria-label="Meme preview" role="img" /> : <div className="h-64 bg-tint/5 animate-pulse" />}
    </div>
  )
}
