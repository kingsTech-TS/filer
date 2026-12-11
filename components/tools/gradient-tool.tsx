"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowLeftRight, Check, Loader2, Plus, Shuffle, Trash2 } from "lucide-react"
import { ColorField, CopyButton, Field, InlineError, Segmented, Slider, inputClass } from "@/components/controls"
import { API_URL, getErrorMessage, postForm, toUserMessage } from "@/lib/api"
import { formatSize, saveBlob } from "@/lib/files"
import { hsvToRgb, num, parseAnyColor, stopCss, toHex, type Rgba } from "@/lib/color"

// Must match services/color_service.py and image_service.py in filer-api
const MAX_STOPS = 16
const MAX_DIMENSION = 8000
const MAX_PIXELS = 40_000_000

type Kind = "linear" | "radial" | "conic"
type Shape = "ellipse" | "circle"
type Format = "png" | "jpg" | "webp"

interface Stop {
  id: number
  /** As typed: usually #rrggbb, but any CSS color works */
  color: string
  /** 0–100 */
  opacity: number
  /** 0–100 */
  position: number
}

interface Gradient {
  kind: Kind
  angle: number
  shape: Shape
  x: number
  y: number
  stops: Stop[]
}

let nextId = 1
const stop = (color: string, position: number, opacity = 100): Stop => ({ id: nextId++, color, opacity, position })

const PRESETS: { name: string; make: () => Gradient }[] = [
  { name: "Violet dusk", make: () => ({ kind: "linear", angle: 135, shape: "ellipse", x: 50, y: 50, stops: [stop("#7c3aed", 0), stop("#ec4899", 100)] }) },
  { name: "Ember", make: () => ({ kind: "linear", angle: 120, shape: "ellipse", x: 50, y: 50, stops: [stop("#f97316", 0), stop("#facc15", 100)] }) },
  { name: "Lagoon", make: () => ({ kind: "linear", angle: 160, shape: "ellipse", x: 50, y: 50, stops: [stop("#0891b2", 0), stop("#22d3ee", 55), stop("#a7f3d0", 100)] }) },
  { name: "Night sky", make: () => ({ kind: "linear", angle: 180, shape: "ellipse", x: 50, y: 50, stops: [stop("#0f172a", 0), stop("#1e3a8a", 60), stop("#6d28d9", 100)] }) },
  { name: "Glow", make: () => ({ kind: "radial", angle: 180, shape: "circle", x: 30, y: 30, stops: [stop("#fde68a", 0), stop("#f472b6", 45), stop("#312e81", 100)] }) },
  { name: "Spotlight", make: () => ({ kind: "radial", angle: 180, shape: "ellipse", x: 50, y: 0, stops: [stop("#e0e7ff", 0), stop("#6366f1", 40), stop("#0b1230", 100)] }) },
  { name: "Color wheel", make: () => ({ kind: "conic", angle: 0, shape: "ellipse", x: 50, y: 50, stops: [stop("#ef4444", 0), stop("#eab308", 20), stop("#22c55e", 40), stop("#06b6d4", 60), stop("#8b5cf6", 80), stop("#ef4444", 100)] }) },
  { name: "Fade out", make: () => ({ kind: "linear", angle: 180, shape: "ellipse", x: 50, y: 50, stops: [stop("#7c3aed", 0), stop("#7c3aed", 100, 0)] }) },
]

const SIZES = [
  { value: "1920x1080", label: "HD" },
  { value: "3840x2160", label: "4K" },
  { value: "1080x1080", label: "Square" },
  { value: "1080x1920", label: "Story" },
  { value: "custom", label: "Custom" },
]

const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315]

function rgbaOf(s: Stop): Rgba {
  const c = parseAnyColor(s.color) ?? { r: 0, g: 0, b: 0, a: 1 }
  return { ...c, a: s.opacity / 100 }
}

/** The same CSS the API returns, so what's copied matches the download. */
function gradientCss(g: Gradient) {
  const body = [...g.stops]
    .sort((a, b) => a.position - b.position)
    .map((s) => `${stopCss(rgbaOf(s))} ${num(s.position)}%`)
    .join(", ")
  const at = `at ${num(g.x)}% ${num(g.y)}%`
  const angle = num(((g.angle % 360) + 360) % 360)
  if (g.kind === "linear") return `linear-gradient(${angle}deg, ${body})`
  if (g.kind === "radial") return `radial-gradient(${g.shape} ${at}, ${body})`
  return `conic-gradient(from ${angle}deg ${at}, ${body})`
}

/** Color of the gradient at a position, for a new stop added there. */
function colorAt(stops: Stop[], position: number): { color: string; opacity: number } {
  const sorted = [...stops].sort((a, b) => a.position - b.position)
  const after = sorted.findIndex((s) => s.position >= position)
  if (after <= 0) {
    const s = sorted[after === 0 ? 0 : sorted.length - 1]
    return { color: s.color, opacity: s.opacity }
  }
  const a = sorted[after - 1]
  const b = sorted[after]
  const t = b.position === a.position ? 0 : (position - a.position) / (b.position - a.position)
  const ca = rgbaOf(a)
  const cb = rgbaOf(b)
  const mix = (x: number, y: number) => x + (y - x) * t
  return {
    color: toHex({ r: mix(ca.r, cb.r), g: mix(ca.g, cb.g), b: mix(ca.b, cb.b), a: 1 }),
    opacity: Math.round(mix(a.opacity, b.opacity)),
  }
}

function randomGradient(): Gradient {
  const kinds: Kind[] = ["linear", "linear", "radial", "conic"]
  const kind = kinds[Math.floor(Math.random() * kinds.length)]
  const h = Math.random() * 360
  const spread = 40 + Math.random() * 100
  const count = kind === "conic" ? 4 : 2 + Math.floor(Math.random() * 2)
  const stops = Array.from({ length: count }, (_, i) => {
    const c = hsvToRgb({ h: (h + (i * spread) / (count - 1)) % 360, s: 55 + Math.random() * 40, v: 70 + Math.random() * 30, a: 1 })
    return stop(toHex(c), Math.round((i / (count - 1)) * 100))
  })
  if (kind === "conic") stops[stops.length - 1].color = stops[0].color
  return {
    kind,
    angle: Math.round(Math.random() * 8) * 45,
    shape: Math.random() < 0.5 ? "ellipse" : "circle",
    x: kind === "linear" ? 50 : Math.round(20 + Math.random() * 60),
    y: kind === "linear" ? 50 : Math.round(20 + Math.random() * 60),
    stops,
  }
}

export default function GradientTool() {
  const [g, setG] = useState<Gradient>(() => PRESETS[0].make())
  const [selected, setSelected] = useState(g.stops[0].id)
  const update = (patch: Partial<Gradient>) => setG((p) => ({ ...p, ...patch }))
  const updateStop = (id: number, patch: Partial<Stop>) =>
    setG((p) => ({ ...p, stops: p.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))

  const css = gradientCss(g)
  const current = g.stops.find((s) => s.id === selected) ?? g.stops[0]

  const removeStop = (id: number) => {
    if (g.stops.length <= 2) return
    const rest = g.stops.filter((s) => s.id !== id)
    setG((p) => ({ ...p, stops: rest }))
    setSelected(rest[0].id)
  }

  const addStop = (position: number) => {
    if (g.stops.length >= MAX_STOPS) return
    const s = { ...stop("#000000", Math.round(position * 2) / 2), ...colorAt(g.stops, position) }
    setG((p) => ({ ...p, stops: [...p.stops, s] }))
    setSelected(s.id)
  }

  const apply = (next: Gradient) => {
    setG(next)
    setSelected(next.stops[0].id)
  }

  const reverse = () =>
    setG((p) => ({ ...p, stops: p.stops.map((s) => ({ ...s, position: 100 - s.position })) }))

  // Output
  const [size, setSize] = useState("1920x1080")
  const [custom, setCustom] = useState({ w: "2560", h: "1440" })
  const [format, setFormat] = useState<Format>("png")
  const [w, h] = size === "custom" ? [Number(custom.w) || 0, Number(custom.h) || 0] : size.split("x").map(Number)
  const sizeError =
    !w || !h
      ? "Enter a width and height."
      : w > MAX_DIMENSION || h > MAX_DIMENSION
        ? `Width and height can be at most ${MAX_DIMENSION}px.`
        : w * h > MAX_PIXELS
          ? `That's ${((w * h) / 1e6).toFixed(1)} megapixels. The limit is ${MAX_PIXELS / 1e6}.`
          : null
  const seeThrough = g.stops.some((s) => s.opacity < 100)
  const badStop = g.stops.find((s) => !parseAnyColor(s.color))

  return (
    <div className="space-y-6">
      <Preview g={g} css={css} ratio={w && h ? w / h : 16 / 9} onCenter={(x, y) => update({ x, y })} />

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Type">
          <Segmented
            options={[
              { value: "linear", label: "Linear" },
              { value: "radial", label: "Radial" },
              { value: "conic", label: "Conic" },
            ]}
            value={g.kind}
            onChange={(kind) => update({ kind })}
          />
        </Field>
        {g.kind === "radial" ? (
          <Field label="Shape">
            <Segmented
              options={[
                { value: "ellipse", label: "Ellipse" },
                { value: "circle", label: "Circle" },
              ]}
              value={g.shape}
              onChange={(shape) => update({ shape })}
            />
          </Field>
        ) : (
          <Field label={g.kind === "linear" ? "Direction" : "Start angle"} hint={`${num(g.angle)}°`}>
            <div className="flex items-center gap-3">
              <Dial angle={g.angle} onChange={(angle) => update({ angle })} />
              <div className="flex-1 space-y-2">
                <Slider value={g.angle} onChange={(angle) => update({ angle })} min={0} max={360} />
                <div className="flex flex-wrap gap-1">
                  {ANGLES.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => update({ angle: a })}
                      aria-pressed={g.angle === a}
                      className={`h-6 px-1.5 rounded text-[10px] font-mono transition-colors ${
                        g.angle === a ? "bg-violet-500/25 text-fg" : "bg-tint/[0.05] text-fg-muted hover:text-fg"
                      }`}
                    >
                      {a}°
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Field>
        )}
      </div>

      {g.kind !== "linear" && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Center across" hint={`${num(g.x)}%`}>
            <Slider value={g.x} onChange={(x) => update({ x })} min={0} max={100} />
          </Field>
          <Field label="Center down" hint={`${num(g.y)}%`}>
            <Slider value={g.y} onChange={(y) => update({ y })} min={0} max={100} />
          </Field>
        </div>
      )}

      <Field
        label="Color stops"
        hint={g.stops.length < MAX_STOPS ? "Click the bar to add one, drag to move" : `Up to ${MAX_STOPS} stops`}
      >
        <StopBar
          stops={g.stops}
          selected={current.id}
          onSelect={setSelected}
          onMove={(id, position) => updateStop(id, { position })}
          onAdd={addStop}
          onRemove={removeStop}
        />
        <div className="grid gap-3 rounded-xl p-3 ring-1 ring-inset ring-tint/10 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]">
          <ColorField value={current.color} onChange={(color) => updateStop(current.id, { color })} />
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-fg-subtle">
              <span>Opacity</span>
              <span className="tabular-nums">{current.opacity}%</span>
            </div>
            <Slider value={current.opacity} onChange={(opacity) => updateStop(current.id, { opacity })} min={0} max={100} />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={current.position}
              onChange={(e) => updateStop(current.id, { position: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
              aria-label="Stop position (%)"
              className={`${inputClass} w-20 font-mono`}
            />
            <button
              type="button"
              onClick={() => removeStop(current.id)}
              disabled={g.stops.length <= 2}
              aria-label="Remove this stop"
              title={g.stops.length <= 2 ? "A gradient needs at least 2 stops" : "Remove this stop"}
              className="grid place-items-center w-10 h-10 shrink-0 rounded-lg text-fg-muted ring-1 ring-inset ring-tint/10 hover:text-rose-300 hover:bg-rose-500/10 disabled:opacity-30 disabled:hover:text-fg-muted disabled:hover:bg-transparent"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <SmallButton onClick={() => addStop(50)} icon={Plus} disabled={g.stops.length >= MAX_STOPS}>
            Add stop
          </SmallButton>
          <SmallButton onClick={reverse} icon={ArrowLeftRight}>
            Reverse
          </SmallButton>
          <SmallButton onClick={() => apply(randomGradient())} icon={Shuffle}>
            Random
          </SmallButton>
        </div>
      </Field>

      <Field label="Presets">
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {PRESETS.map((p) => {
            const preview = gradientCss(p.make())
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => apply(p.make())}
                title={p.name}
                aria-label={`${p.name} preset`}
                className="aspect-square rounded-xl bg-checker ring-1 ring-inset ring-tint/10 hover:scale-105 transition-transform overflow-hidden"
              >
                <span className="block w-full h-full" style={{ backgroundImage: preview }} />
              </button>
            )
          })}
        </div>
      </Field>

      <Field label="CSS">
        <div className="flex items-start gap-2 rounded-xl p-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10">
          <code className="min-w-0 flex-1 break-all text-xs font-mono text-fg-2">background: {css};</code>
          <CopyButton text={`background: ${css};`} />
        </div>
      </Field>

      <div className="space-y-4 rounded-2xl p-4 ring-1 ring-inset ring-tint/10">
        <Field label="Image size" hint={w && h ? `${w}×${h}px` : undefined}>
          <Segmented options={SIZES} value={size} onChange={setSize} />
          {size === "custom" && (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={MAX_DIMENSION}
                value={custom.w}
                onChange={(e) => setCustom((c) => ({ ...c, w: e.target.value }))}
                aria-label="Width (px)"
                className={`${inputClass} font-mono`}
              />
              <span className="text-fg-subtle">×</span>
              <input
                type="number"
                min={1}
                max={MAX_DIMENSION}
                value={custom.h}
                onChange={(e) => setCustom((c) => ({ ...c, h: e.target.value }))}
                aria-label="Height (px)"
                className={`${inputClass} font-mono`}
              />
            </div>
          )}
        </Field>
        <Field label="Format" hint={seeThrough && format === "jpg" ? "JPG has no transparency: see-through parts turn black" : undefined}>
          <Segmented
            options={[
              { value: "png", label: "PNG" },
              { value: "jpg", label: "JPG" },
              { value: "webp", label: "WebP" },
            ]}
            value={format}
            onChange={setFormat}
          />
        </Field>
        {badStop ? (
          <InlineError>&ldquo;{badStop.color}&rdquo; isn&apos;t a color. Try a hex code like #7c3aed.</InlineError>
        ) : sizeError ? (
          <InlineError>{sizeError}</InlineError>
        ) : (
          <RenderButton g={g} width={w} height={h} format={format} />
        )}
      </div>
    </div>
  )
}

function SmallButton({
  children,
  icon: Icon,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <button
      type="button"
      {...props}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-fg-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.08] hover:text-fg disabled:opacity-40 transition-colors"
    >
      <Icon className="w-3.5 h-3.5" />
      {children}
    </button>
  )
}

/** Live preview. For radial and conic, drag anywhere to move the center. */
function Preview({ g, css, ratio, onCenter }: { g: Gradient; css: string; ratio: number; onCenter: (x: number, y: number) => void }) {
  const movable = g.kind !== "linear"
  const set = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)))
    onCenter(clamp(((e.clientX - box.left) / box.width) * 100), clamp(((e.clientY - box.top) / box.height) * 100))
  }
  return (
    <div
      className="relative mx-auto w-full overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10"
      style={{ aspectRatio: ratio, maxWidth: `min(100%, ${Math.round(320 * ratio)}px)` }}
    >
      <div
        className={`absolute inset-0 ${movable ? "cursor-crosshair touch-none" : ""}`}
        style={{ backgroundImage: css }}
        onPointerDown={(e) => {
          if (!movable) return
          e.currentTarget.setPointerCapture(e.pointerId)
          set(e)
        }}
        onPointerMove={(e) => movable && e.currentTarget.hasPointerCapture(e.pointerId) && set(e)}
        role={movable ? "application" : undefined}
        aria-label={movable ? "Drag to move the gradient's center" : "Gradient preview"}
      />
      {movable && (
        <span
          aria-hidden
          className="pointer-events-none absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full ring-2 ring-white bg-white/20 shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_2px_6px_rgba(0,0,0,0.4)]"
          style={{ left: `${g.x}%`, top: `${g.y}%` }}
        />
      )}
    </div>
  )
}

/** Round dial for the angle: drag around it. 0° points up, like CSS. */
function Dial({ angle, onChange }: { angle: number; onChange: (a: number) => void }) {
  const set = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - (box.left + box.width / 2)
    const dy = e.clientY - (box.top + box.height / 2)
    let a = (Math.atan2(dx, -dy) * 180) / Math.PI
    if (a < 0) a += 360
    // Snap to 15° with Shift
    onChange(e.shiftKey ? Math.round(a / 15) * 15 % 360 : Math.round(a) % 360)
  }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Angle"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={angle}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 15 : 1
        if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange((angle + step) % 360)
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange((angle - step + 360) % 360)
        else return
        e.preventDefault()
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        set(e)
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e)}
      className="relative w-16 h-16 shrink-0 rounded-full bg-tint/[0.05] ring-1 ring-inset ring-tint/15 cursor-grab touch-none focus-visible:outline-2 focus-visible:outline-brand"
    >
      <span className="absolute inset-0" style={{ transform: `rotate(${angle}deg)` }}>
        <span className="absolute left-1/2 top-1.5 w-0.5 h-[calc(50%-6px)] -ml-px rounded-full bg-violet-400" />
        <span className="absolute left-1/2 top-1 w-2.5 h-2.5 -ml-[5px] rounded-full bg-violet-400" />
      </span>
      <span className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -ml-[3px] -mt-[3px] rounded-full bg-fg-subtle" />
    </div>
  )
}

function StopBar({
  stops,
  selected,
  onSelect,
  onMove,
  onAdd,
  onRemove,
}: {
  stops: Stop[]
  selected: number
  onSelect: (id: number) => void
  onMove: (id: number, position: number) => void
  onAdd: (position: number) => void
  onRemove: (id: number) => void
}) {
  const barRef = useRef<HTMLDivElement>(null)
  const dragging = useRef<number | null>(null)
  const bar = useMemo(
    () => gradientCss({ kind: "linear", angle: 90, shape: "ellipse", x: 50, y: 50, stops }),
    [stops],
  )
  const positionOf = (clientX: number) => {
    const box = barRef.current!.getBoundingClientRect()
    return Math.round(Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100)) * 2) / 2
  }

  return (
    <div className="px-2.5">
      <div
        ref={barRef}
        className="relative h-10 rounded-lg bg-checker ring-1 ring-inset ring-tint/15 cursor-copy"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.fill) onAdd(positionOf(e.clientX))
        }}
      >
        <div data-fill="1" className="absolute inset-0 rounded-lg" style={{ backgroundImage: bar }} />
        {stops.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-label={`Stop at ${num(s.position)}%`}
            aria-pressed={s.id === selected}
            onPointerDown={(e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              dragging.current = s.id
              onSelect(s.id)
            }}
            onPointerMove={(e) => {
              if (dragging.current === s.id) onMove(s.id, positionOf(e.clientX))
            }}
            onPointerUp={() => (dragging.current = null)}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 1
              if (e.key === "ArrowRight") onMove(s.id, Math.min(100, s.position + step))
              else if (e.key === "ArrowLeft") onMove(s.id, Math.max(0, s.position - step))
              else if (e.key === "Delete" || e.key === "Backspace") onRemove(s.id)
              else return
              e.preventDefault()
            }}
            onFocus={() => onSelect(s.id)}
            className={`absolute top-1/2 w-5 h-12 -ml-2.5 -mt-6 rounded-md cursor-ew-resize touch-none transition-shadow focus-visible:outline-none ${
              s.id === selected
                ? "ring-[3px] ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.5),0_4px_10px_rgba(0,0,0,0.4)] z-10"
                : "ring-2 ring-white/80 shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
            }`}
            style={{ left: `${s.position}%`, backgroundColor: s.color }}
          />
        ))}
      </div>
    </div>
  )
}

/** Renders the gradient on the server at full size and saves it. */
function RenderButton({ g, width, height, format }: { g: Gradient; width: number; height: number; format: Format }) {
  const [state, setState] = useState<"idle" | "working" | "saved">("idle")
  const [error, setError] = useState<string | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const render = async () => {
    setState("working")
    setError(null)
    try {
      const body = new FormData()
      body.append(
        "stops",
        JSON.stringify([...g.stops].sort((a, b) => a.position - b.position).map((s) => ({ color: stopCss(rgbaOf(s)), position: s.position }))),
      )
      body.append("type", g.kind)
      body.append("angle", String(g.angle))
      body.append("shape", g.shape)
      body.append("x", String(g.x))
      body.append("y", String(g.y))
      body.append("width", String(width))
      body.append("height", String(height))
      body.append("output_format", format)
      const r = await postForm<{ download_url: string; download_name: string; size: number }>(
        "/gradient/render",
        body,
        {},
        "Couldn't make the image",
      )
      const res = await fetch(`${API_URL}${r.download_url}`)
      if (!res.ok) throw new Error(await getErrorMessage(res, "Download failed"))
      saveBlob(await res.blob(), r.download_name)
      setLast(`${r.download_name} · ${formatSize(r.size)}`)
      setState("saved")
      timer.current = setTimeout(() => setState("idle"), 2500)
    } catch (e) {
      setError(toUserMessage(e))
      setState("idle")
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={render}
        disabled={state === "working"}
        className="w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/25 hover:brightness-110 disabled:opacity-70 disabled:cursor-progress transition-all"
      >
        {state === "working" ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : state === "saved" ? (
          <Check className="w-4 h-4 animate-pop-in" strokeWidth={3} />
        ) : (
          <ArrowDown className="w-4 h-4" strokeWidth={2.5} />
        )}
        {state === "working" ? "Making your image…" : state === "saved" ? "Saved to your device" : `Download ${format.toUpperCase()} · ${width}×${height}`}
      </button>
      {last && state !== "working" && <p className="text-center text-xs text-fg-subtle">{last}</p>}
      {error && <InlineError>{error}</InlineError>}
    </div>
  )
}
