"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import { ArrowDown, Image as ImageIcon, LoaderCircle, RotateCcw, Stamp, Type, Upload } from "lucide-react"
import Dropzone from "@/components/dropzone"
import SelectedFile from "@/components/selected-file"
import {
  ColorField,
  Field,
  InlineError,
  SecondaryButton,
  Segmented,
  Slider,
  Switch,
  inputClass,
} from "@/components/controls"
import { ApiError } from "@/lib/api"
import { getExtension, validateFile } from "@/lib/files"
import { EDIT_INPUTS, MAX_PIXELS, diffMask, outputOf, saveEdit, type Rect } from "@/lib/image-edit"

const LOGO_INPUTS = ["png", "jpg", "jpeg", "webp", "svg"]
/** Font files a browser can load (same list filer-api's font uploads take, minus .ttc). */
const FONT_INPUTS = ["ttf", "otf", "woff", "woff2"]
const MAX_FONT_MB = 5
const MAX_TEXT = 80

type Kind = "text" | "image"
type BuiltInFont = "sans" | "serif" | "mono" | "script"
type FontKey = BuiltInFont | "custom"

const FONTS: Record<BuiltInFont, { label: string; stack: string }> = {
  sans: { label: "Sans", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' },
  serif: { label: "Serif", stack: 'Georgia, "Times New Roman", serif' },
  mono: { label: "Mono", stack: 'ui-monospace, Menlo, Consolas, "Courier New", monospace' },
  script: { label: "Script", stack: '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive' },
}

interface Spec {
  kind: Kind
  /** Center of the watermark, as a fraction of the image (0–1). */
  cx: number
  cy: number
  /** Degrees, clockwise. */
  rotation: number
  /** 0–1 */
  opacity: number
  // Text
  text: string
  font: FontKey
  bold: boolean
  color: string
  /** Font size, as a percentage of the image's shorter side. */
  textSize: number
  shadow: boolean
  /** The name the uploaded font is registered under, once it has loaded. */
  customFamily: string | null
  // Image
  /** Logo width, as a percentage of the image's width. */
  logoWidth: number
}

const DEFAULT_SPEC: Spec = {
  kind: "text",
  cx: 0.5,
  cy: 0.5,
  rotation: 0,
  opacity: 0.7,
  text: "© Your name",
  font: "sans",
  bold: true,
  color: "#ffffff",
  textSize: 6,
  shadow: true,
  customFamily: null,
  logoWidth: 25,
}

const TEXT_SIZE = { min: 1, max: 30 }
const LOGO_WIDTH = { min: 2, max: 100 }
/** Gap from the edge used by the position presets, as a fraction of the shorter side. */
const MARGIN = 0.04

const POSITIONS = [
  ["tl", "Top left"], ["tc", "Top"], ["tr", "Top right"],
  ["ml", "Left"], ["mc", "Center"], ["mr", "Right"],
  ["bl", "Bottom left"], ["bc", "Bottom"], ["br", "Bottom right"],
] as const

type Logo = { img: HTMLImageElement; w: number; h: number }

let measurer: CanvasRenderingContext2D | null = null
function measureCtx() {
  measurer ??= document.createElement("canvas").getContext("2d")!
  return measurer
}

function fontPx(spec: Spec, W: number, H: number) {
  return Math.max(1, (spec.textSize / 100) * Math.min(W, H))
}

function fontOf(spec: Spec, px: number) {
  // Until an uploaded font has loaded, Sans stands in for it
  const stack =
    spec.font === "custom"
      ? spec.customFamily
        ? `"${spec.customFamily}", ${FONTS.sans.stack}`
        : FONTS.sans.stack
      : FONTS[spec.font].stack
  return `${spec.bold ? 700 : 400} ${px}px ${stack}`
}

let fontCount = 0

/** Unrotated size of the watermark in image pixels. */
function sizeOf(spec: Spec, W: number, H: number, logo: Logo | null): { w: number; h: number } {
  if (spec.kind === "image") {
    if (!logo) return { w: 0, h: 0 }
    const w = (spec.logoWidth / 100) * W
    return { w, h: (w * logo.h) / logo.w }
  }
  const px = fontPx(spec, W, H)
  const ctx = measureCtx()
  ctx.font = fontOf(spec, px)
  ctx.textAlign = "center" // measured the way it's drawn, so left/right are from the center
  const m = ctx.measureText(spec.text)
  // Slanted or swashy fonts can draw past their advance width; the text is centered on
  // the advance, so allow for the larger overhang on both sides
  const ink = 2 * Math.max(m.actualBoundingBoxLeft, m.actualBoundingBoxRight)
  return { w: Math.max(m.width, ink), h: px * 1.25 }
}

function drawWatermark(ctx: CanvasRenderingContext2D, spec: Spec, W: number, H: number, logo: Logo | null) {
  const { w, h } = sizeOf(spec, W, H, logo)
  if (!w || !h) return
  ctx.save()
  ctx.translate(spec.cx * W, spec.cy * H)
  ctx.rotate((spec.rotation * Math.PI) / 180)
  ctx.globalAlpha = spec.opacity
  if (spec.kind === "image") {
    ctx.drawImage(logo!.img, -w / 2, -h / 2, w, h)
  } else {
    const px = fontPx(spec, W, H)
    ctx.font = fontOf(spec, px)
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillStyle = spec.color
    if (spec.shadow) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)"
      ctx.shadowBlur = px * 0.08
      ctx.shadowOffsetY = px * 0.03
    }
    ctx.fillText(spec.text, 0, 0)
  }
  ctx.restore()
}

/** The part of the image the watermark can touch (rotation and shadow included), clamped to the image. */
function affectedArea(spec: Spec, W: number, H: number, logo: Logo | null): Rect | null {
  const { w, h } = sizeOf(spec, W, H, logo)
  if (!w || !h) return null
  const a = (spec.rotation * Math.PI) / 180
  const bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))
  const bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))
  // Room for the shadow and for glyphs that reach past their measured box
  const pad = spec.kind === "text" ? fontPx(spec, W, H) * 0.35 + 4 : 2
  const x0 = Math.max(0, Math.floor(spec.cx * W - bw / 2 - pad))
  const y0 = Math.max(0, Math.floor(spec.cy * H - bh / 2 - pad))
  const x1 = Math.min(W, Math.ceil(spec.cx * W + bw / 2 + pad))
  const y1 = Math.min(H, Math.ceil(spec.cy * H + bh / 2 + pad))
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export default function AddWatermark() {
  const [file, setFile] = useState<File | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [spec, setSpec] = useState<Spec>(DEFAULT_SPEC)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logo, setLogo] = useState<Logo | null>(null)
  const [fontFile, setFontFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const baseRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const drag = useRef<
    | { kind: "move"; dx: number; dy: number }
    | { kind: "resize"; startDist: number; startSize: number }
    | null
  >(null)

  const update = (patch: Partial<Spec>) => setSpec((s) => ({ ...s, ...patch }))

  // Load the photo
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
      requestAnimationFrame(() => {
        const base = baseRef.current
        const overlay = overlayRef.current
        if (!base || !overlay) return
        base.width = overlay.width = w
        base.height = overlay.height = h
        base.getContext("2d")!.drawImage(img, 0, 0)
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

  // Load the logo (the object URL stays alive while the logo is in use)
  useEffect(() => {
    if (!logoFile) return
    let cancelled = false
    const url = URL.createObjectURL(logoFile)
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      // SVGs without a set size report 0×0: draw them square
      setLogo({ img, w: img.naturalWidth || 512, h: img.naturalHeight || 512 })
    }
    img.onerror = () => {
      if (cancelled) return
      setError("This logo couldn't be opened. Try a PNG, JPG, WebP or SVG.")
      setLogoFile(null)
    }
    img.src = url
    return () => {
      cancelled = true
      setLogo(null)
      URL.revokeObjectURL(url)
    }
  }, [logoFile])

  // Load an uploaded font into the page so the canvas can draw with it
  useEffect(() => {
    if (!fontFile) return
    let cancelled = false
    let face: FontFace | null = null
    const family = `filer-watermark-font-${++fontCount}`
    fontFile
      .arrayBuffer()
      .then((data) => {
        face = new FontFace(family, data)
        return face.load()
      })
      .then((loaded) => {
        if (cancelled) return
        document.fonts.add(loaded)
        setSpec((s) => ({ ...s, customFamily: family }))
      })
      .catch(() => {
        if (cancelled) return
        setError("Couldn't read that font file; it may be damaged or not a font. Try a .ttf or .otf version of it.")
        setFontFile(null)
      })
    return () => {
      cancelled = true
      if (face) document.fonts.delete(face)
      setSpec((s) => ({ ...s, customFamily: null }))
    }
  }, [fontFile])

  // Redraw the watermark preview whenever something changes
  useEffect(() => {
    const c = overlayRef.current
    if (!c || !size || c.width !== size.w) return
    const ctx = c.getContext("2d")!
    ctx.clearRect(0, 0, c.width, c.height)
    drawWatermark(ctx, spec, size.w, size.h, logo)
  }, [spec, logo, size])

  const selectFile = (f: File) => {
    const err = validateFile(f, EDIT_INPUTS)
    setError(err)
    if (err) return
    setSize(null)
    setFile(f)
  }

  const selectFont = (f: File) => {
    const ext = getExtension(f.name)
    const err = !FONT_INPUTS.includes(ext)
      ? `That isn't a font file we can use. Try ${FONT_INPUTS.map((e) => "." + e).join(", ")}.`
      : f.size > MAX_FONT_MB * 1024 * 1024
        ? `Font files can be up to ${MAX_FONT_MB} MB.`
        : null
    setError(err)
    if (err) return
    setFontFile(f)
  }

  const selectLogo = (f: File) => {
    const err = validateFile(f, LOGO_INPUTS)
    setError(err)
    if (err) return
    setLogoFile(f)
  }

  const reset = () => {
    setFile(null)
    setSize(null)
    setError(null)
  }

  const box = size ? sizeOf(spec, size.w, size.h, logo) : { w: 0, h: 0 }
  const visible = box.w > 0 && box.h > 0

  // ---------- Moving & resizing ----------
  const toImage = (e: React.PointerEvent) => {
    const r = frameRef.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const startMove = (e: React.PointerEvent<HTMLElement>, jump: boolean) => {
    if (e.button !== 0 || !size) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toImage(e)
    if (jump) {
      update({ cx: clamp(p.x, 0, 1), cy: clamp(p.y, 0, 1) })
      drag.current = { kind: "move", dx: 0, dy: 0 }
    } else {
      drag.current = { kind: "move", dx: spec.cx - p.x, dy: spec.cy - p.y }
    }
  }

  const startResize = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !size) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toImage(e)
    const dist = Math.hypot((p.x - spec.cx) * size.w, (p.y - spec.cy) * size.h)
    drag.current = {
      kind: "resize",
      startDist: Math.max(1, dist),
      startSize: spec.kind === "image" ? spec.logoWidth : spec.textSize,
    }
  }

  const onDrag = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !size) return
    const p = toImage(e)
    if (d.kind === "move") {
      update({ cx: clamp(p.x + d.dx, 0, 1), cy: clamp(p.y + d.dy, 0, 1) })
      return
    }
    // Distance from the center doesn't depend on rotation, so the handle works at any angle
    const dist = Math.hypot((p.x - spec.cx) * size.w, (p.y - spec.cy) * size.h)
    const next = (d.startSize * dist) / d.startDist
    if (spec.kind === "image") update({ logoWidth: clamp(next, LOGO_WIDTH.min, LOGO_WIDTH.max) })
    else update({ textSize: clamp(next, TEXT_SIZE.min, TEXT_SIZE.max) })
  }

  const endDrag = () => {
    drag.current = null
  }

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    }
    const m = moves[e.key]
    if (!m) return
    e.preventDefault()
    update({ cx: clamp(spec.cx + m[0], 0, 1), cy: clamp(spec.cy + m[1], 0, 1) })
  }

  const place = (pos: (typeof POSITIONS)[number][0]) => {
    if (!size || !visible) return
    const m = MARGIN * Math.min(size.w, size.h)
    const a = (spec.rotation * Math.PI) / 180
    const bw = Math.abs(box.w * Math.cos(a)) + Math.abs(box.h * Math.sin(a))
    const bh = Math.abs(box.w * Math.sin(a)) + Math.abs(box.h * Math.cos(a))
    const col = pos[1] === "l" ? (m + bw / 2) / size.w : pos[1] === "r" ? 1 - (m + bw / 2) / size.w : 0.5
    const row = pos[0] === "t" ? (m + bh / 2) / size.h : pos[0] === "b" ? 1 - (m + bh / 2) / size.h : 0.5
    update({ cx: clamp(col, 0, 1), cy: clamp(row, 0, 1) })
  }

  // ---------- Saving ----------
  const download = async () => {
    const base = baseRef.current
    if (!base || !file || !size) return
    const area = affectedArea(spec, size.w, size.h, logo)
    if (!area) return setError(spec.kind === "text" ? "Type some text first." : "Choose a logo first.")
    setSaving(true)
    setError(null)
    try {
      // Full edited image (also what's saved if the server can't be reached)
      const out = document.createElement("canvas")
      out.width = size.w
      out.height = size.h
      const ctx = out.getContext("2d")!
      ctx.drawImage(base, 0, 0)
      drawWatermark(ctx, spec, size.w, size.h, logo)

      const before = base.getContext("2d")!.getImageData(area.x, area.y, area.w, area.h)
      const after = ctx.getImageData(area.x, area.y, area.w, area.h)
      const changed = diffMask(before, after)
      if (!changed.includes(1)) {
        setError("The watermark isn't on the image. Move it inside, or raise the opacity.")
        return
      }
      await saveEdit({ file, canvas: out, area, changed, suffix: "watermarked" })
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
        <Dropzone accept={EDIT_INPUTS} onFiles={(files) => selectFile(files[0])} title="Click or drag an image here" icon={Stamp} />
        {error && <InlineError>{error}</InlineError>}
        <ol className="grid gap-2 sm:grid-cols-3 text-sm text-fg-subtle">
          {["Upload a photo", "Add text or a logo", "Place it and download"].map((t, i) => (
            <li key={t} className="flex items-center gap-2 rounded-xl px-3 py-2.5 bg-tint/[0.03] ring-1 ring-inset ring-tint/10">
              <span className="grid place-items-center w-5 h-5 shrink-0 rounded-full bg-brand/15 text-[11px] font-semibold text-brand">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>
      </div>
    )
  }

  const ratio = size ? size.w / size.h : 1
  const sizeValue = spec.kind === "image" ? spec.logoWidth : spec.textSize

  return (
    <div className="space-y-5">
      <SelectedFile file={file} onRemove={reset} disabled={saving} />

      <div
        ref={frameRef}
        className="animate-fade-up relative mx-auto w-full overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10 select-none touch-none"
        style={{ aspectRatio: ratio, maxWidth: `min(100%, ${Math.round(460 * ratio)}px)` }}
        onPointerMove={onDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <canvas ref={baseRef} className="absolute inset-0 w-full h-full" />
        <canvas
          ref={overlayRef}
          className="absolute inset-0 w-full h-full cursor-crosshair"
          onPointerDown={(e) => startMove(e, true)}
        />
        {size && visible && (
          <div
            role="button"
            tabIndex={0}
            aria-label="Watermark. Drag to move, or use the arrow keys"
            onPointerDown={(e) => startMove(e, false)}
            onKeyDown={onKey}
            className="absolute cursor-move outline-none ring-1 ring-white/80 shadow-[0_0_0_1px_rgba(0,0,0,0.45)] focus-visible:ring-2 focus-visible:ring-brand"
            style={{
              left: `${spec.cx * 100}%`,
              top: `${spec.cy * 100}%`,
              width: `${(box.w / size.w) * 100}%`,
              height: `${(box.h / size.h) * 100}%`,
              transform: `translate(-50%, -50%) rotate(${spec.rotation}deg)`,
            }}
          >
            <span
              onPointerDown={startResize}
              title="Drag to resize"
              className="absolute -right-2 -bottom-2 w-4 h-4 rounded-full bg-white ring-2 ring-brand shadow cursor-nwse-resize"
            />
          </div>
        )}
        {!size && <div className="absolute inset-0 bg-tint/5 animate-pulse" />}
      </div>
      <p className="-mt-2 text-center text-xs text-fg-subtle">
        Drag the watermark to move it, or its corner to resize. Click anywhere to place it there.
      </p>

      <Field label="Watermark">
        <Segmented
          options={[
            { value: "text", label: "Text", icon: Type },
            { value: "image", label: "Image", icon: ImageIcon },
          ]}
          value={spec.kind}
          onChange={(kind) => update({ kind })}
        />
      </Field>

      {spec.kind === "text" ? (
        <div className="animate-fade-up space-y-5">
          <Field label="Text" htmlFor="wm-text" hint={`${spec.text.length}/${MAX_TEXT}`}>
            <input
              id="wm-text"
              value={spec.text}
              maxLength={MAX_TEXT}
              onChange={(e) => update({ text: e.target.value })}
              placeholder="© Your name"
              className={inputClass}
            />
          </Field>
          <Field label="Font">
            <Segmented
              options={[
                ...(Object.keys(FONTS) as BuiltInFont[]).map((k) => ({ value: k as FontKey, label: FONTS[k].label })),
                { value: "custom" as FontKey, label: "Your font", icon: Upload },
              ]}
              value={spec.font}
              onChange={(font) => update({ font })}
            />
          </Field>
          {spec.font === "custom" &&
            (fontFile ? (
              <div className="animate-fade-up space-y-1.5">
                <SelectedFile file={fontFile} onRemove={() => setFontFile(null)} size="sm" />
                {!spec.customFamily && <p className="text-xs text-fg-subtle">Loading font…</p>}
              </div>
            ) : (
              <Dropzone
                accept={FONT_INPUTS}
                onFiles={(files) => selectFont(files[0])}
                title="Add your font"
                hint={`${FONT_INPUTS.map((e) => "." + e).join(", ")} · up to ${MAX_FONT_MB} MB`}
                icon={Type}
                compact
              />
            ))}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Color">
              <ColorField value={spec.color} onChange={(color) => update({ color })} />
            </Field>
            <div className="flex flex-col justify-end gap-2.5 pb-1">
              <Switch checked={spec.bold} onChange={(bold) => update({ bold })} label="Bold" />
              <Switch checked={spec.shadow} onChange={(shadow) => update({ shadow })} label="Shadow (easier to read)" />
            </div>
          </div>
        </div>
      ) : (
        <div className="animate-fade-up space-y-2">
          {logoFile ? (
            <SelectedFile file={logoFile} onRemove={() => setLogoFile(null)} size="sm" />
          ) : (
            <Dropzone
              accept={LOGO_INPUTS}
              onFiles={(files) => selectLogo(files[0])}
              title="Add your logo"
              hint="PNG with a transparent background works best"
              icon={ImageIcon}
              compact
            />
          )}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Size"
          hint={spec.kind === "image" ? `${Math.round(spec.logoWidth)}% of width` : `${Math.round(fontPx(spec, size?.w ?? 0, size?.h ?? 0))}px text`}
        >
          <Slider
            value={Math.round(sizeValue * 2) / 2}
            onChange={(v) => update(spec.kind === "image" ? { logoWidth: v } : { textSize: v })}
            min={spec.kind === "image" ? LOGO_WIDTH.min : TEXT_SIZE.min}
            max={spec.kind === "image" ? LOGO_WIDTH.max : TEXT_SIZE.max}
            step={0.5}
            disabled={spec.kind === "image" && !logo}
          />
        </Field>
        <Field label="Opacity" hint={`${Math.round(spec.opacity * 100)}%`}>
          <Slider value={Math.round(spec.opacity * 100)} onChange={(v) => update({ opacity: v / 100 })} min={5} max={100} />
        </Field>
        <Field label="Rotation" hint={`${spec.rotation}°`}>
          <Slider value={spec.rotation} onChange={(rotation) => update({ rotation })} min={-90} max={90} />
        </Field>
        <Field label="Position">
          <div className="grid grid-cols-3 gap-1 w-full max-w-[9rem]">
            {POSITIONS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => place(id)}
                disabled={!visible}
                title={label}
                aria-label={`Move to ${label.toLowerCase()}`}
                className="grid place-items-center h-7 rounded-md bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.08] hover:ring-brand/60 transition-colors disabled:opacity-40"
              >
                <span
                  className="w-3.5 h-3.5 rounded-[3px] ring-1 ring-tint/25 relative"
                  aria-hidden
                >
                  <span
                    className="absolute w-1.5 h-1.5 rounded-[1px] bg-brand"
                    style={{
                      left: id[1] === "l" ? 1 : id[1] === "r" ? "auto" : "50%",
                      right: id[1] === "r" ? 1 : undefined,
                      top: id[0] === "t" ? 1 : id[0] === "b" ? "auto" : "50%",
                      bottom: id[0] === "b" ? 1 : undefined,
                      transform: `translate(${id[1] === "c" ? "-50%" : "0"}, ${id[0] === "m" ? "-50%" : "0"})`,
                    }}
                  />
                </span>
              </button>
            ))}
          </div>
        </Field>
      </div>

      {error && <InlineError>{error}</InlineError>}

      <button
        type="button"
        onClick={download}
        disabled={saving || !size || !visible}
        aria-busy={saving}
        className="group animate-fade-up w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:brightness-110 transition-all disabled:opacity-50"
      >
        {saving ? (
          <LoaderCircle className="w-4 h-4 animate-spin" />
        ) : (
          <ArrowDown className="w-4 h-4 transition-transform group-hover:translate-y-0.5" strokeWidth={2.5} />
        )}
        {saving ? "Saving…" : `Download ${outputOf(getExtension(file.name)).ext.toUpperCase()}`}
      </button>
      <SecondaryButton onClick={reset} disabled={saving} icon={RotateCcw}>
        Start over
      </SecondaryButton>
    </div>
  )
}
