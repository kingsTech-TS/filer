"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { ImageIcon, Loader2, Palette, Pipette, Shuffle, X } from "lucide-react"
import Dropzone from "@/components/dropzone"
import { CopyButton, Field, InlineError, Segmented, inputClass } from "@/components/controls"
import { getJson, postForm, toUserMessage } from "@/lib/api"
import { validateFile } from "@/lib/files"
import {
  contrast,
  cssStrings,
  hsvToRgb,
  parseAnyColor,
  readableOn,
  rgbToHsv,
  toHex,
  toHex8,
  type Hsva,
  type Rgba,
} from "@/lib/color"

// Must match services/image_service.py in filer-api
const IMAGE_INPUTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif"]
/** Formats the browser can draw, for picking from the image. */
const DRAWABLE = ["png", "jpg", "jpeg", "webp", "gif", "bmp"]

interface ColorInfo {
  hex: string
  name: string
  name_exact: boolean
  cmyk: { c: number; m: number; y: number; k: number }
  harmonies: Record<"complementary" | "analogous" | "triadic" | "split_complementary" | "tetradic", string[]>
  tints: string[]
  shades: string[]
}

interface PaletteColor {
  hex: string
  percent: number
  name: string
  text_color: string
}

const HARMONIES: { value: keyof ColorInfo["harmonies"]; label: string }[] = [
  { value: "complementary", label: "Complement" },
  { value: "analogous", label: "Analogous" },
  { value: "triadic", label: "Triadic" },
  { value: "split_complementary", label: "Split" },
  { value: "tetradic", label: "Tetradic" },
]

const FORMATS = ["hex", "rgb", "hsl", "hsv"] as const
type Format = (typeof FORMATS)[number]

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 }

interface EyeDropperApi {
  open: () => Promise<{ sRGBHex: string }>
}
declare global {
  interface Window {
    EyeDropper?: new () => EyeDropperApi
  }
}

const noSubscribe = () => () => {}

/** Calls fn with the pointer's position inside el (0–1 on each axis) while dragging. */
function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const move = useRef(onMove)
  useEffect(() => {
    move.current = onMove
  })
  const report = (e: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return
    move.current(
      Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
      Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)),
    )
  }
  return {
    ref,
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      report(e)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) report(e)
    },
  }
}

export default function ColorTool() {
  const [hsva, setHsva] = useState<Hsva>({ h: 262, s: 62, v: 96, a: 1 })
  const rgba = hsvToRgb(hsva)
  const hex = toHex(rgba)
  const css = cssStrings(rgba)

  const setRgba = useCallback((c: Rgba) => setHsva((prev) => rgbToHsv(c, prev.h)), [])

  const square = useDrag((x, y) => setHsva((p) => ({ ...p, s: x * 100, v: (1 - y) * 100 })))
  const hueBar = useDrag((x) => setHsva((p) => ({ ...p, h: x * 360 })))
  const alphaBar = useDrag((x) => setHsva((p) => ({ ...p, a: Math.round(x * 100) / 100 })))

  const nudge = (e: React.KeyboardEvent, axis: "s" | "v" | "h" | "a") => {
    const step = (e.shiftKey ? 10 : 1) * (axis === "a" ? 0.01 : 1)
    const max = axis === "h" ? 360 : axis === "a" ? 1 : 100
    const delta = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step }[e.key]
    if (delta === undefined) return
    e.preventDefault()
    // In the square, left/right is saturation and up/down is brightness
    const key = axis === "s" && (e.key === "ArrowUp" || e.key === "ArrowDown") ? "v" : axis
    setHsva((p) => ({ ...p, [key]: Math.min(max, Math.max(0, Math.round((p[key] + delta) * 100) / 100)) }))
  }

  // Name, harmonies, tints and shades come from the API
  const [info, setInfo] = useState<ColorInfo | null>(null)
  const [infoError, setInfoError] = useState<string | null>(null)
  const key = toHex8(rgba)
  useEffect(() => {
    const controller = new AbortController()
    const t = setTimeout(() => {
      getJson<ColorInfo>(`/color/convert?value=${encodeURIComponent(key)}`, controller.signal)
        .then((r) => {
          setInfo(r)
          setInfoError(null)
        })
        .catch((e) => {
          if (!controller.signal.aborted) setInfoError(toUserMessage(e))
        })
    }, 200)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [key])

  const eyeDropper = useSyncExternalStore(
    noSubscribe,
    () => !!window.EyeDropper,
    () => false,
  )
  const pickFromScreen = async () => {
    if (!window.EyeDropper) return
    try {
      const { sRGBHex } = await new window.EyeDropper().open()
      const c = parseAnyColor(sRGBHex)
      if (c) setRgba({ ...c, a: 1 })
    } catch {
      // cancelled
    }
  }

  const random = () => setHsva({ h: Math.random() * 360, s: 45 + Math.random() * 50, v: 55 + Math.random() * 45, a: 1 })

  // Ignore details still showing the previous color while the new ones load
  const fresh = info !== null && info.hex === hex
  const onWhite = contrast(rgba, WHITE)
  const onBlack = contrast(rgba, BLACK)
  const pure = { ...rgba, a: 1 }

  return (
    <div className="@container space-y-6">
      {/* Side by side only when there's room for the values to show in full */}
      <div className="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Picker */}
        <div className="space-y-3">
          <div
            {...square}
            role="slider"
            tabIndex={0}
            aria-label="Saturation and brightness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hsva.s)}
            aria-valuetext={`Saturation ${Math.round(hsva.s)}%, brightness ${Math.round(hsva.v)}%`}
            onKeyDown={(e) => nudge(e, "s")}
            className="relative h-52 rounded-xl cursor-crosshair touch-none select-none ring-1 ring-inset ring-tint/10 focus-visible:outline-2 focus-visible:outline-brand"
            style={{
              background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsva.h} 100% 50%))`,
            }}
          >
            <span
              className="pointer-events-none absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full ring-2 ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_2px_6px_rgba(0,0,0,0.4)]"
              style={{ left: `${hsva.s}%`, top: `${100 - hsva.v}%`, backgroundColor: hex }}
            />
          </div>
          <Bar
            drag={hueBar}
            label="Hue"
            value={hsva.h / 360}
            valueText={`${Math.round(hsva.h)}°`}
            onKeyDown={(e) => nudge(e, "h")}
            background="linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"
            thumb={`hsl(${hsva.h} 100% 50%)`}
          />
          <Bar
            drag={alphaBar}
            label="Opacity"
            value={hsva.a}
            valueText={`${Math.round(hsva.a * 100)}%`}
            onKeyDown={(e) => nudge(e, "a")}
            background={`linear-gradient(to right, transparent, ${hex})`}
            checker
            thumb={css.rgb}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={pickFromScreen}
              disabled={!eyeDropper}
              title={eyeDropper ? "Pick any color on your screen" : "Your browser can't pick from the screen. Try Chrome or Edge"}
              className="inline-flex items-center justify-center gap-2 h-10 rounded-lg text-sm font-medium text-fg-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.08] hover:text-fg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Pipette className="w-4 h-4" /> Pick from screen
            </button>
            <button
              type="button"
              onClick={random}
              className="inline-flex items-center justify-center gap-2 h-10 rounded-lg text-sm font-medium text-fg-3 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.08] hover:text-fg transition-colors"
            >
              <Shuffle className="w-4 h-4" /> Random
            </button>
          </div>
        </div>

        {/* Swatch + values */}
        <div className="space-y-3">
          <div className="relative h-28 overflow-hidden rounded-xl bg-checker ring-1 ring-inset ring-tint/10">
            <div className="absolute inset-0 flex flex-col justify-end p-3" style={{ backgroundColor: css.rgb }}>
              <p className="text-lg font-semibold leading-tight" style={{ color: readableOn(pure) }}>
                {fresh ? (info.name_exact ? info.name : `≈ ${info.name}`) : hex}
              </p>
              <p className="font-mono text-xs opacity-80" style={{ color: readableOn(pure) }}>
                {css.hex}
              </p>
            </div>
          </div>
          {FORMATS.map((f) => (
            <FormatInput key={f} format={f} value={css[f]} onColor={setRgba} />
          ))}
          {fresh && (
            <p className="text-xs text-fg-subtle font-mono tabular-nums">
              cmyk({info.cmyk.c}%, {info.cmyk.m}%, {info.cmyk.y}%, {info.cmyk.k}%)
            </p>
          )}
        </div>
      </div>

      {/* Contrast */}
      <Field label="Text contrast" hint="WCAG 2">
        <div className="grid grid-cols-2 gap-2">
          <ContrastCard bg="#ffffff" fg={hex} ratio={onWhite} label="On white" />
          <ContrastCard bg="#000000" fg={hex} ratio={onBlack} label="On black" />
          <ContrastCard bg={hex} fg="#ffffff" ratio={onWhite} label="White text" />
          <ContrastCard bg={hex} fg="#000000" ratio={onBlack} label="Black text" />
        </div>
      </Field>

      <div className={`transition-opacity ${fresh ? "" : "opacity-60"}`}>
        <Details info={info} error={infoError} onPick={setRgba} />
      </div>

      <ImagePicker onPick={setRgba} />
    </div>
  )
}

function Bar({
  drag,
  label,
  value,
  valueText,
  onKeyDown,
  background,
  thumb,
  checker,
}: {
  drag: ReturnType<typeof useDrag>
  label: string
  value: number
  valueText: string
  onKeyDown: (e: React.KeyboardEvent) => void
  background: string
  thumb: string
  checker?: boolean
}) {
  return (
    <div
      {...drag}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={valueText}
      onKeyDown={onKeyDown}
      className={`relative h-4 rounded-full cursor-pointer touch-none select-none ring-1 ring-inset ring-tint/10 focus-visible:outline-2 focus-visible:outline-brand ${checker ? "bg-checker" : ""}`}
    >
      <div className="absolute inset-0 rounded-full" style={{ background }} />
      <span
        className="pointer-events-none absolute top-1/2 w-5 h-5 -ml-2.5 -mt-2.5 rounded-full ring-2 ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_2px_6px_rgba(0,0,0,0.4)]"
        style={{ left: `${value * 100}%`, background: thumb }}
      />
    </div>
  )
}

/** One editable format row. Typing updates the color as soon as it parses. */
function FormatInput({ format, value, onColor }: { format: Format; value: string; onColor: (c: Rgba) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = draft !== null && !parseAnyColor(format === "hsv" && !/^hs[vb]/i.test(draft) ? `hsv(${draft})` : draft)

  const change = (text: string) => {
    setDraft(text)
    const c = parseAnyColor(format === "hsv" && !/^hs[vb]/i.test(text) ? `hsv(${text})` : text)
    if (c) onColor(c)
  }

  return (
    <div className="flex items-center gap-2">
      <span className="w-10 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">{format}</span>
      <input
        value={draft ?? value}
        onChange={(e) => change(e.target.value)}
        onBlur={() => setDraft(null)}
        spellCheck={false}
        aria-label={`${format.toUpperCase()} value`}
        aria-invalid={invalid}
        className={`${inputClass} h-9 font-mono ${invalid ? "ring-rose-400/60" : ""}`}
      />
      <CopyButton text={value} />
    </div>
  )
}

function ContrastCard({ bg, fg, ratio, label }: { bg: string; fg: string; ratio: number; label: string }) {
  const grade = ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA Large" : "Fail"
  return (
    <div className="flex items-center gap-3 rounded-xl p-2.5 ring-1 ring-inset ring-tint/10">
      <span
        className="grid place-items-center w-10 h-10 shrink-0 rounded-lg text-lg font-bold ring-1 ring-inset ring-tint/10"
        style={{ background: bg, color: fg }}
      >
        Aa
      </span>
      <div className="min-w-0">
        <p className="text-xs text-fg-subtle">{label}</p>
        <p className="text-sm font-mono tabular-nums">
          {ratio.toFixed(2)}:1{" "}
          <span
            className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold ${
              grade === "Fail" ? "bg-rose-500/15 text-rose-300" : grade === "AA Large" ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/15 text-emerald-300"
            }`}
          >
            {grade}
          </span>
        </p>
      </div>
    </div>
  )
}

function Swatches({ colors, onPick }: { colors: string[]; onPick: (c: Rgba) => void }) {
  return (
    <div className="flex overflow-hidden rounded-xl ring-1 ring-inset ring-tint/10">
      {colors.map((c, i) => (
        <button
          key={`${c}-${i}`}
          type="button"
          onClick={() => {
            const parsed = parseAnyColor(c)
            if (parsed) onPick(parsed)
          }}
          title={c}
          className="group relative h-12 flex-1 transition-[flex-grow] hover:flex-[1.6] focus-visible:flex-[1.6] focus-visible:outline-none"
          style={{ background: c }}
        >
          <span
            className="absolute inset-x-0 bottom-1 text-[10px] font-mono opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
            style={{ color: readableOn(parseAnyColor(c) ?? WHITE) }}
          >
            {c}
          </span>
        </button>
      ))}
    </div>
  )
}

function Details({ info, error, onPick }: { info: ColorInfo | null; error: string | null; onPick: (c: Rgba) => void }) {
  const [harmony, setHarmony] = useState<keyof ColorInfo["harmonies"]>("complementary")
  if (!info) {
    return error ? <InlineError>{error}</InlineError> : <div className="h-48 rounded-xl bg-tint/5 animate-pulse" />
  }
  return (
    <div className="space-y-5">
      <Field label="Harmonies" hint="Click a color to use it">
        <Segmented options={HARMONIES} value={harmony} onChange={setHarmony} />
        <Swatches colors={info.harmonies[harmony]} onPick={onPick} />
      </Field>
      <Field label="Tints" hint="Mixed with white">
        <Swatches colors={info.tints} onPick={onPick} />
      </Field>
      <Field label="Shades" hint="Mixed with black">
        <Swatches colors={info.shades} onPick={onPick} />
      </Field>
    </div>
  )
}

/** Upload a picture, click anywhere on it to take that color, or pull out its main colors. */
function ImagePicker({ onPick }: { onPick: (c: Rgba) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number; hex: string } | null>(null)
  const [palette, setPalette] = useState<PaletteColor[] | null>(null)
  const [count, setCount] = useState("6")
  const [loading, setLoading] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawable = file ? DRAWABLE.includes(file.name.split(".").pop()?.toLowerCase() ?? "") : false

  useEffect(() => {
    if (!file || !drawable) return
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight))
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      canvas.getContext("2d", { willReadFrequently: true })?.drawImage(img, 0, 0, canvas.width, canvas.height)
    }
    img.src = url
    return () => {
      img.onload = null
      URL.revokeObjectURL(url)
    }
  }, [file, drawable])

  const colorAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget
    const box = canvas.getBoundingClientRect()
    const x = Math.floor(((e.clientX - box.left) / box.width) * canvas.width)
    const y = Math.floor(((e.clientY - box.top) / box.height) * canvas.height)
    const d = canvas.getContext("2d", { willReadFrequently: true })?.getImageData(x, y, 1, 1).data
    if (!d) return null
    return { rgba: { r: d[0], g: d[1], b: d[2], a: Math.round((d[3] / 255) * 100) / 100 }, x: e.clientX - box.left, y: e.clientY - box.top }
  }

  const getPalette = async (f: File, n: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = new FormData()
      body.append("file", f)
      body.append("count", n)
      const r = await postForm<{ colors: PaletteColor[] }>("/color/palette", body, {}, "Couldn't read the colors")
      setPalette(r.colors)
    } catch (e) {
      setError(toUserMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const select = (f: File) => {
    const err = validateFile(f, IMAGE_INPUTS)
    setError(err)
    if (err) return
    setFile(f)
    setPalette(null)
    getPalette(f, count)
  }

  if (!file) {
    return (
      <Field label="Pick from an image">
        <Dropzone
          accept={IMAGE_INPUTS}
          onFiles={(f) => select(f[0])}
          title="Drop a photo to pick its colors"
          hint="Click anywhere on it to take that color, and get its main colors"
          icon={ImageIcon}
          compact
        />
        {error && <InlineError>{error}</InlineError>}
      </Field>
    )
  }

  return (
    <Field label="Pick from an image" hint={drawable ? "Click to take a color" : undefined}>
      <div className="relative overflow-hidden rounded-xl bg-checker ring-1 ring-inset ring-tint/10">
        <button
          type="button"
          onClick={() => {
            setFile(null)
            setPalette(null)
            setError(null)
          }}
          aria-label="Remove image"
          className="absolute top-2 right-2 z-10 grid place-items-center w-8 h-8 rounded-full bg-black/60 text-white hover:bg-black/80"
        >
          <X className="w-4 h-4" />
        </button>
        {drawable ? (
          <>
            <canvas
              ref={canvasRef}
              onPointerMove={(e) => {
                const p = colorAt(e)
                if (p) setHover({ x: p.x, y: p.y, hex: cssStrings(p.rgba).rgb })
              }}
              onPointerLeave={() => setHover(null)}
              onClick={(e) => {
                const p = colorAt(e)
                if (p) onPick(p.rgba)
              }}
              className="block mx-auto max-w-full max-h-80 cursor-crosshair"
            />
            {hover && (
              <span
                className="pointer-events-none absolute w-9 h-9 -ml-[18px] -mt-12 rounded-full ring-2 ring-white shadow-lg"
                style={{ left: hover.x, top: hover.y, background: hover.hex }}
              />
            )}
          </>
        ) : (
          <p className="p-6 text-center text-sm text-fg-subtle">This format can&apos;t be shown here, but its main colors are below.</p>
        )}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Main colors</p>
        <div className="w-48">
          <Segmented
            options={["4", "6", "8", "10"].map((v) => ({ value: v, label: v }))}
            value={count}
            disabled={loading}
            onChange={(v) => {
              setCount(v)
              getPalette(file, v)
            }}
          />
        </div>
      </div>
      {error && <InlineError>{error}</InlineError>}
      {loading && !palette ? (
        <div className="grid h-16 place-items-center rounded-xl bg-tint/5">
          <Loader2 className="w-5 h-5 animate-spin text-fg-subtle" />
        </div>
      ) : (
        palette && (
          <div className={`grid gap-2 grid-cols-2 sm:grid-cols-3 ${loading ? "opacity-60" : ""}`}>
            {palette.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => {
                  const parsed = parseAnyColor(c.hex)
                  if (parsed) onPick(parsed)
                }}
                className="flex flex-col justify-end h-16 rounded-xl p-2 text-left ring-1 ring-inset ring-tint/10 hover:scale-[1.02] transition-transform"
                style={{ background: c.hex, color: c.text_color }}
              >
                <span className="font-mono text-xs font-semibold">{c.hex}</span>
                <span className="text-[10px] opacity-80">
                  {c.percent}% · {c.name}
                </span>
              </button>
            ))}
          </div>
        )
      )}
      <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
        <Palette className="w-3.5 h-3.5" /> Click any color to load it in the picker.
      </p>
    </Field>
  )
}
