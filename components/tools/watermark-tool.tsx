"use client"

import type React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowDown, Brush, Eraser, Eye, LoaderCircle, RotateCcw, Square, Undo2, WandSparkles, type LucideIcon } from "lucide-react"
import Dropzone from "@/components/dropzone"
import SelectedFile from "@/components/selected-file"
import { Field, InlineError, PrimaryButton, SecondaryButton, Segmented, Slider } from "@/components/controls"
import { getExtension, getStem, validateFile } from "@/lib/files"
import { inpaint } from "@/lib/inpaint"
import { API_URL, ApiError, MAX_FILE_SIZE_MB, postForm } from "@/lib/api"

const INPUTS = ["png", "jpg", "jpeg", "webp", "bmp", "gif"]
/** Bigger images are refused: the fill runs on this device. */
const MAX_PIXELS = 40_000_000
/**
 * Undo keeps the pixels from before each removal, but only the area that was worked on.
 * Past this many bytes the oldest steps can no longer be undone (their changes are still saved).
 */
const MAX_UNDO_BYTES = 120 * 1024 * 1024
/** Past this the server is probably still waking up (or the job is huge), so the browser takes over. */
const SERVER_TIMEOUT_MS = 45_000
/** Mask color on screen (the overlay itself is drawn at half opacity). */
const MASK_COLOR = "#ec4899"

type Mode = "brush" | "box" | "erase"
type Point = { x: number; y: number }
type Stroke =
  | { kind: "brush" | "erase"; size: number; points: Point[] }
  | { kind: "box"; from: Point; to: Point }

const BRUSH_OPTIONS: { value: Mode; label: string; icon: LucideIcon }[] = [
  { value: "brush", label: "Brush", icon: Brush },
  { value: "box", label: "Box", icon: Square },
  { value: "erase", label: "Erase", icon: Eraser },
]

/** Output type follows the input (formats canvas can't write become PNG). */
function outputOf(ext: string) {
  if (ext === "jpg" || ext === "jpeg") return { mime: "image/jpeg", ext: "jpg" }
  if (ext === "webp") return { mime: "image/webp", ext: "webp" }
  return { mime: "image/png", ext: "png" }
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  ctx.save()
  if (s.kind === "box") {
    ctx.fillStyle = MASK_COLOR
    ctx.fillRect(Math.min(s.from.x, s.to.x), Math.min(s.from.y, s.to.y), Math.abs(s.to.x - s.from.x), Math.abs(s.to.y - s.from.y))
  } else {
    ctx.globalCompositeOperation = s.kind === "erase" ? "destination-out" : "source-over"
    ctx.strokeStyle = ctx.fillStyle = MASK_COLOR
    ctx.lineWidth = s.size
    ctx.lineCap = ctx.lineJoin = "round"
    if (s.points.length === 1) {
      ctx.beginPath()
      ctx.arc(s.points[0].x, s.points[0].y, s.size / 2, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.beginPath()
      s.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** A rectangle of the image, in image pixels. */
type Rect = { x: number; y: number; w: number; h: number }

/** One removal: where it happened, which pixels changed, and (while undoable) what they were before. */
interface Step {
  rect: Rect
  changed: Uint8Array
  before: ImageData | null
}

/** Bounding box of everything painted (erasing only shrinks the mask, so it's ignored). */
function strokesBounds(strokes: Stroke[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const s of strokes) {
    if (s.kind === "erase") continue
    const r = s.kind === "box" ? 0 : s.size / 2
    const pts = s.kind === "box" ? [s.from, s.to] : s.points
    for (const p of pts) {
      x0 = Math.min(x0, p.x - r)
      y0 = Math.min(y0, p.y - r)
      x1 = Math.max(x1, p.x + r)
      y1 = Math.max(y1, p.y + r)
    }
  }
  return x1 < x0 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * The area to send: the mark plus enough surroundings to copy texture from
 * (matches the padding filer-api's patch fill uses), clamped to the image.
 */
function workArea(b: Rect, W: number, H: number): Rect {
  const pad = Math.max(48, Math.round(0.6 * Math.max(b.w, b.h))) + 4
  const x = Math.max(0, Math.floor(b.x - pad))
  const y = Math.max(0, Math.floor(b.y - pad))
  const x1 = Math.min(W, Math.ceil(b.x + b.w + pad))
  const y1 = Math.min(H, Math.ceil(b.y + b.h + pad))
  return { x, y, w: x1 - x, h: y1 - y }
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

function canvasBlob(c: HTMLCanvasElement, type = "image/png", quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read the image"))), type, quality),
  )
}

function pngOf(data: ImageData) {
  const c = document.createElement("canvas")
  c.width = data.width
  c.height = data.height
  c.getContext("2d")!.putImageData(data, 0, 0)
  return canvasBlob(c)
}

/**
 * A one-bit mask as a PNG: opaque white = yes, transparent = no.
 * (Canvas PNGs always have an alpha channel and the API reads alpha first,
 * so "no" must be transparent, not just black.)
 */
function maskPng(mask: Uint8Array, w: number, h: number) {
  const data = new ImageData(w, h)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = data.data[i * 4 + 3] = 255
  }
  return pngOf(data)
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Posts to filer-api and downloads the job's file. Returns null when the server can't be
 * reached in time (or the upload is over the limit), so the caller can fall back to the
 * browser. Errors the server reports (bad input) are thrown as ApiError.
 */
async function viaServer(path: string, body: FormData, uploadBytes: number): Promise<{ blob: Blob; name: string } | null> {
  if (uploadBytes > MAX_FILE_SIZE_MB * 1024 * 1024) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SERVER_TIMEOUT_MS)
  try {
    const res = await postForm<{ download_url: string; download_name: string }>(path, body, { signal: controller.signal }, "Removing the watermark failed")
    const dl = await fetch(`${API_URL}${res.download_url}`, { signal: controller.signal })
    if (!dl.ok) return null
    return { blob: await dl.blob(), name: res.download_name }
  } catch (e) {
    if (e instanceof ApiError) throw e
    return null // offline, asleep or timed out
  } finally {
    clearTimeout(timer)
  }
}

async function pixelsOf(blob: Blob, w: number, h: number): Promise<ImageData | null> {
  const bitmap = await createImageBitmap(blob)
  if (bitmap.width !== w || bitmap.height !== h) return null
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const ctx = c.getContext("2d")!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, w, h)
}

export default function WatermarkTool() {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  const [brush, setBrush] = useState<Mode>("brush")
  const [brushSize, setBrushSize] = useState(28)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  /** Every removal so far, oldest first. */
  const [history, setHistory] = useState<Step[]>([])
  const [working, setWorking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [peek, setPeek] = useState(false)
  const [box, setBox] = useState<{ from: Point; to: Point } | null>(null)

  const imageRef = useRef<HTMLCanvasElement>(null)
  const maskRef = useRef<HTMLCanvasElement>(null)
  const originalRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<Stroke | null>(null)

  const ext = file ? getExtension(file.name) : ""
  const hasMask = strokes.some((s) => s.kind !== "erase")
  const edited = history.length > 0
  const canUndoRemoval = history.length > 0 && history[history.length - 1].before !== null

  // Load the chosen file into the canvases
  useEffect(() => {
    if (!file) return
    let cancelled = false
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      const w = img.naturalWidth
      const h = img.naturalHeight
      if (w * h > MAX_PIXELS) {
        setError(`That image is ${((w * h) / 1e6).toFixed(1)} megapixels — the limit is ${MAX_PIXELS / 1e6}.`)
        setFile(null)
        return
      }
      setSize({ w, h })
      // Canvases mount on the next render; draw once they exist
      requestAnimationFrame(() => {
        for (const c of [imageRef.current, originalRef.current]) {
          if (!c) continue
          c.width = w
          c.height = h
          c.getContext("2d")!.drawImage(img, 0, 0)
        }
        if (maskRef.current) {
          maskRef.current.width = w
          maskRef.current.height = h
        }
      })
    }
    img.onerror = () => {
      if (cancelled) return
      setError("This image couldn't be opened. Try a PNG, JPG or WebP.")
      setFile(null)
    }
    img.src = url
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
    }
  }, [file])

  const redrawMask = useCallback((list: Stroke[]) => {
    const c = maskRef.current
    if (!c) return
    const ctx = c.getContext("2d")!
    ctx.clearRect(0, 0, c.width, c.height)
    list.forEach((s) => drawStroke(ctx, s))
  }, [])

  const selectFile = (f: File) => {
    const err = validateFile(f, INPUTS)
    setError(err)
    if (err) return
    setSize(null)
    setStrokes([])
    setHistory([])
    setFile(f)
  }

  const reset = () => {
    setFile(null)
    setSize(null)
    setStrokes([])
    setHistory([])
    setError(null)
  }

  // ---------- Drawing ----------
  const toImage = (e: React.PointerEvent): Point => {
    const c = maskRef.current!
    const r = c.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height }
  }
  /** Screen pixels → image pixels, so the brush looks the same size at any zoom. */
  const scale = () => {
    const c = maskRef.current!
    return c.width / c.getBoundingClientRect().width
  }

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (working || peek || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toImage(e)
    if (brush === "box") {
      drawing.current = { kind: "box", from: p, to: p }
      setBox({ from: p, to: p })
      return
    }
    const s: Stroke = { kind: brush, size: brushSize * scale(), points: [p] }
    drawing.current = s
    drawStroke(maskRef.current!.getContext("2d")!, s)
  }

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = drawing.current
    if (!s) return
    const p = toImage(e)
    if (s.kind === "box") {
      s.to = p
      setBox({ from: s.from, to: p })
      return
    }
    const last = s.points[s.points.length - 1]
    s.points.push(p)
    drawStroke(maskRef.current!.getContext("2d")!, { ...s, points: [last, p] })
  }

  const onUp = () => {
    const s = drawing.current
    if (!s) return
    drawing.current = null
    setBox(null)
    if (s.kind === "box") {
      if (Math.abs(s.to.x - s.from.x) < 2 || Math.abs(s.to.y - s.from.y) < 2) return
      drawStroke(maskRef.current!.getContext("2d")!, s)
    }
    setStrokes((list) => [...list, s])
  }

  const undo = () => {
    if (strokes.length) {
      const next = strokes.slice(0, -1)
      setStrokes(next)
      redrawMask(next)
      return
    }
    // Nothing painted: undo the last removal by putting its area back
    const last = history[history.length - 1]
    if (!last?.before) return
    imageRef.current!.getContext("2d")!.putImageData(last.before, last.rect.x, last.rect.y)
    setHistory(history.slice(0, -1))
  }

  const clearMask = () => {
    setStrokes([])
    redrawMask([])
  }

  // ---------- Removing ----------
  const remove = async () => {
    const img = imageRef.current
    const maskCanvas = maskRef.current
    if (!img || !maskCanvas || !file || !hasMask) return
    setWorking(true)
    setError(null)
    try {
      const bounds = strokesBounds(strokes)
      if (!bounds) return
      // Only the area around the mark is sent and changed, not the whole photo
      const area = workArea(bounds, img.width, img.height)
      const ctx = img.getContext("2d")!
      const before = ctx.getImageData(area.x, area.y, area.w, area.h)
      const alpha = maskCanvas.getContext("2d")!.getImageData(area.x, area.y, area.w, area.h).data
      const mask = new Uint8Array(area.w * area.h)
      let any = false
      for (let i = 0; i < mask.length; i++) {
        mask[i] = alpha[i * 4 + 3] > 0 ? 1 : 0
        any ||= mask[i] === 1
      }
      if (!any) {
        setError("Everything you painted was erased. Paint over the watermark first.")
        return
      }

      const crop = await pngOf(before)
      const body = new FormData()
      body.append("file", crop, `${getStem(file.name)}.png`)
      body.append("mask", await maskPng(mask, area.w, area.h), "mask.png")
      body.append("output_format", "png") // lossless, so repeated passes don't lose quality
      body.append("method", "patch")
      const res = await viaServer("/image/remove-watermark", body, crop.size)
      let after = res && (await pixelsOf(res.blob, area.w, area.h))

      if (!after) {
        // Server unavailable: blend it in here instead. Let the spinner paint before it blocks.
        await new Promise((r) => setTimeout(r, 30))
        after = inpaint(before, mask)
      }

      // Remember exactly which pixels changed, for undo and for saving
      const changed = new Uint8Array(mask.length)
      for (let i = 0; i < changed.length; i++) {
        const o = i * 4
        const a = before.data
        const b = after.data
        changed[i] = a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2] || a[o + 3] !== b[o + 3] ? 1 : 0
      }
      ctx.putImageData(after, area.x, area.y)

      setHistory((list) => {
        const next = [...list, { rect: area, changed, before }]
        // Over budget: the oldest steps can't be undone any more, but their changes are kept
        let bytes = next.reduce((n, s) => n + (s.before?.data.byteLength ?? 0), 0)
        for (let i = 0; i < next.length - 1 && bytes > MAX_UNDO_BYTES; i++) {
          if (!next[i].before) continue
          bytes -= next[i].before!.data.byteLength
          next[i] = { ...next[i], before: null }
        }
        return next
      })
      clearMask()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong while removing the watermark. Try a smaller image.")
    } finally {
      setWorking(false)
    }
  }

  /**
   * Saves through the API, which pastes only the changed pixels into the original file and
   * keeps its compression, color profile and camera info. If the server can't be reached,
   * the whole image is saved from the browser instead.
   */
  const download = async () => {
    const c = imageRef.current
    if (!c || !file || !history.length) return
    setSaving(true)
    setError(null)
    try {
      const area = history.map((s) => s.rect).reduce(union)
      const changed = new Uint8Array(area.w * area.h)
      for (const { rect, changed: ch } of history) {
        for (let y = 0; y < rect.h; y++) {
          const row = (rect.y - area.y + y) * area.w + (rect.x - area.x)
          for (let x = 0; x < rect.w; x++) if (ch[y * rect.w + x]) changed[row + x] = 1
        }
      }
      const patch = await pngOf(c.getContext("2d")!.getImageData(area.x, area.y, area.w, area.h))
      const body = new FormData()
      body.append("file", file)
      body.append("patch", patch, "patch.png")
      body.append("mask", await maskPng(changed, area.w, area.h), "mask.png")
      body.append("x", String(area.x))
      body.append("y", String(area.y))
      const res = await viaServer("/image/apply-patch", body, file.size + patch.size)
      if (res) return saveBlob(res.blob, res.name)

      const out = outputOf(ext)
      saveBlob(await canvasBlob(c, out.mime, 0.95), `${getStem(file.name)}_clean.${out.ext}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save the image. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  // ---------- Render ----------
  if (!file) {
    return (
      <div className="space-y-5">
        <Dropzone accept={INPUTS} onFiles={(files) => selectFile(files[0])} title="Click or drag an image here" icon={Eraser} />
        {error && <InlineError>{error}</InlineError>}
        <ol className="grid gap-2 sm:grid-cols-3 text-sm text-fg-subtle">
          {["Upload a photo", "Paint over the watermark", "Remove it and download"].map((t, i) => (
            <li key={t} className="flex items-center gap-2 rounded-xl px-3 py-2.5 bg-tint/[0.03] ring-1 ring-inset ring-tint/10">
              <span className="grid place-items-center w-5 h-5 shrink-0 rounded-full bg-brand/15 text-[11px] font-semibold text-brand">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>
        <p className="text-xs text-fg-subtle">
          If our server can&apos;t be reached, the fill runs in your browser instead. Only remove marks from images you own
          or have the rights to edit.
        </p>
      </div>
    )
  }

  const ratio = size ? size.w / size.h : 1
  const boxStyle = box && size && {
    left: `${(Math.min(box.from.x, box.to.x) / size.w) * 100}%`,
    top: `${(Math.min(box.from.y, box.to.y) / size.h) * 100}%`,
    width: `${(Math.abs(box.to.x - box.from.x) / size.w) * 100}%`,
    height: `${(Math.abs(box.to.y - box.from.y) / size.h) * 100}%`,
  }

  return (
    <div className="space-y-5">
      <SelectedFile file={file} onRemove={reset} disabled={working} />

      <div
        className="animate-fade-up relative mx-auto w-full overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10 select-none"
        style={{ aspectRatio: ratio, maxWidth: `min(100%, ${Math.round(460 * ratio)}px)` }}
      >
        <canvas ref={imageRef} className={`absolute inset-0 w-full h-full ${peek ? "invisible" : ""}`} />
        <canvas ref={originalRef} className={`absolute inset-0 w-full h-full ${peek ? "" : "invisible"}`} />
        <canvas
          ref={maskRef}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className={`absolute inset-0 w-full h-full opacity-50 touch-none ${peek ? "invisible" : ""} ${
            brush === "box" ? "cursor-crosshair" : "cursor-cell"
          }`}
        />
        {boxStyle && (
          <div className="pointer-events-none absolute border-2 border-dashed border-pink-400 bg-pink-500/25" style={boxStyle} />
        )}
        {!size && <div className="absolute inset-0 bg-tint/5 animate-pulse" />}
        {peek && (
          <span className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide text-white bg-black/55">
            Original
          </span>
        )}
        {working && (
          <div className="absolute inset-0 grid place-items-center bg-black/40 backdrop-blur-[1px]">
            <span className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium text-white bg-black/60">
              <LoaderCircle className="w-4 h-4 animate-spin" /> Removing…
            </span>
          </div>
        )}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Tool">
          <Segmented options={BRUSH_OPTIONS} value={brush} onChange={setBrush} disabled={working} />
        </Field>
        <Field label="Brush size" hint={brush === "box" ? "Drag a box" : `${brushSize}px`}>
          <div className="h-10 flex items-center">
            <Slider value={brushSize} onChange={setBrushSize} min={6} max={90} disabled={working || brush === "box"} />
          </div>
        </Field>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <SmallButton onClick={undo} disabled={working || saving || (!strokes.length && !canUndoRemoval)} icon={Undo2}>
          Undo
        </SmallButton>
        <SmallButton onClick={clearMask} disabled={working || !strokes.length} icon={RotateCcw}>
          Clear
        </SmallButton>
        <SmallButton
          disabled={working || !edited}
          icon={Eye}
          onPointerDown={() => setPeek(true)}
          onPointerUp={() => setPeek(false)}
          onPointerLeave={() => setPeek(false)}
          onKeyDown={(e) => (e.key === " " || e.key === "Enter") && setPeek(true)}
          onKeyUp={() => setPeek(false)}
          title="Hold to see the original"
        >
          Original
        </SmallButton>
      </div>

      {error && <InlineError>{error}</InlineError>}

      <PrimaryButton onClick={remove} disabled={working || saving || !hasMask} icon={WandSparkles}>
        {hasMask ? "Remove watermark" : edited ? "Paint over anything left" : "Paint over the watermark"}
      </PrimaryButton>

      {edited && (
        <button
          type="button"
          onClick={download}
          disabled={working || saving}
          aria-busy={saving}
          className="group animate-fade-up w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:brightness-110 transition-all disabled:opacity-50"
        >
          {saving ? (
            <LoaderCircle className="w-4 h-4 animate-spin" />
          ) : (
            <ArrowDown className="w-4 h-4 transition-transform group-hover:translate-y-0.5" strokeWidth={2.5} />
          )}
          {saving ? "Saving…" : `Download ${outputOf(ext).ext.toUpperCase()}`}
        </button>
      )}

      {(
        <p className="text-xs text-fg-subtle">
          Cover the whole mark, a little past its edges. Several small passes work better than one big one. Best on
          logos, text and date stamps over sky, walls or other even areas.
        </p>
      )}
      {edited && (
        <SecondaryButton onClick={reset} disabled={working} icon={RotateCcw}>
          Start over
        </SecondaryButton>
      )}
    </div>
  )
}

function SmallButton({
  children,
  icon: Icon,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon }) {
  return (
    <button
      type="button"
      {...props}
      className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg text-xs font-medium text-fg-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.08] hover:text-fg transition-colors disabled:opacity-40 disabled:pointer-events-none"
    >
      <Icon className="w-3.5 h-3.5" />
      {children}
    </button>
  )
}
