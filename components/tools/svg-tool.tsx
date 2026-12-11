"use client"

import { useEffect, useMemo, useState } from "react"
import {
  ArrowRight,
  Code2,
  FileCode,
  ImageDown,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  Upload,
} from "lucide-react"
import Dropzone from "@/components/dropzone"
import TaskView from "@/components/task-view"
import DownloadButton from "@/components/download-button"
import { CopyButton, Field, InlineError, PrimaryButton, SecondaryButton, Segmented, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { useObjectUrl } from "@/hooks/use-object-url"
import { postForm } from "@/lib/api"
import { formatSize, getStem, saveBlob, validateFile } from "@/lib/files"

// Must match services/svg_service.py in filer-api
const MAX_SVG_MB = 5
const MAX_EXPORT = 8000

interface SvgInfo {
  job_id: string
  download_name: string
  svg: string
  size: number
  safe_size: number
  width: string | null
  height: string | null
  pixel_width: number | null
  pixel_height: number | null
  view_box: { x: number; y: number; width: number; height: number } | null
  element_count: number
  elements: { tag: string; count: number }[]
  colors: { color: string; count: number }[]
  fonts: string[]
  text_elements: number
  paths: number
  gradients: number
  filters: number
  embedded_images: number
  animated: boolean
  ids: number
  title: string | null
  removed: { what: string; count: number }[]
  safe: boolean
  warnings: string[]
}

type Source = "file" | "paste"
type Backdrop = "checker" | "light" | "dark"

const BACKDROPS: Record<Backdrop, string> = {
  checker: "bg-checker",
  light: "bg-white",
  dark: "bg-zinc-900",
}

const ZOOMS = [0.25, 0.5, 1, 2, 4, 8]

export default function SvgTool() {
  const task = useTask<SvgInfo>()
  const [source, setSource] = useState<Source>("file")
  const [code, setCode] = useState("")
  const [fileName, setFileName] = useState("drawing.svg")
  const [error, setError] = useState<string | null>(null)

  const inspect = (file: File) => {
    const err = validateFile(file, ["svg"]) ?? (file.size > MAX_SVG_MB * 1024 * 1024 ? `SVG files can be up to ${MAX_SVG_MB} MB.` : null)
    setError(err)
    if (err) return
    setFileName(file.name)
    task.run(async (ctx) => {
      const body = new FormData()
      body.append("file", file)
      return postForm<SvgInfo>("/svg/inspect", body, ctx, "Couldn't read that SVG")
    })
  }

  const inspectCode = () => {
    const text = code.trim()
    if (!text.includes("<svg")) {
      setError("That doesn't look like SVG code. It should contain an <svg> tag.")
      return
    }
    inspect(new File([text], "pasted.svg", { type: "image/svg+xml" }))
  }

  if (task.status === "finished" && task.result) {
    return <Viewer info={task.result} fileName={fileName} onReset={task.reset} />
  }

  if (task.status !== "idle") {
    return (
      <TaskView
        tool="svg"
        status={task.status}
        progress={task.progress}
        error={task.error}
        onRetry={task.reset}
        inputExt="svg"
        outputExt="svg"
        title={{ uploading: "Uploading your SVG", processing: "Checking your SVG" }}
      />
    )
  }

  return (
    <div className="space-y-5">
      <Segmented
        options={[
          { value: "file", label: "Upload a file", icon: Upload },
          { value: "paste", label: "Paste code", icon: Code2 },
        ]}
        value={source}
        onChange={(v) => {
          setSource(v)
          setError(null)
        }}
      />
      {source === "file" ? (
        <Dropzone
          accept={["svg"]}
          onFiles={(f) => inspect(f[0])}
          title="Click or drag an SVG here"
          hint={`Up to ${MAX_SVG_MB} MB. Scripts and outside links are removed before anything is shown`}
          icon={FileCode}
        />
      ) : (
        <div className="space-y-3">
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">…</svg>'}
            spellCheck={false}
            rows={10}
            aria-label="SVG code"
            className={`${inputClass} h-auto py-2.5 font-mono text-xs leading-relaxed resize-y`}
          />
          <PrimaryButton onClick={inspectCode} disabled={!code.trim()} icon={ShieldCheck}>
            Check and preview
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </PrimaryButton>
        </div>
      )}
      {error && <InlineError>{error}</InlineError>}
      <p className="flex items-start gap-2 text-xs text-fg-subtle">
        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
        SVGs can hide scripts and tracking links. Every file is cleaned on the server first, and the preview is shown as a plain
        picture, so nothing in it can run.
      </p>
    </div>
  )
}

function Viewer({ info, fileName, onReset }: { info: SvgInfo; fileName: string; onReset: () => void }) {
  const blob = useMemo(() => new Blob([info.svg], { type: "image/svg+xml" }), [info.svg])
  const url = useObjectUrl(blob)
  const [zoom, setZoom] = useState(1)
  const [backdrop, setBackdrop] = useState<Backdrop>("checker")
  const [showCode, setShowCode] = useState(false)
  const removedCount = info.removed.reduce((n, r) => n + r.count, 0)
  const vb = info.view_box

  return (
    <div className="space-y-5 animate-fade-up">
      <div
        className={`flex items-start gap-3 rounded-xl px-3 py-2.5 text-sm ring-1 ring-inset ${
          info.safe
            ? "text-emerald-200 bg-emerald-500/10 ring-emerald-400/20"
            : "text-amber-200 bg-amber-500/10 ring-amber-400/20"
        }`}
      >
        {info.safe ? <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" /> : <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />}
        <div className="min-w-0">
          <p className="font-medium">
            {info.safe ? "Safe: nothing risky was found" : `Cleaned: ${removedCount} risky ${removedCount === 1 ? "part was" : "parts were"} removed`}
          </p>
          {!info.safe && (
            <ul className="mt-1 text-xs opacity-90">
              {info.removed.map((r) => (
                <li key={r.what}>
                  {r.count} × {r.what}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Preview */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <IconButton label="Zoom out" onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])} disabled={zoom === ZOOMS[0]}>
              <Minus className="w-3.5 h-3.5" />
            </IconButton>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="h-8 min-w-14 px-2 rounded-lg text-xs font-mono tabular-nums text-fg-3 hover:bg-tint/[0.06]"
              title="Fit"
            >
              {zoom === 1 ? "Fit" : `${zoom * 100}%`}
            </button>
            <IconButton label="Zoom in" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])} disabled={zoom === ZOOMS.at(-1)}>
              <Plus className="w-3.5 h-3.5" />
            </IconButton>
          </div>
          <div className="w-52">
            <Segmented
              options={[
                { value: "checker", label: "Clear" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
              value={backdrop}
              onChange={setBackdrop}
            />
          </div>
        </div>
        <div className={`relative flex h-80 overflow-auto rounded-2xl ring-1 ring-tint/10 ${BACKDROPS[backdrop]}`}>
          {url && (
            // margin:auto centers it, and still lets every edge scroll into view when zoomed in
            <div className="m-auto shrink-0 p-4" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={info.title ?? "SVG preview"} className="w-full h-full object-contain" />
            </div>
          )}
        </div>
        {info.title && <p className="text-center text-xs text-fg-subtle">“{info.title}”</p>}
      </div>

      {info.warnings.length > 0 && (
        <ul className="space-y-1.5">
          {info.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2 text-xs text-amber-200/90">
              <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}

      {/* Numbers */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Drawn size" value={info.pixel_width && info.pixel_height ? `${round(info.pixel_width)}×${round(info.pixel_height)}` : "Not set"} />
        <Stat label="viewBox" value={vb ? `${round(vb.x)} ${round(vb.y)} ${round(vb.width)} ${round(vb.height)}` : "None"} />
        <Stat label="File size" value={info.size === info.safe_size ? formatSize(info.size) : `${formatSize(info.size)} → ${formatSize(info.safe_size)}`} />
        <Stat label="Elements" value={String(info.element_count)} />
        <Stat label="Paths" value={String(info.paths)} />
        <Stat label="Text" value={String(info.text_elements)} />
        <Stat label="Gradients" value={String(info.gradients)} />
        <Stat label="Filters" value={String(info.filters)} />
        <Stat label="Images inside" value={String(info.embedded_images)} />
        <Stat label="IDs" value={String(info.ids)} />
        <Stat label="Animated" value={info.animated ? "Yes" : "No"} />
        <Stat label="Size as written" value={info.width || info.height ? `${info.width ?? "auto"} × ${info.height ?? "auto"}` : "Not set"} />
      </div>

      {info.colors.length > 0 && (
        <Field label="Colors" hint={`${info.colors.length} used · click to copy`}>
          <div className="flex flex-wrap gap-2">
            {info.colors.map((c) => (
              <ColorChip key={c.color} color={c.color} count={c.count} />
            ))}
          </div>
        </Field>
      )}

      {info.fonts.length > 0 && (
        <Field label="Fonts">
          <div className="flex flex-wrap gap-1.5">
            {info.fonts.map((f) => (
              <span key={f} className="px-2 py-1 rounded-md text-xs bg-tint/[0.06] ring-1 ring-inset ring-tint/10">
                {f}
              </span>
            ))}
          </div>
        </Field>
      )}

      <Field label="Elements">
        <div className="flex flex-wrap gap-1.5">
          {info.elements.map((e) => (
            <span key={e.tag} className="px-2 py-1 rounded-md text-xs font-mono bg-tint/[0.04] ring-1 ring-inset ring-tint/10">
              &lt;{e.tag}&gt; <span className="text-fg-subtle">{e.count}</span>
            </span>
          ))}
        </div>
      </Field>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowCode(!showCode)}
            aria-expanded={showCode}
            className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-fg-subtle hover:text-fg"
          >
            <Code2 className="w-3.5 h-3.5" /> {showCode ? "Hide" : "Show"} clean code
          </button>
          <CopyButton text={info.svg} label="Copy code" />
        </div>
        {showCode && (
          <pre className="max-h-72 overflow-auto rounded-xl p-3 text-[11px] leading-relaxed font-mono text-fg-2 bg-tint/[0.04] ring-1 ring-inset ring-tint/10 whitespace-pre-wrap break-all animate-fade-up">
            {info.svg}
          </pre>
        )}
      </div>

      <DownloadButton path={`/download/${info.job_id}`} fileName={info.download_name} label="Download clean SVG" />
      <PngExport url={url} info={info} fileName={fileName} />
      <SecondaryButton onClick={onReset} icon={RotateCcw}>
        Check another SVG
      </SecondaryButton>
    </div>
  )
}

const round = (v: number) => String(Math.round(v * 100) / 100)

function IconButton({ label, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className="grid place-items-center w-8 h-8 rounded-lg text-fg-3 ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.06] hover:text-fg disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl p-2.5 bg-tint/[0.04] ring-1 ring-inset ring-tint/10">
      <p className="text-[10px] font-medium uppercase tracking-wider text-fg-subtle">{label}</p>
      <p className="mt-0.5 truncate text-sm font-mono tabular-nums" title={value}>
        {value}
      </p>
    </div>
  )
}

function ColorChip({ color, count }: { color: string; count: number }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(color).then(() => setCopied(true), () => {})}
      title={`Used ${count}×`}
      className="inline-flex items-center gap-2 h-8 pl-1 pr-2.5 rounded-lg text-xs font-mono ring-1 ring-inset ring-tint/10 hover:bg-tint/[0.06]"
    >
      <span className="w-6 h-6 rounded-md ring-1 ring-inset ring-tint/20" style={{ background: color }} />
      {copied ? "Copied" : color}
    </button>
  )
}

/** Draws the clean SVG onto a canvas at 1×, 2× or 4× and saves a PNG. Runs in the browser. */
function PngExport({ url, info, fileName }: { url: string | null; info: SvgInfo; fileName: string }) {
  const [scale, setScale] = useState("2")
  const [error, setError] = useState<string | null>(null)
  const baseW = info.pixel_width || info.view_box?.width || 512
  const baseH = info.pixel_height || info.view_box?.height || 512
  const s = Number(scale)
  const fit = Math.min(1, MAX_EXPORT / Math.max(baseW * s, baseH * s))
  const w = Math.max(1, Math.round(baseW * s * fit))
  const h = Math.max(1, Math.round(baseH * s * fit))

  const exportPng = () => {
    if (!url) return
    setError(null)
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext("2d")
      if (!ctx) return setError("Your browser couldn't draw the image.")
      ctx.drawImage(img, 0, 0, w, h)
      canvas.toBlob((b) => (b ? saveBlob(b, `${getStem(fileName)}.png`) : setError("Your browser couldn't make the PNG.")), "image/png")
    }
    img.onerror = () => setError("Your browser couldn't draw this SVG.")
    img.src = url
  }

  return (
    <div className="space-y-2">
    <div className="flex items-center gap-2">
      <div className="w-40 shrink-0">
        <Segmented
          options={[
            { value: "1", label: "1×" },
            { value: "2", label: "2×" },
            { value: "4", label: "4×" },
          ]}
          value={scale}
          onChange={setScale}
        />
      </div>
      <SecondaryButton onClick={exportPng} icon={ImageDown} disabled={!url}>
        Save PNG · {w}×{h}
      </SecondaryButton>
    </div>
      {error && <InlineError>{error}</InlineError>}
    </div>
  )
}
