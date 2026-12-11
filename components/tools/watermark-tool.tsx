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
/** How many removals can be undone. */
const MAX_HISTORY = 8
/** Past this the server is probably still waking up, so the fill runs in the browser instead. */
const SERVER_TIMEOUT_MS = 30_000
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

function canvasBlob(c: HTMLCanvasElement, type = "image/png") {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read the image"))), type),
  )
}

/**
 * Sends the image and mask to filer-api's /image/remove-watermark and returns the result's pixels.
 * Returns null when the server can't be reached in time (or the image is over the upload limit),
 * so the caller can do the fill in the browser instead. Errors the server reports are thrown.
 */
async function removeOnServer(image: Blob, name: string, mask: Blob, w: number, h: number): Promise<ImageData | null> {
  if (image.size > MAX_FILE_SIZE_MB * 1024 * 1024) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SERVER_TIMEOUT_MS)
  try {
    const body = new FormData()
    body.append("file", image, name)
    body.append("mask", mask, "mask.png")
    body.append("output_format", "png") // lossless, so repeated passes don't lose quality
    const res = await postForm<{ download_url: string }>("/image/remove-watermark", body, { signal: controller.signal }, "Removing the watermark failed")
    const dl = await fetch(`${API_URL}${res.download_url}`, { signal: controller.signal })
    if (!dl.ok) return null
    const bitmap = await createImageBitmap(await dl.blob())
    if (bitmap.width !== w || bitmap.height !== h) return null
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const ctx = c.getContext("2d")!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return ctx.getImageData(0, 0, w, h)
  } catch (e) {
    if (e instanceof ApiError) throw e
    return null // offline, asleep or timed out
  } finally {
    clearTimeout(timer)
  }
}

export default function WatermarkTool() {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  const [brush, setBrush] = useState<Mode>("brush")
  const [brushSize, setBrushSize] = useState(28)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  /** Earlier versions of the image, for undoing a removal. */
  const [history, setHistory] = useState<ImageData[]>([])
  const [working, setWorking] = useState(false)
  const [peek, setPeek] = useState(false)
  const [box, setBox] = useState<{ from: Point; to: Point } | null>(null)

  const imageRef = useRef<HTMLCanvasElement>(null)
  const maskRef = useRef<HTMLCanvasElement>(null)
  const originalRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<Stroke | null>(null)

  const ext = file ? getExtension(file.name) : ""
  const hasMask = strokes.some((s) => s.kind !== "erase")
  const edited = history.length > 0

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
    // Nothing painted: undo the last removal
    const prev = history[history.length - 1]
    if (!prev) return
    imageRef.current!.getContext("2d")!.putImageData(prev, 0, 0)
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
      const { width: w, height: h } = img
      const ctx = img.getContext("2d")!
      const before = ctx.getImageData(0, 0, w, h)

      // First pass sends the original file; later passes send the edited image (as PNG)
      const source = edited ? await canvasBlob(img) : file
      const name = edited ? `${getStem(file.name)}.png` : file.name
      let after = await removeOnServer(source, name, await canvasBlob(maskCanvas), w, h)

      if (!after) {
        // Server unavailable: do the same fill here. Let the spinner paint before it blocks.
        await new Promise((r) => setTimeout(r, 30))
        const alpha = maskCanvas.getContext("2d")!.getImageData(0, 0, w, h).data
        const mask = new Uint8Array(w * h)
        for (let i = 0; i < mask.length; i++) mask[i] = alpha[i * 4 + 3] > 0 ? 1 : 0
        after = inpaint(before, mask)
      }

      ctx.putImageData(after, 0, 0)
      setHistory((list) => [...list, before].slice(-MAX_HISTORY))
      clearMask()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong while removing the watermark. Try a smaller image.")
    } finally {
      setWorking(false)
    }
  }

  const download = () => {
    const c = imageRef.current
    if (!c || !file) return
    const out = outputOf(ext)
    c.toBlob(
      (blob) => {
        if (!blob) return setError("Couldn't save the image. Please try again.")
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `${getStem(file.name)}-clean.${out.ext}`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      },
      out.mime,
      0.95,
    )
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
        <SmallButton onClick={undo} disabled={working || (!strokes.length && !edited)} icon={Undo2}>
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

      <PrimaryButton onClick={remove} disabled={working || !hasMask} icon={WandSparkles}>
        {hasMask ? "Remove watermark" : edited ? "Paint over anything left" : "Paint over the watermark"}
      </PrimaryButton>

      {edited && (
        <button
          type="button"
          onClick={download}
          disabled={working}
          className="group animate-fade-up w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:brightness-110 transition-all disabled:opacity-50"
        >
          <ArrowDown className="w-4 h-4 transition-transform group-hover:translate-y-0.5" strokeWidth={2.5} />
          Download {outputOf(ext).ext.toUpperCase()}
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
