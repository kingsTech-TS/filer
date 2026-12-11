"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import { Copy, Eraser, ImageUp, PenLine, Plus, Signature, Type, X } from "lucide-react"
import Dropzone from "@/components/dropzone"
import { Field, InlineError, PrimaryButton, Segmented, Switch, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { getExtension, validateFile } from "@/lib/files"
import { pageSize, plural, type PdfJob } from "@/lib/pdf"
import { SIGNATURE_FONTS, type SignatureFontId } from "@/lib/signature-fonts"
import { JobResult, Note, PdfPicker, PdfTaskView, RunButton, sendPdf, type PdfHandle } from "@/components/pdf/shared"
import { PageNav, PageStage } from "@/components/pdf/page-stage"

interface Sig {
  blob: Blob
  url: string
  /** width / height */
  aspect: number
}

const INKS = [
  { value: "#111827", label: "Black" },
  { value: "#1d3fae", label: "Blue" },
]

/** Crops a canvas to its non-transparent pixels (plus a little room). */
function trim(src: HTMLCanvasElement, pad = 6): HTMLCanvasElement | null {
  const ctx = src.getContext("2d")!
  const { width, height } = src
  const data = ctx.getImageData(0, 0, width, height).data
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return null
  x0 = Math.max(0, x0 - pad)
  y0 = Math.max(0, y0 - pad)
  x1 = Math.min(width - 1, x1 + pad)
  y1 = Math.min(height - 1, y1 + pad)
  // Keep the file reasonable: at most 1600 px wide
  const scale = Math.min(1, 1600 / (x1 - x0 + 1))
  const out = document.createElement("canvas")
  out.width = Math.max(1, Math.round((x1 - x0 + 1) * scale))
  out.height = Math.max(1, Math.round((y1 - y0 + 1) * scale))
  const octx = out.getContext("2d")!
  octx.imageSmoothingQuality = "high"
  octx.drawImage(src, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, out.width, out.height)
  return out
}

async function toSig(canvas: HTMLCanvasElement | null): Promise<Sig | null> {
  const cropped = canvas && trim(canvas)
  if (!cropped) return null
  const blob = await new Promise<Blob | null>((r) => cropped.toBlob(r, "image/png"))
  if (!blob) return null
  return { blob, url: URL.createObjectURL(blob), aspect: cropped.width / cropped.height }
}

// ---------------- making the signature ----------------

type Stroke = { x: number; y: number; t: number }[]
const PAD_SCALE = 3 // canvas pixels per CSS pixel, for a crisp signature

function DrawPad({ color, onChange }: { color: string; onChange: (canvas: HTMLCanvasElement | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const live = useRef<Stroke | null>(null)
  const [empty, setEmpty] = useState(true)

  const redraw = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    const base = 2.6 * PAD_SCALE
    for (const s of [...strokes.current, ...(live.current ? [live.current] : [])]) {
      if (s.length === 1) {
        ctx.beginPath()
        ctx.arc(s[0].x, s[0].y, base / 2, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      // Smooth curve through midpoints; faster strokes get a little thinner, like a pen
      let width = base
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1]
        const b = s[i]
        const speed = Math.hypot(b.x - a.x, b.y - a.y) / PAD_SCALE / Math.max(1, b.t - a.t)
        width = width * 0.7 + base * Math.min(1.25, Math.max(0.55, 1.3 - speed * 0.35)) * 0.3
        const m0 = i === 1 ? a : { x: (s[i - 2].x + a.x) / 2, y: (s[i - 2].y + a.y) / 2 }
        const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        ctx.lineWidth = width
        ctx.beginPath()
        ctx.moveTo(m0.x, m0.y)
        ctx.quadraticCurveTo(a.x, a.y, m1.x, m1.y)
        if (i === s.length - 1) ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
    }
  }

  // Size the canvas to its box; redraw in the new color
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!canvas.width) {
      canvas.width = canvas.clientWidth * PAD_SCALE
      canvas.height = canvas.clientHeight * PAD_SCALE
    }
    redraw()
    if (strokes.current.length) onChange(canvas)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
      y: ((e.clientY - r.top) / r.height) * e.currentTarget.height,
      t: e.timeStamp,
    }
  }

  const clear = () => {
    strokes.current = []
    redraw()
    setEmpty(true)
    onChange(null)
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-xl bg-white ring-1 ring-inset ring-tint/15 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block w-full h-44 touch-none cursor-crosshair"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            live.current = [point(e)]
            redraw()
          }}
          onPointerMove={(e) => {
            if (!live.current) return
            const p = point(e)
            const last = live.current[live.current.length - 1]
            if (Math.hypot(p.x - last.x, p.y - last.y) < PAD_SCALE * 1.2) return
            live.current.push(p)
            redraw()
          }}
          onPointerUp={() => {
            if (!live.current) return
            strokes.current.push(live.current)
            live.current = null
            redraw()
            setEmpty(false)
            onChange(canvasRef.current)
          }}
        />
        <div aria-hidden className="pointer-events-none absolute left-6 right-6 bottom-10 border-b border-dashed border-zinc-300" />
        {empty && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-zinc-400">Sign here with your mouse, finger or pen</p>
        )}
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={clear}
          disabled={empty}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium text-fg-3 bg-tint/[0.06] hover:bg-tint/[0.12] hover:text-fg disabled:opacity-40"
        >
          <Eraser className="w-3.5 h-3.5" /> Clear
        </button>
      </div>
    </div>
  )
}

function TypedSignature({
  color,
  onChange,
}: {
  color: string
  onChange: (canvas: HTMLCanvasElement | null) => void
}) {
  const [name, setName] = useState("")
  const [font, setFont] = useState<SignatureFontId>("elegant")
  const style = SIGNATURE_FONTS.find((f) => f.id === font)!

  useEffect(() => {
    const text = name.trim()
    if (!text) {
      onChange(null)
      return
    }
    let alive = true
    const px = 160
    const css = `${style.weight} ${px}px ${style.family}`
    document.fonts.load(css, text).then(() => {
      if (!alive) return
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d")!
      ctx.font = css
      const m = ctx.measureText(text)
      canvas.width = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight + px * 0.6)
      canvas.height = Math.ceil(px * 1.8)
      ctx.font = css
      ctx.fillStyle = color
      ctx.textBaseline = "alphabetic"
      ctx.fillText(text, px * 0.3 + m.actualBoundingBoxLeft, px * 1.25)
      onChange(canvas)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, font, color])

  return (
    <div className="space-y-3">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Type your name"
        maxLength={60}
        className={inputClass}
        autoComplete="name"
      />
      <div className="grid gap-2 sm:grid-cols-3">
        {SIGNATURE_FONTS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFont(f.id)}
            aria-pressed={font === f.id}
            className={`h-20 rounded-xl px-3 bg-white text-3xl truncate ring-inset transition-shadow ${
              font === f.id ? "ring-2 ring-brand" : "ring-1 ring-tint/15 hover:ring-tint/30"
            }`}
            style={{ fontFamily: f.family, fontWeight: f.weight, color }}
            title={f.label}
          >
            {name.trim() || "Your name"}
          </button>
        ))}
      </div>
    </div>
  )
}

function UploadSignature({ onChange }: { onChange: (canvas: HTMLCanvasElement | null) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [clearWhite, setClearWhite] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    if (!file) return
    let alive = true
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      if (!alive) return
      const scale = Math.min(1, 2400 / Math.max(img.width, img.height))
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext("2d")!
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      if (clearWhite) {
        // Paper → transparent, ink stays: fade out light pixels
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const d = data.data
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          const keep = Math.min(1, Math.max(0, (225 - lum) / 90))
          d[i + 3] = Math.round(d[i + 3] * keep)
        }
        ctx.putImageData(data, 0, 0)
      }
      setPreview(canvas.toDataURL("image/png"))
      onChange(canvas)
    }
    img.onerror = () => alive && setError("That image couldn't be read")
    img.src = url
    return () => {
      alive = false
      URL.revokeObjectURL(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, clearWhite])

  return (
    <div className="space-y-3">
      {!file ? (
        <Dropzone
          accept={["png", "jpg", "jpeg", "webp"]}
          onFiles={(f) => {
            const err = validateFile(f[0], ["png", "jpg", "jpeg", "webp"])
            setError(err)
            if (!err) {
              setFile(f[0])
              setClearWhite(getExtension(f[0].name) !== "png")
            }
          }}
          icon={ImageUp}
          title="Click or drag a picture of your signature"
          hint="A PNG with a transparent background works best; a photo or scan works too."
        />
      ) : (
        <div className="space-y-3">
          <div className="relative grid place-items-center min-h-32 rounded-xl bg-white bg-checker ring-1 ring-inset ring-tint/15 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {preview && <img src={preview} alt="Your signature" className="max-h-40 max-w-full object-contain" />}
            <button
              type="button"
              onClick={() => {
                setFile(null)
                setPreview(null)
                onChange(null)
              }}
              aria-label="Remove picture"
              className="absolute top-2 right-2 p-1.5 rounded-md text-zinc-500 hover:text-rose-500 hover:bg-rose-500/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <Switch checked={clearWhite} onChange={setClearWhite} label="Remove the white paper behind it" />
        </div>
      )}
      {error && <InlineError>{error}</InlineError>}
    </div>
  )
}

function SignatureMaker({ onDone, onCancel }: { onDone: (sig: Sig) => void; onCancel?: () => void }) {
  const [mode, setMode] = useState<"draw" | "type" | "upload">("draw")
  const [color, setColor] = useState(INKS[0].value)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [busy, setBusy] = useState(false)

  return (
    <div className="space-y-4 rounded-2xl p-4 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08] animate-fade-up">
      <Segmented
        options={[
          { value: "draw", label: "Draw", icon: PenLine },
          { value: "type", label: "Type", icon: Type },
          { value: "upload", label: "Upload", icon: ImageUp },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m)
          setCanvas(null)
        }}
      />
      {mode !== "upload" && (
        <Field label="Ink">
          <div className="flex gap-2">
            {INKS.map((ink) => (
              <button
                key={ink.value}
                type="button"
                onClick={() => setColor(ink.value)}
                aria-pressed={color === ink.value}
                className={`inline-flex items-center gap-2 h-8 px-3 rounded-lg text-xs font-medium ring-inset transition-colors ${
                  color === ink.value ? "ring-2 ring-brand text-fg" : "ring-1 ring-tint/10 text-fg-muted hover:text-fg"
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: ink.value }} />
                {ink.label}
              </button>
            ))}
          </div>
        </Field>
      )}
      <div key={mode}>
        {mode === "draw" && <DrawPad color={color} onChange={setCanvas} />}
        {mode === "type" && <TypedSignature color={color} onChange={setCanvas} />}
        {mode === "upload" && <UploadSignature onChange={setCanvas} />}
      </div>
      <div className="flex gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-11 px-4 rounded-xl text-sm font-medium text-fg-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.08]"
          >
            Cancel
          </button>
        )}
        <div className="flex-1">
          <PrimaryButton
            icon={Signature}
            disabled={!canvas || busy}
            onClick={async () => {
              setBusy(true)
              const sig = await toSig(canvas)
              setBusy(false)
              if (sig) onDone(sig)
            }}
          >
            Use this signature
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

// ---------------- placing it ----------------

interface Placement {
  id: number
  page: number
  /** Top-left and width, as fractions of the displayed page. */
  x: number
  y: number
  width: number
}

let nextId = 1

function PlacedSig({
  p,
  sig,
  ratio,
  onChange,
  onRemove,
}: {
  p: Placement
  sig: Sig
  /** page width / page height */
  ratio: number
  onChange: (p: Placement) => void
  onRemove: () => void
}) {
  const action = useRef<{ kind: "move" | "size"; sx: number; sy: number; base: Placement; pw: number; ph: number } | null>(null)
  const heightOf = (width: number) => (width * ratio) / sig.aspect

  const start = (kind: "move" | "size") => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const page = (e.currentTarget.closest("[data-page]") as HTMLElement).getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    action.current = { kind, sx: e.clientX, sy: e.clientY, base: p, pw: page.width, ph: page.height }
  }
  const moveP = (e: React.PointerEvent<HTMLElement>) => {
    const a = action.current
    if (!a) return
    const dx = (e.clientX - a.sx) / a.pw
    const dy = (e.clientY - a.sy) / a.ph
    if (a.kind === "move") {
      const h = heightOf(a.base.width)
      onChange({
        ...a.base,
        x: Math.min(1 - a.base.width, Math.max(0, a.base.x + dx)),
        y: Math.min(1 - h, Math.max(0, a.base.y + dy)),
      })
    } else {
      const maxW = Math.min(1 - a.base.x, ((1 - a.base.y) * sig.aspect) / ratio)
      onChange({ ...a.base, width: Math.min(maxW, Math.max(0.04, a.base.width + dx)) })
    }
  }
  const end = () => {
    action.current = null
  }

  return (
    <div
      className="group absolute cursor-move touch-none outline-1 outline-dashed outline-violet-500/70 hover:outline-2 hover:bg-violet-500/5"
      style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.width * 100}%`, aspectRatio: sig.aspect }}
      onPointerDown={start("move")}
      onPointerMove={moveP}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.02 : 0.004
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault()
          onRemove()
        } else if (d) {
          e.preventDefault()
          onChange({
            ...p,
            x: Math.min(1 - p.width, Math.max(0, p.x + d[0])),
            y: Math.min(1 - heightOf(p.width), Math.max(0, p.y + d[1])),
          })
        }
      }}
      tabIndex={0}
      aria-label="Signature. Drag or use the arrow keys to move it; drag the corner to resize."
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={sig.url} alt="" draggable={false} className="w-full h-full pointer-events-none select-none" />
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
        aria-label="Remove this signature"
        className="absolute -top-3 -left-3 grid place-items-center w-6 h-6 rounded-full bg-rose-500 text-white shadow"
      >
        <X className="w-3.5 h-3.5" strokeWidth={3} />
      </button>
      <span
        onPointerDown={start("size")}
        onPointerMove={moveP}
        onPointerUp={end}
        onPointerCancel={end}
        aria-hidden
        className="absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-violet-500 ring-2 ring-white cursor-nwse-resize"
      />
    </div>
  )
}

export function SignPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob & { signatures: number }>()
  const [sig, setSig] = useState<Sig | null>(null)
  const [making, setMaking] = useState(false)
  const [placements, setPlacements] = useState<Placement[]>([])
  const [page, setPage] = useState(0)

  useEffect(() => () => void (sig && URL.revokeObjectURL(sig.url)), [sig])

  const place = async (pages: number[]) => {
    if (!sig || !pdf.doc) return
    const doc = pdf.doc
    const added: Placement[] = []
    for (const i of pages) {
      const { width: w, height: h } = await pageSize(doc, i)
      // About 4.5 cm wide, near the bottom right, like a signature line
      let width = Math.min(0.45, 128 / w)
      let height = (width * w) / sig.aspect / h
      if (height > 0.25) {
        width *= 0.25 / height
        height = 0.25
      }
      added.push({ id: nextId++, page: i, width, x: 0.92 - width, y: 0.92 - height })
    }
    setPlacements((list) => [...list.filter((p) => !(pages.length > 1 && pages.includes(p.page))), ...added])
  }

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "PDF signed" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <Note>
              Signed on {plural(new Set(placements.map((p) => p.page)).size, "page")}. This places a picture of your signature; it isn&apos;t
              a certificate-based digital signature.
            </Note>
          </JobResult>
        )}
      </PdfTaskView>
    )
  }

  const doc = pdf.doc
  const onPage = placements.filter((p) => p.page === page)

  return (
    <div className="space-y-4">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && doc && (
        <>
          {!sig || making ? (
            <SignatureMaker
              onDone={(s) => {
                // Signatures already placed keep their spot and width, and take the new shape
                setSig(s)
                setMaking(false)
              }}
              onCancel={sig ? () => setMaking(false) : undefined}
            />
          ) : (
            <div className="flex items-center gap-3 rounded-2xl p-3 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
              <div className="grid place-items-center w-32 h-14 shrink-0 rounded-lg bg-white ring-1 ring-tint/10 p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sig.url} alt="Your signature" className="max-w-full max-h-full object-contain" />
              </div>
              <div className="min-w-0 flex-1 text-xs text-fg-subtle">
                Drag it into place on the page, and drag its corner to resize.
              </div>
              <button
                type="button"
                onClick={() => setMaking(true)}
                className="shrink-0 h-8 px-3 rounded-lg text-xs font-medium text-fg-3 bg-tint/[0.06] hover:bg-tint/[0.12] hover:text-fg"
              >
                Change
              </button>
            </div>
          )}

          {sig && !making && (
            <>
              <PageNav index={page} count={pdf.pages} onChange={setPage} />
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void place([page])}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium text-navy bg-brand hover:bg-violet-400"
                >
                  <Plus className="w-4 h-4" /> Add to this page
                </button>
                {pdf.pages > 1 && (
                  <button
                    type="button"
                    onClick={() => void place(Array.from({ length: pdf.pages }, (_, i) => i))}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium text-fg-3 bg-tint/[0.06] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.12] hover:text-fg"
                  >
                    <Copy className="w-4 h-4" /> Add to every page
                  </button>
                )}
              </div>
              <div className="rounded-2xl p-3 sm:p-5 bg-zinc-200/60 dark:bg-black/30">
                <PageStage doc={doc} index={page}>
                  {(box) => (
                    <div data-page className="absolute inset-0">
                      {onPage.map((p) => (
                        <PlacedSig
                          key={p.id}
                          p={p}
                          sig={sig}
                          ratio={box.w / box.h}
                          onChange={(next) => setPlacements((list) => list.map((x) => (x.id === p.id ? next : x)))}
                          onRemove={() => setPlacements((list) => list.filter((x) => x.id !== p.id))}
                        />
                      ))}
                    </div>
                  )}
                </PageStage>
              </div>
              <p className="text-center text-xs text-fg-subtle">
                {placements.length
                  ? `${plural(placements.length, "signature")} on ${plural(new Set(placements.map((p) => p.page)).size, "page")}`
                  : "Add the signature to a page to place it."}
              </p>
              <RunButton
                pdf={pdf}
                icon={Signature}
                disabled={!placements.length}
                onClick={() =>
                  task.run((ctx) =>
                    sendPdf<PdfJob & { signatures: number }>(
                      "/pdf/sign",
                      pdf,
                      {
                        signature: [sig.blob, "signature.png"],
                        placements: JSON.stringify(
                          placements.map((p) => ({ page: p.page + 1, x: p.x, y: p.y, width: p.width })),
                        ),
                      },
                      ctx,
                      "Couldn't sign that PDF",
                    ),
                  )
                }
              >
                Sign PDF
              </RunButton>
            </>
          )}
        </>
      )}
    </div>
  )
}
