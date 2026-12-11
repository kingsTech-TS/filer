"use client"

import type React from "react"
import { useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowLeftRight, ArrowUp, Columns2, Combine, FileOutput, GripVertical, Loader2, Lock, Scissors, Trash2, Undo2, X } from "lucide-react"
import Dropzone from "@/components/dropzone"
import FileBadge from "@/components/file-badge"
import { Field, InlineError, PrimaryButton, Segmented, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { postForm } from "@/lib/api"
import { formatSize, validateFile } from "@/lib/files"
import {
  MAX_MERGE_FILES,
  MAX_SPLIT_FILES,
  PdfPasswordError,
  formatPages,
  openPdf,
  parsePages,
  parseRanges,
  plural,
  type PdfFilesJob,
  type PdfJob,
} from "@/lib/pdf"
import {
  FilesResult,
  JobResult,
  Note,
  PageGrid,
  PageThumb,
  PdfPicker,
  PdfTaskView,
  RunButton,
  SelectButtons,
  sendPdf,
  thumbGrid,
  type PdfHandle,
} from "@/components/pdf/shared"

// ---------------- drag to sort ----------------

function move<T>(list: T[], from: number, to: number) {
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/**
 * Drag items (marked with data-sort-pos) into a new order. Mouse and pen drag from anywhere
 * on the item; touch only from its [data-grip] handle, so the page can still scroll.
 */
function useSortable<T>(items: T[], setItems: (next: T[]) => void) {
  const [dragging, setDragging] = useState<number | null>(null)
  const start = useRef<{ x: number; y: number; pos: number; active: boolean } | null>(null)

  const end = () => {
    start.current = null
    setDragging(null)
  }

  const bind = (pos: number) => ({
    "data-sort-pos": pos,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest("button:not([data-grip]), input, a")) return
      if (e.pointerType === "touch" && !target.closest("[data-grip]")) return
      e.currentTarget.setPointerCapture(e.pointerId)
      start.current = { x: e.clientX, y: e.clientY, pos, active: false }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = start.current
      if (!s) return
      if (!s.active) {
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 5) return
        s.active = true
        setDragging(s.pos)
      }
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-sort-pos]")
      const to = over ? Number(over.dataset.sortPos) : NaN
      if (Number.isInteger(to) && to !== s.pos && to >= 0 && to < items.length) {
        setItems(move(items, s.pos, to))
        s.pos = to
        setDragging(to)
      }
    },
    onPointerUp: end,
    onPointerCancel: end,
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
      if (!delta || !e.altKey) return
      e.preventDefault()
      const to = pos + delta
      if (to < 0 || to >= items.length) return
      setItems(move(items, pos, to))
      // keep focus on the moved item
      requestAnimationFrame(() =>
        e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-sort-pos="${to}"]`)?.focus(),
      )
    },
  })

  return { dragging, bind }
}

// ---------------- merge ----------------

interface MergeItem {
  id: number
  file: File
  pages: number | null
  problem: "locked" | "damaged" | null
}

let nextId = 1

export function MergePdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const [items, setItems] = useState<MergeItem[]>(() =>
    pdf.file ? [{ id: nextId++, file: pdf.file, pages: pdf.pages || null, problem: pdf.state === "locked" ? "locked" : null }] : [],
  )
  const [error, setError] = useState<string | null>(null)
  const { dragging, bind } = useSortable(items, setItems)

  const add = (files: File[]) => {
    const room = MAX_MERGE_FILES - items.length
    const errors: string[] = []
    const fresh: MergeItem[] = []
    for (const f of files) {
      const err = validateFile(f, ["pdf"])
      if (err) errors.push(err)
      else if (fresh.length < room) fresh.push({ id: nextId++, file: f, pages: null, problem: null })
    }
    if (files.length - errors.length > room) errors.push(`You can merge up to ${MAX_MERGE_FILES} PDFs at once.`)
    setError(errors[0] ?? null)
    setItems((list) => [...list, ...fresh])
    // count pages in the background
    for (const item of fresh) {
      openPdf(item.file).then(
        (d) => {
          const pages = d.numPages
          void d.loadingTask.destroy()
          setItems((list) => list.map((x) => (x.id === item.id ? { ...x, pages } : x)))
        },
        (e) => {
          const problem = e instanceof PdfPasswordError ? "locked" : "damaged"
          setItems((list) => list.map((x) => (x.id === item.id ? { ...x, problem } : x)))
        },
      )
    }
  }

  const totalPages = items.reduce((s, x) => s + (x.pages ?? 0), 0)
  const blocked = items.some((x) => x.problem)

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ uploading: `Uploading ${plural(items.length, "PDF")}`, finished: "PDFs merged" }}>
        {(job) => <JobResult job={job} pdf={pdf} onBack={task.reset} />}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-4">
      {items.length > 0 && (
        <ul className="space-y-1.5">
          {items.map((item, pos) => (
            <li
              key={item.id}
              {...bind(pos)}
              tabIndex={0}
              aria-label={`${item.file.name}, position ${pos + 1} of ${items.length}. Alt + arrow keys to move`}
              className={`flex items-center gap-2.5 px-2 py-2 rounded-xl ring-1 ring-inset cursor-grab active:cursor-grabbing select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                dragging === pos ? "bg-brand/10 ring-brand shadow-lg" : "bg-tint/[0.03] ring-tint/[0.08] hover:bg-tint/[0.06]"
              }`}
            >
              <span data-grip className="grid place-items-center w-6 h-8 shrink-0 text-fg-subtle touch-none">
                <GripVertical className="w-4 h-4" />
              </span>
              <span className="w-5 text-xs tabular-nums text-fg-subtle text-right">{pos + 1}</span>
              <FileBadge ext="pdf" size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-fg">{item.file.name}</p>
                <p className={`text-xs ${item.problem ? "text-rose-500 dark:text-rose-300" : "text-fg-subtle"}`}>
                  {item.problem === "locked" ? (
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Password protected: unlock it first
                    </span>
                  ) : item.problem === "damaged" ? (
                    "This PDF couldn't be read"
                  ) : (
                    <>
                      {item.pages === null ? <Loader2 className="inline w-3 h-3 animate-spin" /> : plural(item.pages, "page")} ·{" "}
                      {formatSize(item.file.size)}
                    </>
                  )}
                </p>
              </div>
              <div className="flex shrink-0">
                <button
                  type="button"
                  disabled={pos === 0}
                  onClick={() => setItems(move(items, pos, pos - 1))}
                  aria-label="Move up"
                  className="p-1.5 rounded-md text-fg-muted hover:text-fg hover:bg-tint/10 disabled:opacity-30"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={pos === items.length - 1}
                  onClick={() => setItems(move(items, pos, pos + 1))}
                  aria-label="Move down"
                  className="p-1.5 rounded-md text-fg-muted hover:text-fg hover:bg-tint/10 disabled:opacity-30"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setItems(items.filter((x) => x.id !== item.id))}
                  aria-label={`Remove ${item.file.name}`}
                  className="p-1.5 rounded-md text-fg-muted hover:text-rose-400 hover:bg-rose-500/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {items.length < MAX_MERGE_FILES && (
        <Dropzone
          accept={["pdf"]}
          multiple
          compact={items.length > 0}
          onFiles={add}
          icon={Combine}
          title={items.length ? "Add more PDFs" : "Click or drag PDFs here"}
          hint={items.length ? undefined : `Up to ${MAX_MERGE_FILES} PDFs, joined top to bottom. Drag to change the order.`}
        />
      )}
      {error && <InlineError>{error}</InlineError>}

      {items.length >= 2 && (
        <>
          <p className="text-xs text-fg-subtle text-center">
            {plural(items.length, "PDF")} · {plural(totalPages, "page")} in total
          </p>
          <PrimaryButton
            icon={Combine}
            disabled={blocked}
            onClick={() =>
              task.run(async (ctx) => {
                const body = new FormData()
                for (const item of items) body.append("files", item.file)
                return postForm<PdfJob>("/pdf/merge", body, ctx, "Couldn't merge those PDFs")
              })
            }
          >
            Merge {plural(items.length, "PDF")}
          </PrimaryButton>
        </>
      )}
      {items.length === 1 && <Note>Add at least one more PDF to merge.</Note>}
    </div>
  )
}

// ---------------- split ----------------

type SplitMode = "ranges" | "every" | "every_n"

export function SplitPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfFilesJob>()
  const [mode, setMode] = useState<SplitMode>("ranges")
  const [ranges, setRanges] = useState("")
  const [every, setEvery] = useState(2)

  const plan = useMemo((): { groups: number[][] } | { error: string } | null => {
    if (!pdf.pages) return null
    if (mode === "every") return { groups: Array.from({ length: pdf.pages }, (_, i) => [i]) }
    if (mode === "every_n") {
      if (!Number.isInteger(every) || every < 1) return { error: "Enter how many pages go in each file" }
      const groups: number[][] = []
      for (let i = 0; i < pdf.pages; i += every) groups.push(Array.from({ length: Math.min(every, pdf.pages - i) }, (_, k) => i + k))
      return { groups }
    }
    if (!ranges.trim()) return null
    const parsed = parseRanges(ranges, pdf.pages)
    return typeof parsed === "string" ? { error: parsed } : { groups: parsed }
  }, [pdf.pages, mode, ranges, every])

  const groups = plan && "groups" in plan ? plan.groups : null
  const tooMany = groups !== null && groups.length > MAX_SPLIT_FILES

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "PDF split" }}>
        {(job) => <FilesResult job={job} onBack={task.reset} backLabel="Split it differently" />}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && (
        <>
          <Segmented
            options={[
              { value: "ranges", label: "By ranges" },
              { value: "every", label: "Every page" },
              { value: "every_n", label: "Every N pages" },
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === "ranges" && (
            <Field label="Ranges" hint="One file per range" htmlFor="split-ranges">
              <input
                id="split-ranges"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
                placeholder={pdf.pages >= 4 ? `e.g. 1-3, 4-${pdf.pages}` : "e.g. 1, 2"}
                className={inputClass}
                spellCheck={false}
              />
            </Field>
          )}
          {mode === "every_n" && (
            <Field label="Pages per file" htmlFor="split-every">
              <input
                id="split-every"
                type="number"
                min={1}
                max={pdf.pages}
                value={Number.isFinite(every) ? every : ""}
                onChange={(e) => setEvery(Math.floor(Number(e.target.value)))}
                className={inputClass}
              />
            </Field>
          )}

          {plan && "error" in plan && <InlineError>{plan.error}</InlineError>}
          {tooMany && <InlineError>That would make {groups.length} files; the limit is {MAX_SPLIT_FILES}.</InlineError>}
          {groups && !tooMany && (
            <div className="space-y-2">
              <p className="text-xs text-fg-subtle">
                Makes {plural(groups.length, "file")}
                {mode === "ranges" && groups.some((g, i) => groups.some((h, j) => j !== i && g.some((p) => h.includes(p)))) &&
                  " (some pages are in more than one)"}
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto [scrollbar-width:thin]">
                {groups.slice(0, 200).map((g, i) => (
                  <span key={i} className="rounded-md px-2 py-1 text-xs tabular-nums bg-tint/[0.05] ring-1 ring-inset ring-tint/10 text-fg-3">
                    {g.length === 1 ? `p. ${g[0] + 1}` : `pp. ${g[0] + 1}–${g[g.length - 1] + 1}`}
                  </span>
                ))}
                {groups.length > 200 && <span className="px-2 py-1 text-xs text-fg-subtle">+{groups.length - 200} more</span>}
              </div>
            </div>
          )}

          <RunButton
            pdf={pdf}
            icon={Scissors}
            disabled={!groups || tooMany || (groups.length < 2 && mode !== "ranges")}
            onClick={() =>
              task.run((ctx) =>
                sendPdf<PdfFilesJob>(
                  "/pdf/split",
                  pdf,
                  { mode, ...(mode === "ranges" ? { ranges } : {}), ...(mode === "every_n" ? { every: String(every) } : {}) },
                  ctx,
                  "Couldn't split that PDF",
                ),
              )
            }
          >
            Split into {groups && !tooMany ? plural(groups.length, "file") : "files"}
          </RunButton>
        </>
      )}
    </div>
  )
}

// ---------------- extract / delete ----------------

function PickPages({ pdf, kind }: { pdf: PdfHandle; kind: "extract" | "delete" }) {
  const task = useTask<PdfJob>()
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [text, setText] = useState("")
  const extract = kind === "extract"

  const parsed = useMemo(() => (text.trim() && pdf.pages ? parsePages(text, pdf.pages) : null), [text, pdf.pages])
  const textError = typeof parsed === "string" ? parsed : null

  const fromGrid = (next: Set<number>) => {
    setSelected(next)
    setText(formatPages(next))
  }
  const fromText = (value: string) => {
    setText(value)
    const p = value.trim() && pdf.pages ? parsePages(value, pdf.pages) : []
    if (typeof p !== "string") setSelected(new Set(p))
  }

  const all = () => fromGrid(new Set(Array.from({ length: pdf.pages }, (_, i) => i)))
  const count = selected.size
  const removingAll = !extract && count === pdf.pages && count > 0

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: extract ? "Pages extracted" : "Pages deleted" }}>
        {(job) => <JobResult job={job} pdf={pdf} onBack={task.reset} />}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && (
        <>
          <Field
            label={extract ? "Pages to extract" : "Pages to delete"}
            hint={count ? `${plural(count, "page")} selected` : "Click pages or type them"}
            htmlFor="pick-pages"
          >
            <input
              id="pick-pages"
              value={text}
              onChange={(e) => fromText(e.target.value)}
              placeholder="e.g. 1-3, 5, 8-"
              className={inputClass}
              spellCheck={false}
            />
          </Field>
          {textError && <InlineError>{textError}</InlineError>}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-fg-subtle">Shift-click to pick a run of pages.</p>
            <SelectButtons
              onAll={all}
              onNone={() => fromGrid(new Set())}
              onInvert={() => fromGrid(new Set(Array.from({ length: pdf.pages }, (_, i) => i).filter((i) => !selected.has(i))))}
            />
          </div>
          <PageGrid pdf={pdf} selected={selected} onChange={fromGrid} tone={extract ? "keep" : "remove"} />
          {removingAll && <InlineError>You can&apos;t delete every page. Leave at least one.</InlineError>}
          <RunButton
            pdf={pdf}
            icon={extract ? FileOutput : Trash2}
            disabled={!count || Boolean(textError) || removingAll}
            onClick={() =>
              task.run((ctx) =>
                sendPdf<PdfJob>(
                  extract ? "/pdf/extract" : "/pdf/delete",
                  pdf,
                  // extract keeps the typed order ("5, 1-2" puts page 5 first)
                  { pages: !textError && text.trim() ? text : formatPages(selected) },
                  ctx,
                ),
              )
            }
          >
            {extract
              ? count
                ? `Extract ${plural(count, "page")}`
                : "Pick pages to extract"
              : count
                ? `Delete ${plural(count, "page")}`
                : "Pick pages to delete"}
          </RunButton>
        </>
      )}
    </div>
  )
}

export const ExtractPages = ({ pdf }: { pdf: PdfHandle }) => <PickPages pdf={pdf} kind="extract" />
export const DeletePages = ({ pdf }: { pdf: PdfHandle }) => <PickPages pdf={pdf} kind="delete" />

// ---------------- reorder ----------------

export function ReorderPages({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const pages = pdf.pages
  // A new document starts in its own order
  const [saved, setSaved] = useState<{ doc: unknown; order: number[] } | null>(null)
  const order = saved && saved.doc === pdf.doc ? saved.order : Array.from({ length: pages }, (_, i) => i)
  const setOrder = (next: number[]) => setSaved({ doc: pdf.doc, order: next })
  const { dragging, bind } = useSortable(order, setOrder)

  const changed = order.some((p, i) => p !== i)

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "Pages reordered" }}>
        {(job) => <JobResult job={job} pdf={pdf} onBack={task.reset} />}
      </PdfTaskView>
    )
  }

  const doc = pdf.doc
  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && doc && order.length === pages && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-fg-subtle">Drag pages into place. With the keyboard: Alt + arrow keys.</p>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setOrder(order.slice().reverse())}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium text-fg-3 bg-tint/[0.06] hover:bg-tint/[0.12] hover:text-fg"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" /> Reverse
              </button>
              <button
                type="button"
                disabled={!changed}
                onClick={() => setOrder(Array.from({ length: pages }, (_, i) => i))}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium text-fg-3 bg-tint/[0.06] hover:bg-tint/[0.12] hover:text-fg disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" /> Reset
              </button>
            </div>
          </div>
          <div className={`${thumbGrid} max-h-[36rem] overflow-y-auto p-1 -m-1 [scrollbar-width:thin]`}>
            {order.map((page, pos) => (
              <div
                key={page}
                {...bind(pos)}
                tabIndex={0}
                aria-label={`Page ${page + 1}, now in position ${pos + 1}. Alt + arrow keys to move`}
                className={`relative rounded-xl p-1.5 cursor-grab active:cursor-grabbing select-none ring-inset transition-[box-shadow,background-color,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                  dragging === pos ? "ring-2 ring-brand bg-brand/10 scale-[1.03] shadow-xl z-10" : "ring-1 ring-tint/10 bg-tint/[0.03] hover:ring-tint/25"
                }`}
              >
                <PageThumb doc={doc} index={page} width={140} className="rounded-md shadow-sm pointer-events-none" />
                <span
                  data-grip
                  className="absolute top-2.5 left-2.5 grid place-items-center w-7 h-7 rounded-md bg-navy/70 text-cream touch-none sm:hidden"
                >
                  <GripVertical className="w-4 h-4" />
                </span>
                <span className="mt-1.5 flex items-center justify-center gap-1 text-xs tabular-nums">
                  <span className="font-medium text-fg-2">{pos + 1}</span>
                  {page !== pos && <span className="text-fg-subtle">· was {page + 1}</span>}
                </span>
              </div>
            ))}
          </div>
          <RunButton
            pdf={pdf}
            icon={ArrowLeftRight}
            disabled={!changed}
            onClick={() => task.run((ctx) => sendPdf<PdfJob>("/pdf/reorder", pdf, { order: order.map((p) => p + 1).join(",") }, ctx))}
          >
            {changed ? "Save the new order" : "Drag pages to change their order"}
          </RunButton>
        </>
      )}
    </div>
  )
}

// ---------------- odd / even ----------------

export function OddEvenPages({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const [which, setWhich] = useState<"odd" | "even">("odd")
  const kept = useMemo(
    () => Array.from({ length: pdf.pages }, (_, i) => i).filter((i) => (which === "odd" ? i % 2 === 0 : i % 2 === 1)),
    [pdf.pages, which],
  )

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: `${which === "odd" ? "Odd" : "Even"} pages saved` }}>
        {(job) => <JobResult job={job} pdf={pdf} onBack={task.reset} />}
      </PdfTaskView>
    )
  }

  const doc = pdf.doc
  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && doc && (
        <>
          <Segmented
            options={[
              { value: "odd", label: "Odd pages (1, 3, 5…)" },
              { value: "even", label: "Even pages (2, 4, 6…)" },
            ]}
            value={which}
            onChange={setWhich}
          />
          {kept.length ? (
            <>
              <p className="text-xs text-fg-subtle">
                Keeps {plural(kept.length, "page")}: {formatPages(kept).replace(/(\d+)-(\d+)/g, "$1–$2")}
              </p>
              <div className={`${thumbGrid} max-h-72 overflow-y-auto p-1 -m-1 [scrollbar-width:thin]`}>
                {kept.slice(0, 60).map((i) => (
                  <div key={i} className="rounded-xl p-1.5 ring-1 ring-inset ring-tint/10 bg-tint/[0.03]">
                    <PageThumb doc={doc} index={i} width={140} className="rounded-md shadow-sm" />
                    <span className="mt-1.5 block text-center text-xs tabular-nums text-fg-muted">{i + 1}</span>
                  </div>
                ))}
              </div>
              {kept.length > 60 && <p className="text-xs text-fg-subtle text-center">…and {kept.length - 60} more</p>}
            </>
          ) : (
            <Note>This PDF has only one page, so it has no even pages.</Note>
          )}
          <RunButton
            pdf={pdf}
            icon={Columns2}
            disabled={!kept.length}
            onClick={() => task.run((ctx) => sendPdf<PdfJob>("/pdf/odd-even", pdf, { which }, ctx))}
          >
            Save {which} pages
          </RunButton>
        </>
      )}
    </div>
  )
}
