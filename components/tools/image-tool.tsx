"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRight, ImageDown, ImageUpscale, Link2, RotateCcw, TriangleAlert, Unlink2 } from "lucide-react"
import Dropzone from "@/components/dropzone"
import SelectedFile from "@/components/selected-file"
import TaskView from "@/components/task-view"
import DownloadButton from "@/components/download-button"
import FileBadge from "@/components/file-badge"
import { Field, InlineError, PrimaryButton, SecondaryButton, Segmented, Slider, Switch, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { useObjectUrl } from "@/hooks/use-object-url"
import { API_URL, postForm } from "@/lib/api"
import { formatSize, getExtension, validateFile } from "@/lib/files"

// Must match services/image_service.py in filer-api
const IMAGE_INPUTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif"]
const MAX_DIMENSION = 8000
const MAX_PIXELS = 40_000_000
/** Formats a browser can show, for the before/after preview. */
const PREVIEWABLE = ["png", "jpg", "jpeg", "webp", "gif", "bmp"]

type Mode = "optimize" | "resize"
type OutputFormat = "keep" | "jpg" | "png" | "webp"
type Fit = "fit" | "fill" | "stretch"
type Sharpen = "auto" | "none" | "low" | "medium" | "high"

interface ImageResponse {
  job_id: string
  download_name: string
  format: string
  original_width: number
  original_height: number
  width: number
  height: number
  original_size: number
  size: number
  saved_percent: number
  warning?: string | null
}

const FORMAT_OPTIONS: { value: OutputFormat; label: string }[] = [
  { value: "keep", label: "Same" },
  { value: "jpg", label: "JPG" },
  { value: "png", label: "PNG" },
  { value: "webp", label: "WebP" },
]

const MAX_SIDE_OPTIONS = [
  { value: "0", label: "Original" },
  { value: "3840", label: "4K" },
  { value: "1920", label: "1920" },
  { value: "1280", label: "1280" },
]

const SCALE_PRESETS = [0.5, 1.5, 2, 3, 4]

const FIT_OPTIONS: { value: Fit; label: string }[] = [
  { value: "fill", label: "Crop to fill" },
  { value: "fit", label: "Fit inside" },
  { value: "stretch", label: "Stretch" },
]

const SHARPEN_OPTIONS: { value: Sharpen; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "none", label: "Off" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Med" },
  { value: "high", label: "High" },
]

const SHARPEN_HINT: Record<Sharpen, string> = {
  auto: "Medium when enlarging, light when shrinking",
  none: "No sharpening",
  low: "Subtle, natural for photos",
  medium: "Crisp, good default for enlarging",
  high: "Strongest, best for text & logos",
}

function qualityHint(q: number) {
  if (q >= 90) return "Best quality"
  if (q >= 75) return "Great balance"
  if (q >= 50) return "Smaller file"
  return "Smallest file"
}

/** The format the backend will produce for this input + choice. */
function effectiveFormat(choice: OutputFormat, ext: string) {
  if (choice !== "keep") return choice
  const e = ext === "jpeg" ? "jpg" : ext
  return ["jpg", "png", "webp"].includes(e) ? e : "png"
}

/** Natural pixel size of an image file, or null if the browser can't read it (e.g. TIFF). */
function useImageSize(file: File | null) {
  const [size, setSize] = useState<{ file: File; w: number; h: number } | null>(null)
  useEffect(() => {
    if (!file || !PREVIEWABLE.includes(getExtension(file.name))) return
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => setSize({ file, w: img.naturalWidth, h: img.naturalHeight })
    img.src = url
    return () => {
      img.onload = null
      URL.revokeObjectURL(url)
    }
  }, [file])
  // Ignore a size measured for a previously selected file
  return size && size.file === file ? { w: size.w, h: size.h } : null
}

function fitInside(w: number, h: number, maxW: number | null, maxH: number | null) {
  const ratio = Math.min(maxW ? maxW / w : Infinity, maxH ? maxH / h : Infinity)
  return { w: Math.max(1, Math.round(w * ratio)), h: Math.max(1, Math.round(h * ratio)) }
}

function sizeError(w: number, h: number) {
  if (Math.max(w, h) > MAX_DIMENSION) return `That's ${w}×${h}px — the limit is ${MAX_DIMENSION}px on the longest side.`
  if (w * h > MAX_PIXELS) return `That's ${((w * h) / 1e6).toFixed(1)} megapixels — the limit is ${MAX_PIXELS / 1e6}.`
  return null
}

export default function ImageTool({ mode }: { mode: Mode }) {
  const task = useTask<ImageResponse>()
  const [file, setFile] = useState<File | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const natural = useImageSize(file)
  const ext = file ? getExtension(file.name) : ""

  // Shared
  const [format, setFormat] = useState<OutputFormat>("keep")
  const [quality, setQuality] = useState(mode === "optimize" ? 80 : 92)

  // Optimize
  const [maxSide, setMaxSide] = useState("0")
  const [keepMetadata, setKeepMetadata] = useState(false)

  // Resize
  const [by, setBy] = useState<"scale" | "size">("scale")
  const [scale, setScale] = useState(2)
  /** Typed width/height; null until edited, so the image's own size is shown. */
  const [dims, setDims] = useState<{ w: string; h: string } | null>(null)
  const [locked, setLocked] = useState(true)
  const [fit, setFit] = useState<Fit>("fill")
  const [sharpen, setSharpen] = useState<Sharpen>("auto")

  const outFormat = effectiveFormat(format, ext)
  const lossless = outFormat === "png"

  const selectFile = (f: File) => {
    const err = validateFile(f, IMAGE_INPUTS)
    setValidationError(err)
    if (err) return
    setFile(f)
    setDims(null)
  }

  const width = dims?.w ?? (natural ? String(natural.w) : "")
  const height = dims?.h ?? (natural ? String(natural.h) : "")

  const onWidth = (v: string) => {
    const n = Number(v)
    const linked = locked && natural && n > 0
    setDims({ w: v, h: linked ? String(Math.max(1, Math.round((n * natural.h) / natural.w))) : height })
  }
  const onHeight = (v: string) => {
    const n = Number(v)
    const linked = locked && natural && n > 0
    setDims({ w: linked ? String(Math.max(1, Math.round((n * natural.w) / natural.h))) : width, h: v })
  }

  const w = Number(width) || 0
  const h = Number(height) || 0

  /** Predicted output size (null when unknown). */
  const target = useMemo(() => {
    if (mode !== "resize") return null
    if (by === "scale") {
      return natural ? { w: Math.max(1, Math.round(natural.w * scale)), h: Math.max(1, Math.round(natural.h * scale)) } : null
    }
    if (!w && !h) return null
    if (locked || fit === "fit") return natural ? fitInside(natural.w, natural.h, w || null, h || null) : null
    return w && h ? { w, h } : null
  }, [mode, by, natural, scale, w, h, locked, fit])

  const resizeError = useMemo(() => {
    if (mode !== "resize") return null
    if (by === "size") {
      if (!w && !h) return "Enter a width or height."
      if (w > MAX_DIMENSION || h > MAX_DIMENSION) return `Width and height can be at most ${MAX_DIMENSION}px.`
      if (!locked && fit !== "fit" && (!w || !h)) return "Enter both width and height."
    }
    return target ? sizeError(target.w, target.h) : null
  }, [mode, by, w, h, locked, fit, target])

  const upscaling = !!(target && natural && target.w * target.h > natural.w * natural.h)

  const submit = () => {
    if (!file) return
    task.run(async (ctx) => {
      const body = new FormData()
      body.append("file", file)
      body.append("output_format", format)
      body.append("quality", String(quality))

      if (mode === "optimize") {
        if (maxSide !== "0") body.append("max_dimension", maxSide)
        body.append("keep_metadata", String(keepMetadata))
        return postForm<ImageResponse>("/image/optimize", body, ctx, "Optimizing failed")
      }

      if (by === "scale") {
        body.append("scale", String(scale))
      } else {
        if (w) body.append("width", String(w))
        if (h) body.append("height", String(h))
        body.append("mode", locked ? "fit" : fit)
      }
      body.append("sharpen", sharpen)
      return postForm<ImageResponse>("/image/resize", body, ctx, "Resizing failed")
    })
  }

  const startOver = () => {
    task.reset()
    setFile(null)
  }

  // ---------- Status / result ----------
  if (task.status !== "idle") {
    const r = task.result
    return (
      <TaskView
        tool={mode}
        status={task.status}
        progress={task.progress}
        error={task.error}
        onRetry={task.reset}
        inputExt={ext}
        outputExt={outFormat}
        title={{
          finished: mode === "optimize" ? "Your image is optimized" : "Your image is resized",
          uploading: "Uploading your image",
        }}
        summary={
          file &&
          !r && (
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-tint/[0.04] ring-1 ring-inset ring-tint/10">
              <FileBadge ext={ext} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-fg-subtle mt-0.5">{formatSize(file.size)}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <ArrowRight className="w-4 h-4 text-fg-subtle" />
                <span className="px-2 py-1 rounded-md text-[11px] font-mono font-semibold uppercase text-violet-200 bg-violet-500/15 ring-1 ring-inset ring-violet-400/30">
                  {mode === "resize" && target ? `${target.w}×${target.h}` : outFormat}
                </span>
              </div>
            </div>
          )
        }
      >
        {r && file && (
          <div className="space-y-4">
            <ImageCompare
              file={file}
              jobId={r.job_id}
              width={r.width}
              height={r.height}
              fit={mode === "resize" && by === "size" && !locked ? fit : "fit"}
            />

            <div className="grid grid-cols-2 gap-2">
              <Stat label="Size" before={formatSize(r.original_size)} after={formatSize(r.size)} />
              <Stat
                label="Dimensions"
                before={`${r.original_width}×${r.original_height}`}
                after={`${r.width}×${r.height}`}
              />
            </div>

            {mode === "optimize" && r.saved_percent > 0 && (
              <p className="text-center text-sm text-emerald-300 animate-fade-up">
                {r.saved_percent}% smaller — saved {formatSize(r.original_size - r.size)}
              </p>
            )}
            {mode === "optimize" && r.saved_percent === 0 && r.size === r.original_size && (
              <p className="text-center text-sm text-fg-muted animate-fade-up">
                This image was already well optimized, so it was kept as is.
              </p>
            )}
            {r.warning && (
              <div className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm text-amber-200 bg-amber-500/10 ring-1 ring-inset ring-amber-400/20 animate-fade-up">
                <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{r.warning}</span>
              </div>
            )}

            <DownloadButton path={`/download/${r.job_id}`} fileName={r.download_name} />
            <SecondaryButton onClick={startOver} icon={RotateCcw}>
              Start over
            </SecondaryButton>
          </div>
        )}
      </TaskView>
    )
  }

  // ---------- Form ----------
  return (
    <div className="space-y-5">
      {file ? (
        <SelectedFile
          file={file}
          onRemove={() => setFile(null)}
          aside={
            natural && (
              <span className="shrink-0 text-xs font-mono text-fg-subtle tabular-nums">
                {natural.w}×{natural.h}
              </span>
            )
          }
        />
      ) : (
        <Dropzone
          accept={IMAGE_INPUTS}
          onFiles={(files) => selectFile(files[0])}
          title="Click or drag an image here"
          icon={mode === "optimize" ? ImageDown : ImageUpscale}
        />
      )}

      {validationError && <InlineError>{validationError}</InlineError>}

      {file && mode === "resize" && (
        <div className="animate-fade-up space-y-5">
          <Field label="Resize by">
            <Segmented
              options={[
                { value: "scale", label: "Scale" },
                { value: "size", label: "Exact size" },
              ]}
              value={by}
              onChange={setBy}
            />
          </Field>

          {by === "scale" ? (
            <Field label="Scale" hint={target ? `${target.w}×${target.h}px` : `${scale}×`}>
              <div className="grid grid-cols-5 gap-2">
                {SCALE_PRESETS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScale(s)}
                    aria-pressed={s === scale}
                    className={`h-10 rounded-lg text-xs font-semibold font-mono transition-all ${
                      s === scale
                        ? "text-fg bg-violet-500/20 ring-1 ring-inset ring-violet-400/60 shadow-[0_0_20px] shadow-violet-500/20"
                        : "text-fg-muted bg-tint/[0.03] ring-1 ring-inset ring-tint/10 hover:text-fg hover:bg-tint/[0.06]"
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
              <Slider value={scale} onChange={setScale} min={0.25} max={4} step={0.25} />
            </Field>
          ) : (
            <div className="space-y-4">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Field label="Width" htmlFor="img-width">
                    <input
                      id="img-width"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_DIMENSION}
                      value={width}
                      onChange={(e) => onWidth(e.target.value)}
                      placeholder="px"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                </div>
                <button
                  type="button"
                  onClick={() => setLocked(!locked)}
                  aria-pressed={locked}
                  title={locked ? "Aspect ratio locked" : "Aspect ratio unlocked"}
                  aria-label="Lock aspect ratio"
                  className={`shrink-0 grid place-items-center w-10 h-10 rounded-lg ring-1 ring-inset transition-colors ${
                    locked
                      ? "bg-violet-500/20 ring-violet-400/50 text-violet-200"
                      : "bg-tint/[0.04] ring-tint/10 text-fg-muted hover:text-fg"
                  }`}
                >
                  {locked ? <Link2 className="w-4 h-4" /> : <Unlink2 className="w-4 h-4" />}
                </button>
                <div className="flex-1">
                  <Field label="Height" htmlFor="img-height">
                    <input
                      id="img-height"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_DIMENSION}
                      value={height}
                      onChange={(e) => onHeight(e.target.value)}
                      placeholder="px"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                </div>
              </div>

              {!locked && (
                <Field label="If the shape changes" hint={target ? `${target.w}×${target.h}px` : undefined}>
                  <Segmented options={FIT_OPTIONS} value={fit} onChange={setFit} />
                </Field>
              )}
            </div>
          )}

          <Field label="Sharpen" hint={SHARPEN_HINT[sharpen]}>
            <Segmented options={SHARPEN_OPTIONS} value={sharpen} onChange={setSharpen} />
          </Field>
        </div>
      )}

      {file && mode === "optimize" && (
        <Field label="Max size" hint={maxSide === "0" ? "Keep dimensions" : `Longest side ≤ ${maxSide}px`}>
          <Segmented options={MAX_SIDE_OPTIONS} value={maxSide} onChange={setMaxSide} />
        </Field>
      )}

      {file && (
        <div className="animate-fade-up space-y-5">
          <Field label="Output format" hint={format === "keep" ? outFormat.toUpperCase() : undefined}>
            <Segmented options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
          </Field>

          <Field label="Quality" hint={lossless ? "PNG is lossless" : `${quality} · ${qualityHint(quality)}`}>
            <Slider value={quality} onChange={setQuality} min={1} max={100} disabled={lossless} />
          </Field>

          {mode === "optimize" && (
            <div className="space-y-1.5">
              <Switch checked={keepMetadata} onChange={setKeepMetadata} label="Keep photo info (EXIF)" />
              <p className="text-xs text-fg-subtle">
                {keepMetadata
                  ? "Camera details, date and GPS location stay in the file."
                  : "Camera details and GPS location are removed for privacy."}
              </p>
            </div>
          )}

          {mode === "resize" && upscaling && (
            <p className="text-xs text-fg-subtle">
              Enlarged images are sharpened to stay crisp. Very small or blurry photos will look cleaner, but
              detail that isn&apos;t in the original can&apos;t be added.
            </p>
          )}
        </div>
      )}

      {file && resizeError && <InlineError>{resizeError}</InlineError>}

      {file && (
        <PrimaryButton
          onClick={submit}
          disabled={!!resizeError}
          icon={mode === "optimize" ? ImageDown : ImageUpscale}
        >
          {mode === "optimize"
            ? "Optimize image"
            : target
              ? `Resize to ${target.w}×${target.h}`
              : "Resize image"}
          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      )}
    </div>
  )
}

function Stat({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="rounded-xl p-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10">
      <p className="text-[11px] font-medium uppercase tracking-wider text-fg-subtle">{label}</p>
      <p className="mt-1 text-sm font-mono tabular-nums">
        <span className="text-fg-muted">{before}</span>
        <ArrowRight className="inline w-3 h-3 mx-1 text-fg-subtle" />
        <span className="text-fg">{after}</span>
      </p>
    </div>
  )
}

const BEFORE_FIT: Record<Fit, string> = { fit: "object-contain", fill: "object-cover", stretch: "object-fill" }

/**
 * Before/after slider. The box takes the result's shape; the original is laid
 * out the same way the server resized it, so the two line up when dragging.
 */
function ImageCompare({
  file,
  jobId,
  width,
  height,
  fit,
}: {
  file: File
  jobId: string
  width: number
  height: number
  fit: Fit
}) {
  const [after, setAfter] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [pos, setPos] = useState(50)
  const ext = getExtension(file.name)
  const before = useObjectUrl(PREVIEWABLE.includes(ext) ? file : null)

  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    fetch(`${API_URL}/download/${jobId}`)
      .then((res) => (res.ok ? res.blob() : Promise.reject()))
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setAfter(url)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [jobId])

  if (failed) return null

  const ratio = width / height

  return (
    <div
      className="animate-fade-up relative mx-auto w-full overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10 select-none"
      style={{ aspectRatio: ratio, maxWidth: `min(100%, ${Math.round(380 * ratio)}px)` }}
    >
      {after ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={after} alt="Result" className="absolute inset-0 w-full h-full object-contain" />
          {before && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={before}
                alt="Original"
                className={`absolute inset-0 w-full h-full ${BEFORE_FIT[fit]}`}
                style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
              />
              <div className="pointer-events-none absolute inset-y-0 w-0.5 -ml-px bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]" style={{ left: `${pos}%` }}>
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center w-8 h-8 rounded-full bg-white text-zinc-900 shadow-lg">
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />
                  </svg>
                </div>
              </div>
              <span className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide text-white bg-black/55">
                Before
              </span>
              <span className="pointer-events-none absolute top-2 right-2 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide text-white bg-black/55">
                After
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={pos}
                onChange={(e) => setPos(Number(e.target.value))}
                aria-label="Compare before and after"
                className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
              />
            </>
          )}
        </>
      ) : (
        <div className="absolute inset-0 bg-tint/5 animate-pulse" />
      )}
    </div>
  )
}
