"use client"

import type React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  Highlighter,
  MessageSquare,
  MousePointer2,
  Pencil,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react"
import { Slider } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { plural, type PdfJob } from "@/lib/pdf"
import { JobResult, Note, PdfPicker, PdfTaskView, RunButton, sendPdf, type PdfHandle } from "@/components/pdf/shared"
import { PageNav, PageStage, fractionOf, type PageBox } from "@/components/pdf/page-stage"

type Kind = "highlight" | "underline" | "strikeout" | "ink" | "note" | "text"
type Tool = Kind | "select"
type Pt = [number, number]

interface Ann {
  id: number
  page: number
  type: Kind
  color: string
  /** highlight / underline / strikeout: [x0, y0, x1, y1] as page fractions */
  rect?: [number, number, number, number]
  /** ink */
  points?: Pt[]
  width?: number
  /** note / text: top-left */
  x?: number
  y?: number
  text?: string
  size?: number
}

const TOOLS: { id: Tool; label: string; icon: LucideIcon; hint: string }[] = [
  { id: "select", label: "Select", icon: MousePointer2, hint: "Click a mark to select it; drag to move it, double-click to edit its text." },
  { id: "highlight", label: "Highlight", icon: Highlighter, hint: "Drag across the text to highlight." },
  { id: "underline", label: "Underline", icon: Underline, hint: "Drag across a line of text to underline it." },
  { id: "strikeout", label: "Strike out", icon: Strikethrough, hint: "Drag across a line of text to strike it out." },
  { id: "ink", label: "Draw", icon: Pencil, hint: "Draw freehand on the page." },
  { id: "note", label: "Comment", icon: MessageSquare, hint: "Click where the comment goes, then type it. It opens when clicked in any PDF reader." },
  { id: "text", label: "Text", icon: Type, hint: "Click where the text goes, then type it." },
]

const SWATCHES = ["#ffd400", "#4ade80", "#38bdf8", "#f472b6", "#e11d48", "#2563eb", "#111111"]
const DEFAULT_COLORS: Record<Kind, string> = {
  highlight: "#ffd400",
  underline: "#2563eb",
  strikeout: "#e11d48",
  ink: "#e11d48",
  note: "#ffd400",
  text: "#111111",
}
const FONT = "Helvetica, Arial, sans-serif"
// The PDF text uses Helvetica with Windows-1252 encoding; anything else shows as "?"
const WIN_ANSI = /^[\n\r\t\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/

let nextId = 1
let measureCtx: CanvasRenderingContext2D | null = null

function textBox(text: string, size: number) {
  measureCtx ??= document.createElement("canvas").getContext("2d")
  const lines = text.split("\n")
  let w = 0
  if (measureCtx) {
    measureCtx.font = `${size}px ${FONT}`
    w = Math.max(...lines.map((l) => measureCtx!.measureText(l).width))
  } else w = Math.max(...lines.map((l) => l.length * size * 0.55))
  return { w: w + 4, h: lines.length * size * 1.2 + 4 }
}

function shift(a: Ann, dx: number, dy: number): Ann {
  const c = (v: number) => Math.min(1, Math.max(0, v))
  if (a.rect) {
    const [x0, y0, x1, y1] = a.rect
    const ddx = Math.min(Math.max(dx, -Math.min(x0, x1)), 1 - Math.max(x0, x1))
    const ddy = Math.min(Math.max(dy, -Math.min(y0, y1)), 1 - Math.max(y0, y1))
    return { ...a, rect: [x0 + ddx, y0 + ddy, x1 + ddx, y1 + ddy] }
  }
  if (a.points) return { ...a, points: a.points.map(([x, y]) => [c(x + dx), c(y + dy)] as Pt) }
  return { ...a, x: c((a.x ?? 0) + dx), y: c((a.y ?? 0) + dy) }
}

/** One mark, drawn in page points (the SVG's viewBox). */
function Mark({ a, box, selected }: { a: Ann; box: PageBox; selected: boolean }) {
  const { w, h } = box
  const outline = selected ? { stroke: "#7c3aed", strokeWidth: Math.max(1, w / 400), strokeDasharray: "4 3", fill: "none" } : null

  if (a.rect) {
    const [x0, y0, x1, y1] = a.rect
    const X = Math.min(x0, x1) * w
    const Y = Math.min(y0, y1) * h
    const W = Math.abs(x1 - x0) * w
    const H = Math.abs(y1 - y0) * h
    const lw = Math.max(0.6, H * 0.07)
    return (
      <g data-ann={a.id}>
        {a.type === "highlight" ? (
          <rect x={X} y={Y} width={W} height={H} fill={a.color} fillOpacity={0.45} style={{ mixBlendMode: "multiply" }} />
        ) : (
          <>
            <rect x={X} y={Y} width={W} height={H} fill="transparent" />
            <line
              x1={X}
              x2={X + W}
              y1={a.type === "underline" ? Y + H - lw : Y + H / 2}
              y2={a.type === "underline" ? Y + H - lw : Y + H / 2}
              stroke={a.color}
              strokeWidth={lw}
            />
          </>
        )}
        {outline && <rect x={X - 2} y={Y - 2} width={W + 4} height={H + 4} {...outline} />}
      </g>
    )
  }

  if (a.points) {
    const pts = a.points.map(([x, y]) => `${x * w},${y * h}`).join(" ")
    const xs = a.points.map((p) => p[0] * w)
    const ys = a.points.map((p) => p[1] * h)
    const pad = (a.width ?? 2) / 2 + 2
    return (
      <g data-ann={a.id}>
        <polyline points={pts} fill="none" stroke="transparent" strokeWidth={Math.max(12, a.width ?? 2)} strokeLinecap="round" />
        <polyline
          points={a.points.length === 1 ? `${pts} ${a.points[0][0] * w + 0.01},${a.points[0][1] * h}` : pts}
          fill="none"
          stroke={a.color}
          strokeWidth={a.width ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {outline && (
          <rect
            x={Math.min(...xs) - pad}
            y={Math.min(...ys) - pad}
            width={Math.max(...xs) - Math.min(...xs) + 2 * pad}
            height={Math.max(...ys) - Math.min(...ys) + 2 * pad}
            {...outline}
          />
        )}
      </g>
    )
  }

  const X = (a.x ?? 0) * w
  const Y = (a.y ?? 0) * h
  if (a.type === "note") {
    return (
      <g data-ann={a.id} className="cursor-pointer">
        <title>{a.text}</title>
        <rect x={X + 1} y={Y + 1} width={18} height={14} rx={1.5} fill={a.color} stroke="#000" strokeWidth={0.8} />
        <path d={`M${X + 5} ${Y + 15} L${X + 4} ${Y + 19} L${X + 10} ${Y + 15} Z`} fill={a.color} stroke="#000" strokeWidth={0.8} />
        <path d={`M${X + 5} ${Y + 6} H${X + 15} M${X + 5} ${Y + 10} H${X + 15}`} stroke="#fff" strokeWidth={1.2} />
        {outline && <rect x={X - 2} y={Y - 2} width={24} height={24} {...outline} />}
      </g>
    )
  }

  const size = a.size ?? 14
  const lines = (a.text ?? "").split("\n")
  const tb = textBox(a.text ?? "", size)
  return (
    <g data-ann={a.id}>
      <rect x={X} y={Y} width={tb.w} height={tb.h} fill="transparent" />
      <text x={X + 2} y={Y + 2 + size * 0.9} fontSize={size} fontFamily={FONT} fill={a.color} style={{ whiteSpace: "pre" }}>
        {lines.map((line, i) => (
          <tspan key={i} x={X + 2} dy={i ? size * 1.2 : 0}>
            {line || " "}
          </tspan>
        ))}
      </text>
      {outline && <rect x={X - 2} y={Y - 2} width={tb.w + 4} height={tb.h + 4} {...outline} />}
    </g>
  )
}

/** Typing box for a comment or text, over the page next to where it goes. */
function TextEditor({ a, onSave, onCancel }: { a: Ann; onSave: (text: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(a.text ?? "")
  const below = (a.y ?? 0) < 0.7
  const ok = a.type === "note" || WIN_ANSI.test(value)
  return (
    <div
      className="absolute z-20 w-64 max-w-[90%] rounded-xl p-2.5 bg-card text-fg shadow-2xl ring-1 ring-tint/15 animate-fade-up"
      style={{
        left: `min(${(a.x ?? 0) * 100}%, calc(100% - 16rem))`,
        ...(below ? { top: `calc(${(a.y ?? 0) * 100}% + 26px)` } : { bottom: `calc(${(1 - (a.y ?? 0)) * 100}% + 6px)` }),
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <textarea
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel()
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && value.trim() && ok) onSave(value)
        }}
        maxLength={2000}
        rows={a.type === "note" ? 4 : 3}
        placeholder={a.type === "note" ? "Write a comment…" : "Type the text…"}
        className="w-full resize-none rounded-lg p-2 text-sm text-fg bg-tint/[0.04] ring-1 ring-inset ring-tint/10 focus:outline-none focus:ring-2 focus:ring-violet-400/60"
      />
      {!ok && (
        <p className="mt-1 text-xs text-rose-500 dark:text-rose-300">
          Text on the page supports Latin letters only. Use a comment for other scripts and emoji.
        </p>
      )}
      <div className="mt-2 flex justify-end gap-1.5">
        <button type="button" onClick={onCancel} className="h-8 px-3 rounded-lg text-xs font-medium text-fg-3 hover:bg-tint/10">
          Cancel
        </button>
        <button
          type="button"
          disabled={!value.trim() || !ok}
          onClick={() => onSave(value)}
          className="h-8 px-3 rounded-lg text-xs font-semibold text-navy bg-brand hover:bg-violet-400 disabled:opacity-50"
        >
          Save
        </button>
      </div>
    </div>
  )
}

export function AnnotatePdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob & { annotations: number }>()
  const [page, setPage] = useState(0)
  const [tool, setTool] = useState<Tool>("highlight")
  const [colors, setColors] = useState(DEFAULT_COLORS)
  const [inkWidth, setInkWidth] = useState(3)
  const [textSize, setTextSize] = useState(14)
  const [anns, setAnns] = useState<Ann[]>([])
  const [past, setPast] = useState<Ann[][]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  // The mark being drawn: the ref is the truth (pointer events can outrun renders), the state draws it
  const [draft, setDraft] = useState<Ann | null>(null)
  const draftRef = useRef<Ann | null>(null)
  const setLive = (a: Ann | null) => {
    draftRef.current = a
    setDraft(a)
  }
  const drag = useRef<{ id: number; from: Pt; base: Ann; moved: boolean } | null>(null)

  const kind: Kind | null = tool === "select" ? (anns.find((a) => a.id === selected)?.type ?? null) : tool
  const commit = (next: Ann[]) => {
    setPast((p) => [...p.slice(-99), anns])
    setAnns(next)
  }
  const undo = () => {
    const prev = past.at(-1)
    if (!prev) return
    setPast(past.slice(0, -1))
    setAnns(prev)
    setSelected(null)
    setEditing(null)
  }
  const remove = (id: number) => {
    commit(anns.filter((a) => a.id !== id))
    setSelected(null)
    setEditing(null)
  }

  // Delete / Ctrl+Z when not typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest("input, textarea, [contenteditable]")) return
      if ((e.key === "Delete" || e.key === "Backspace") && selected !== null) {
        e.preventDefault()
        remove(selected)
      } else if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const onPage = useMemo(() => anns.filter((a) => a.page === page), [anns, page])
  const pagesWithMarks = new Set(anns.map((a) => a.page)).size

  const pickColor = (c: string) => {
    if (!kind) return
    setColors({ ...colors, [kind]: c })
    if (tool === "select" && selected !== null) commit(anns.map((a) => (a.id === selected ? { ...a, color: c } : a)))
  }

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || editing !== null) return
    const svg = e.currentTarget
    const p = fractionOf(e, svg)
    if (tool === "select") {
      const hit = (e.target as Element).closest("[data-ann]")
      const id = hit ? Number(hit.getAttribute("data-ann")) : null
      setSelected(id)
      const base = anns.find((a) => a.id === id)
      if (base) {
        svg.setPointerCapture(e.pointerId)
        drag.current = { id: base.id, from: p, base, moved: false }
      }
      return
    }
    if (tool === "note" || tool === "text") return // placed on click (pointerup)
    svg.setPointerCapture(e.pointerId)
    const color = colors[tool]
    setLive(
      tool === "ink"
        ? { id: 0, page, type: "ink", color, points: [p], width: inkWidth }
        : { id: 0, page, type: tool, color, rect: [p[0], p[1], p[0], p[1]] },
    )
  }

  const moveP = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = fractionOf(e, e.currentTarget)
    const d = drag.current
    if (d) {
      const dx = p[0] - d.from[0]
      const dy = p[1] - d.from[1]
      if (!d.moved && Math.hypot(dx, dy) < 0.004) return
      if (!d.moved) setPast((h) => [...h.slice(-99), anns])
      d.moved = true
      setAnns((list) => list.map((a) => (a.id === d.id ? shift(d.base, dx, dy) : a)))
      return
    }
    const live = draftRef.current
    if (!live) return
    if (live.points) {
      const last = live.points[live.points.length - 1]
      const box = e.currentTarget.getBoundingClientRect()
      if (Math.hypot((p[0] - last[0]) * box.width, (p[1] - last[1]) * box.height) < 2) return
      setLive({ ...live, points: [...live.points, p] })
    } else if (live.rect) {
      setLive({ ...live, rect: [live.rect[0], live.rect[1], p[0], p[1]] })
    }
  }

  const up = (e: React.PointerEvent<SVGSVGElement>, box: PageBox) => {
    if (drag.current) {
      drag.current = null
      return
    }
    if (tool === "note" || tool === "text") {
      if (e.button !== 0 || editing !== null) return
      const [x, y] = fractionOf(e, e.currentTarget)
      const a: Ann = { id: nextId++, page, type: tool, color: colors[tool], x, y, text: "", size: textSize }
      setAnns([...anns, a]) // committed to history when saved
      setEditing(a.id)
      setSelected(a.id)
      return
    }
    const live = draftRef.current
    if (!live) return
    setLive(null)
    const end = fractionOf(e, e.currentTarget)
    if (live.rect) {
      const [x0, y0] = live.rect
      const [x1, y1] = end
      if (Math.abs(x1 - x0) * box.w < 3 || Math.abs(y1 - y0) * box.h < 3) return
      const rect: Ann["rect"] = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]
      commit([...anns, { ...live, id: nextId++, rect }])
    } else if (live.points) {
      const last = live.points[live.points.length - 1]
      const points = last[0] === end[0] && last[1] === end[1] ? live.points : [...live.points, end]
      commit([...anns, { ...live, id: nextId++, points }])
    }
  }

  const saveText = (id: number, text: string) => {
    const before = anns.filter((a) => a.id !== id || a.text) // the new, empty one wasn't in history
    setPast((p) => [...p.slice(-99), before])
    setAnns(anns.map((a) => (a.id === id ? { ...a, text } : a)))
    setEditing(null)
  }
  const cancelText = (id: number) => {
    const a = anns.find((x) => x.id === id)
    if (a && !a.text) setAnns(anns.filter((x) => x.id !== id))
    setEditing(null)
  }

  const submit = () =>
    task.run((ctx) => {
      const items = anns
        .filter((a) => (a.type === "note" || a.type === "text" ? a.text?.trim() : true))
        .map((a) => {
          const base = { page: a.page + 1, type: a.type, color: a.color }
          if (a.rect) return { ...base, rects: [a.rect] }
          if (a.points) return { ...base, paths: [a.points], width: a.width }
          return { ...base, x: a.x, y: a.y, text: a.text, ...(a.type === "text" ? { size: a.size } : {}) }
        })
      return sendPdf<PdfJob & { annotations: number }>(
        "/pdf/annotate",
        pdf,
        { annotations: JSON.stringify(items) },
        ctx,
        "Couldn't add the annotations",
      )
    })

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "Annotations added" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <Note>
              {plural(job.annotations, "annotation")} added. They&apos;re real PDF annotations, so any PDF reader can show, edit or
              remove them.
            </Note>
          </JobResult>
        )}
      </PdfTaskView>
    )
  }

  const doc = pdf.doc
  const editingAnn = anns.find((a) => a.id === editing)
  const selectedAnn = anns.find((a) => a.id === selected)
  const hint = TOOLS.find((t) => t.id === tool)!.hint

  return (
    <div className="space-y-4">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && doc && (
        <>
          {/* Toolbar */}
          <div className="space-y-3 rounded-2xl p-3 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
            <div role="toolbar" aria-label="Annotation tools" className="flex flex-wrap gap-1">
              {TOOLS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTool(id)
                    setEditing(null)
                    if (id !== "select") setSelected(null)
                  }}
                  aria-pressed={tool === id}
                  title={label}
                  className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium transition-colors ${
                    tool === id ? "bg-brand text-navy" : "text-fg-3 hover:bg-tint/10 hover:text-fg"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
              <span className="flex-1" />
              <button
                type="button"
                onClick={undo}
                disabled={!past.length}
                title="Undo (Ctrl+Z)"
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-fg-3 hover:bg-tint/10 hover:text-fg disabled:opacity-35"
              >
                <Undo2 className="w-4 h-4" /> <span className="hidden sm:inline">Undo</span>
              </button>
            </div>

            {!kind && <p className="flex items-center min-h-9 text-xs text-fg-subtle">Select a mark to change its color or delete it.</p>}
            {kind && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 min-h-9">
                <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Color">
                  {SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={colors[kind] === c}
                      aria-label={c}
                      onClick={() => pickColor(c)}
                      className={`w-6 h-6 rounded-full ring-offset-2 ring-offset-card transition-shadow ${
                        colors[kind] === c ? "ring-2 ring-violet-400" : "ring-1 ring-tint/20"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <label className="relative w-6 h-6 rounded-full overflow-hidden ring-1 ring-tint/20 cursor-pointer bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Other color">
                    <input
                      type="color"
                      value={colors[kind]}
                      onChange={(e) => pickColor(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                  </label>
                </div>
                {kind === "ink" && (
                  <div className="flex items-center gap-2 min-w-40 flex-1">
                    <span className="text-xs text-fg-subtle">Line</span>
                    <Slider value={inkWidth} onChange={setInkWidth} min={1} max={12} />
                    <span className="w-8 text-xs tabular-nums text-fg-subtle">{inkWidth} pt</span>
                  </div>
                )}
                {kind === "text" && (
                  <div className="flex items-center gap-2 min-w-40 flex-1">
                    <span className="text-xs text-fg-subtle">Size</span>
                    <Slider
                      value={selectedAnn?.type === "text" ? (selectedAnn.size ?? textSize) : textSize}
                      onChange={(v) => {
                        setTextSize(v)
                        if (selectedAnn?.type === "text") setAnns(anns.map((a) => (a.id === selectedAnn.id ? { ...a, size: v } : a)))
                      }}
                      min={6}
                      max={48}
                    />
                    <span className="w-8 text-xs tabular-nums text-fg-subtle">
                      {selectedAnn?.type === "text" ? selectedAnn.size : textSize} pt
                    </span>
                  </div>
                )}
              </div>
            )}
            <p className="text-xs leading-4 min-h-8 text-fg-subtle">{hint}</p>
          </div>

          <PageNav
            index={page}
            count={pdf.pages}
            onChange={(i) => {
              setPage(i)
              setSelected(null)
              setEditing(null)
            }}
          />

          <div className="rounded-2xl p-3 sm:p-5 bg-zinc-200/60 dark:bg-black/30">
            <PageStage doc={doc} index={page}>
              {(box) => (
                <>
                  <svg
                    viewBox={`0 0 ${box.w} ${box.h}`}
                    preserveAspectRatio="none"
                    className={`absolute inset-0 w-full h-full touch-none ${
                      tool === "select" ? "cursor-default" : tool === "ink" ? "cursor-crosshair" : tool === "note" || tool === "text" ? "cursor-copy" : "cursor-text"
                    }`}
                    onPointerDown={down}
                    onPointerMove={moveP}
                    onPointerUp={(e) => up(e, box)}
                    onPointerCancel={() => {
                      drag.current = null
                      setLive(null)
                    }}
                    onDoubleClick={(e) => {
                      const hit = (e.target as Element).closest("[data-ann]")
                      const a = anns.find((x) => x.id === Number(hit?.getAttribute("data-ann")))
                      if (a && (a.type === "note" || a.type === "text")) {
                        setSelected(a.id)
                        setEditing(a.id)
                      }
                    }}
                  >
                    {onPage.map((a) => (a.id === editing && !a.text ? null : <Mark key={a.id} a={a} box={box} selected={a.id === selected} />))}
                    {draft && <Mark a={draft} box={box} selected={false} />}
                  </svg>
                  {editingAnn && editingAnn.page === page && (
                    <TextEditor
                      key={editingAnn.id}
                      a={editingAnn}
                      onSave={(text) => saveText(editingAnn.id, text)}
                      onCancel={() => cancelText(editingAnn.id)}
                    />
                  )}
                </>
              )}
            </PageStage>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-subtle">
            <span>
              {onPage.length ? `${plural(onPage.length, "mark")} on this page` : "No marks on this page yet"}
              {anns.length > onPage.length && ` · ${plural(anns.length, "mark")} on ${plural(pagesWithMarks, "page")}`}
            </span>
            {selectedAnn && (
              <button
                type="button"
                onClick={() => remove(selectedAnn.id)}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md font-medium text-rose-500 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete selected
              </button>
            )}
          </div>

          <RunButton pdf={pdf} icon={Highlighter} disabled={!anns.some((a) => a.text !== "")} onClick={submit}>
            {anns.length ? `Save ${plural(anns.filter((a) => a.text !== "").length, "annotation")}` : "Mark up the page first"}
          </RunButton>
        </>
      )}
    </div>
  )
}
