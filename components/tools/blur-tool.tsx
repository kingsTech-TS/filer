"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowRight, Droplets, Eye, RotateCcw } from "lucide-react"
import Dropzone from "@/components/dropzone"
import SelectedFile from "@/components/selected-file"
import TaskView from "@/components/task-view"
import DownloadButton from "@/components/download-button"
import JobImage from "@/components/job-image"
import { Field, InlineError, PrimaryButton, SecondaryButton, Segmented, Slider } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { useObjectUrl } from "@/hooks/use-object-url"
import { postForm } from "@/lib/api"
import { formatSize, getExtension, validateFile } from "@/lib/files"

// Must match services/image_service.py and effects_service.py in filer-api
const IMAGE_INPUTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif"]
const PREVIEWABLE = ["png", "jpg", "jpeg", "webp", "gif", "bmp"]
const BLUR_RANGE = [0.1, 25] as const
const BRIGHTNESS_RANGE = [-80, 80] as const

type OutputFormat = "keep" | "jpg" | "png" | "webp"

interface BlurResponse {
  job_id: string
  download_name: string
  width: number
  height: number
  original_size: number
  size: number
}

const PRESETS = [
  { label: "Soft", amount: 1 },
  { label: "Medium", amount: 3 },
  { label: "Strong", amount: 8 },
  { label: "Heavy", amount: 15 },
]

function effectiveFormat(choice: OutputFormat, ext: string) {
  if (choice !== "keep") return choice
  const e = ext === "jpeg" ? "jpg" : ext
  return ["jpg", "png", "webp"].includes(e) ? e : "png"
}

export default function BlurTool() {
  const task = useTask<BlurResponse>()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [amount, setAmount] = useState(3)
  const [brightness, setBrightness] = useState(0)
  const [format, setFormat] = useState<OutputFormat>("keep")
  const [quality, setQuality] = useState(90)
  const ext = file ? getExtension(file.name) : ""
  const out = effectiveFormat(format, ext)

  const select = (f: File) => {
    const err = validateFile(f, IMAGE_INPUTS)
    setError(err)
    if (!err) setFile(f)
  }

  const submit = () => {
    if (!file) return
    task.run(async (ctx) => {
      const body = new FormData()
      body.append("file", file)
      body.append("amount", String(amount))
      body.append("brightness", String(brightness))
      body.append("output_format", format)
      body.append("quality", String(quality))
      return postForm<BlurResponse>("/image/blur", body, ctx, "Blurring failed")
    })
  }

  if (task.status !== "idle") {
    const r = task.result
    return (
      <TaskView
        tool="blur"
        status={task.status}
        progress={task.progress}
        error={task.error}
        onRetry={task.reset}
        inputExt={ext}
        outputExt={out}
        title={{ finished: "Your image is blurred", uploading: "Uploading your image" }}
      >
        {r && (
          <div className="space-y-4">
            <JobImage jobId={r.job_id} alt="Blurred image" width={r.width} height={r.height} />
            <p className="text-center text-sm text-fg-muted">
              {r.width}×{r.height} · {formatSize(r.size)}
            </p>
            <DownloadButton path={`/download/${r.job_id}`} fileName={r.download_name} />
            <SecondaryButton
              onClick={() => {
                task.reset()
                setFile(null)
              }}
              icon={RotateCcw}
            >
              Blur another image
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
          <BlurPreview file={file} amount={amount} brightness={brightness} />
        </>
      ) : (
        <Dropzone
          accept={IMAGE_INPUTS}
          onFiles={(f) => select(f[0])}
          title="Click or drag an image here"
          hint="Blur a whole photo for a background or wallpaper"
          icon={Droplets}
        />
      )}
      {error && <InlineError>{error}</InlineError>}

      {file && (
        <div className="animate-fade-up space-y-5">
          <Field label="Blur" hint={`${amount}% of the image`}>
            <div className="grid grid-cols-4 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setAmount(p.amount)}
                  aria-pressed={amount === p.amount}
                  className={`h-9 rounded-lg text-xs font-semibold transition-all ${
                    amount === p.amount
                      ? "text-fg bg-violet-500/20 ring-1 ring-inset ring-violet-400/60"
                      : "text-fg-muted bg-tint/[0.03] ring-1 ring-inset ring-tint/10 hover:text-fg hover:bg-tint/[0.06]"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Slider value={amount} onChange={setAmount} min={BLUR_RANGE[0]} max={BLUR_RANGE[1]} step={0.1} />
          </Field>
          <Field
            label="Brightness"
            hint={brightness === 0 ? "Unchanged" : brightness < 0 ? `${-brightness}% darker` : `${brightness}% brighter`}
          >
            <Slider value={brightness} onChange={setBrightness} min={BRIGHTNESS_RANGE[0]} max={BRIGHTNESS_RANGE[1]} step={5} />
            <p className="text-xs text-fg-subtle">Darken a background so text on top of it is easier to read.</p>
          </Field>
          <Field label="Output format" hint={format === "keep" ? out.toUpperCase() : undefined}>
            <Segmented
              options={[
                { value: "keep", label: "Same" },
                { value: "jpg", label: "JPG" },
                { value: "png", label: "PNG" },
                { value: "webp", label: "WebP" },
              ]}
              value={format}
              onChange={setFormat}
            />
          </Field>
          {out !== "png" && (
            <Field label="Quality" hint={quality}>
              <Slider value={quality} onChange={setQuality} min={1} max={100} />
            </Field>
          )}
          <PrimaryButton onClick={submit} icon={Droplets}>
            Blur image
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </PrimaryButton>
        </div>
      )}
    </div>
  )
}

/** Longest side of the preview canvas. */
const PREVIEW_MAX = 900

/**
 * Live preview. The picture is drawn with its edge pixels stretched outward
 * (as Pillow does), then blurred with CSS and cropped back, so the edges don't
 * fade the way a plain CSS blur would. Brightness is the same multiply.
 */
function BlurPreview({ file, amount, brightness }: { file: File; amount: number; brightness: number }) {
  const ext = getExtension(file.name)
  const url = useObjectUrl(PREVIEWABLE.includes(ext) ? file : null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState<{ url: string; el: HTMLImageElement } | null>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  const [original, setOriginal] = useState(false)

  useEffect(() => {
    if (!url) return
    const el = new Image()
    el.onload = () => setImg({ url, el })
    el.src = url
    return () => {
      el.onload = null
    }
  }, [url])

  const ready = img && img.url === url ? img.el : null
  const w = ready?.naturalWidth ?? 1
  const h = ready?.naturalHeight ?? 1
  // Room for the blur to spread: 3σ at the strongest setting
  const k = Math.min(1, PREVIEW_MAX / Math.max(w, h))
  const pad = Math.ceil(3 * (BLUR_RANGE[1] / 100) * Math.min(w, h) * k)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!ready || !canvas) return
    const cw = Math.max(1, Math.round(w * k))
    const ch = Math.max(1, Math.round(h * k))
    canvas.width = cw + 2 * pad
    canvas.height = ch + 2 * pad
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    // Middle, then the four edges and corners stretched outward
    ctx.drawImage(ready, pad, pad, cw, ch)
    const strip = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) =>
      ctx.drawImage(canvas, sx, sy, sw, sh, dx, dy, dw, dh)
    strip(pad, pad, 1, ch, 0, pad, pad, ch)
    strip(pad + cw - 1, pad, 1, ch, pad + cw, pad, pad, ch)
    strip(0, pad, cw + 2 * pad, 1, 0, 0, cw + 2 * pad, pad)
    strip(0, pad + ch - 1, cw + 2 * pad, 1, 0, pad + ch, cw + 2 * pad, pad)
  }, [ready, w, h, k, pad])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const ro = new ResizeObserver(([e]) => setBoxWidth(e.contentRect.width))
    ro.observe(box)
    return () => ro.disconnect()
  }, [ready])

  if (!url) {
    return <p className="text-center text-xs text-fg-subtle">There&apos;s no preview for .{ext} files, but it can still be blurred.</p>
  }
  if (!ready) return <div className="h-64 rounded-2xl bg-tint/5 animate-pulse" />

  const ratio = w / h
  // σ in screen pixels: amount% of the shorter side as shown
  const shown = boxWidth / w
  const sigma = (amount / 100) * Math.min(w, h) * shown
  const padShown = pad / k * shown

  return (
    <div className="space-y-2">
      <div
        ref={boxRef}
        className="relative mx-auto w-full overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10"
        style={{ aspectRatio: ratio, maxWidth: `min(100%, ${Math.round(360 * ratio)}px)` }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Blur preview"
          className="absolute max-w-none"
          style={{
            left: -padShown,
            top: -padShown,
            width: boxWidth + 2 * padShown,
            height: boxWidth / ratio + 2 * padShown,
            filter: original ? undefined : `blur(${sigma}px) brightness(${1 + brightness / 100})`,
          }}
        />
      </div>
      <div className="flex justify-center">
        <button
          type="button"
          onPointerDown={() => setOriginal(true)}
          onPointerUp={() => setOriginal(false)}
          onPointerLeave={() => setOriginal(false)}
          onKeyDown={(e) => e.key === " " && setOriginal(true)}
          onKeyUp={() => setOriginal(false)}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-fg-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:text-fg select-none"
        >
          <Eye className="w-3.5 h-3.5" /> Hold to see the original
        </button>
      </div>
    </div>
  )
}
