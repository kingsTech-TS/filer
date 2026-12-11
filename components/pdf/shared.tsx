"use client"

import type React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { ArrowRight, Check, Eye, EyeOff, FileText, Loader2, Lock, RotateCcw, X } from "lucide-react"
import Dropzone from "@/components/dropzone"
import SelectedFile from "@/components/selected-file"
import TaskView, { SuccessMark } from "@/components/task-view"
import DownloadButton, { DownloadIconButton } from "@/components/download-button"
import FileBadge from "@/components/file-badge"
import { InlineError, PrimaryButton, SecondaryButton, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { API_URL, ApiError, postForm, toUserMessage, type UploadOptions } from "@/lib/api"
import { formatSize, getExtension, validateFile } from "@/lib/files"
import {
  MAX_PDF_PAGES,
  PdfPasswordError,
  openPdf,
  pageImage,
  plural,
  releasePageImages,
  type PdfFilesJob,
  type PdfJob,
} from "@/lib/pdf"

// ---------------- the open PDF ----------------

export type PdfState = "empty" | "opening" | "locked" | "ready" | "error"

export interface PdfHandle {
  file: File | null
  /** Changes whenever a different file is chosen. */
  fileId: number
  /** pdf.js document, for page previews. */
  doc: PDFDocumentProxy | null
  pages: number
  /** The password it was opened with ("" if none was needed). */
  password: string
  state: PdfState
  error: string | null
  wrongPassword: boolean
  select: (file: File) => void
  unlock: (password: string) => void
  clear: () => void
}

/** One PDF, opened with pdf.js; shared by every PDF sub-tool so switching tools keeps it. */
export function usePdfDoc(): PdfHandle {
  const [file, setFile] = useState<File | null>(null)
  const [fileId, setFileId] = useState(0)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [password, setPassword] = useState("")
  const [state, setState] = useState<PdfState>("empty")
  const [error, setError] = useState<string | null>(null)
  const [wrongPassword, setWrongPassword] = useState(false)
  const token = useRef(0)
  const docRef = useRef<PDFDocumentProxy | null>(null)

  const close = useCallback(() => {
    const d = docRef.current
    docRef.current = null
    if (d) {
      releasePageImages(d)
      void d.loadingTask.destroy()
    }
  }, [])

  useEffect(() => close, [close])

  const open = useCallback(
    async (f: File, pw: string) => {
      const mine = ++token.current
      close()
      setDoc(null)
      setState("opening")
      setError(null)
      try {
        const d = await openPdf(f, pw)
        if (mine !== token.current) {
          void d.loadingTask.destroy()
          return
        }
        if (d.numPages > MAX_PDF_PAGES) {
          void d.loadingTask.destroy()
          setState("error")
          setError(`This PDF has ${d.numPages.toLocaleString()} pages; the limit is ${MAX_PDF_PAGES.toLocaleString()}.`)
          return
        }
        docRef.current = d
        setDoc(d)
        setPassword(pw)
        setWrongPassword(false)
        setState("ready")
      } catch (e) {
        if (mine !== token.current) return
        if (e instanceof PdfPasswordError) {
          setState("locked")
          setWrongPassword(e.wrong)
        } else {
          setState("error")
          setError(toUserMessage(e))
        }
      }
    },
    [close],
  )

  const select = useCallback(
    (f: File) => {
      const err = validateFile(f, ["pdf"])
      if (err) {
        token.current++
        close()
        setFile(null)
        setDoc(null)
        setState("error")
        setError(err)
        return
      }
      setFile(f)
      setFileId((n) => n + 1)
      setPassword("")
      setWrongPassword(false)
      void open(f, "")
    },
    [close, open],
  )

  const unlock = useCallback((pw: string) => file && void open(file, pw), [file, open])

  const clear = useCallback(() => {
    token.current++
    close()
    setFile(null)
    setDoc(null)
    setPassword("")
    setState("empty")
    setError(null)
    setWrongPassword(false)
  }, [close])

  return { file, fileId, doc, pages: doc?.numPages ?? 0, password, state, error, wrongPassword, select, unlock, clear }
}

// ---------------- picking it ----------------

export function PasswordField({
  value,
  onChange,
  placeholder = "Password",
  autoFocus,
  id,
  autoComplete = "off",
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
  id?: string
  autoComplete?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        spellCheck={false}
        maxLength={127}
        className={`${inputClass} pr-10`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        title={show ? "Hide password" : "Show password"}
        className="absolute right-1 top-1/2 -translate-y-1/2 grid place-items-center w-8 h-8 rounded-md text-fg-muted hover:text-fg"
      >
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  )
}

function PasswordPrompt({ pdf }: { pdf: PdfHandle }) {
  const [value, setValue] = useState("")
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (value) pdf.unlock(value)
      }}
      className="animate-fade-up space-y-3 rounded-2xl p-4 bg-amber-500/[0.07] ring-1 ring-inset ring-amber-400/25"
    >
      <div className="flex items-start gap-2.5">
        <Lock className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
        <p className="text-sm text-fg-2">
          {pdf.wrongPassword ? (
            <>That password is wrong. Try again.</>
          ) : (
            <>This PDF is password protected. Enter its password to continue. It&apos;s only used for this file.</>
          )}
        </p>
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <PasswordField value={value} onChange={setValue} autoFocus placeholder="PDF password" />
        </div>
        <button
          type="submit"
          disabled={!value}
          className="shrink-0 h-10 px-4 rounded-lg text-sm font-semibold text-navy bg-brand hover:bg-violet-400 disabled:opacity-50 transition-colors"
        >
          Open
        </button>
      </div>
    </form>
  )
}

/** Drop zone, then the chosen PDF with its page count (and a password prompt if it needs one). */
export function PdfPicker({ pdf, title = "Click or drag a PDF here" }: { pdf: PdfHandle; title?: string }) {
  if (!pdf.file) {
    return (
      <div className="space-y-3">
        <Dropzone accept={["pdf"]} onFiles={(f) => pdf.select(f[0])} icon={FileText} title={title} />
        {pdf.error && <InlineError>{pdf.error}</InlineError>}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <SelectedFile
        file={pdf.file}
        onRemove={pdf.clear}
        aside={
          <span className="shrink-0 inline-flex items-center gap-1.5 text-xs text-fg-subtle tabular-nums">
            {pdf.state === "opening" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {pdf.state === "ready" && (
              <>
                {pdf.password && <Lock className="w-3.5 h-3.5" aria-label="Password protected" />}
                {plural(pdf.pages, "page")}
              </>
            )}
            {pdf.state === "locked" && <Lock className="w-3.5 h-3.5 text-amber-500" />}
          </span>
        }
      />
      {pdf.state === "locked" && <PasswordPrompt pdf={pdf} />}
      {pdf.state === "error" && pdf.error && <InlineError>{pdf.error}</InlineError>}
    </div>
  )
}

// ---------------- page previews ----------------

/** A page preview, rendered when it scrolls into view. */
export function PageThumb({
  doc,
  index,
  width = 160,
  className = "",
  eager = false,
}: {
  doc: PDFDocumentProxy
  index: number
  /** CSS pixels to render at. */
  width?: number
  className?: string
  eager?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState<{ key: string; url: string } | null>(null)
  const key = `${doc.fingerprints[0]}:${index}:${width}`

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let alive = true
    const load = () =>
      pageImage(doc, index, width).then(
        (url) => alive && setImg({ key, url }),
        () => {},
      )
    if (eager) {
      void load()
      return () => {
        alive = false
      }
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          io.disconnect()
          void load()
        }
      },
      { rootMargin: "300px" },
    )
    io.observe(el)
    return () => {
      alive = false
      io.disconnect()
    }
  }, [doc, index, width, key, eager])

  const url = img?.key === key ? img.url : null
  return (
    <div ref={ref} className={`relative overflow-hidden bg-white ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`Page ${index + 1}`} draggable={false} className="block w-full h-auto select-none" />
      ) : (
        <div className="aspect-[3/4] animate-pulse bg-tint/[0.06]" />
      )}
    </div>
  )
}

export const thumbGrid = "grid gap-3 grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]"

/** Click pages to pick them (shift-click picks a run). */
export function PageGrid({
  pdf,
  selected,
  onChange,
  tone,
}: {
  pdf: PdfHandle
  selected: Set<number>
  onChange: (next: Set<number>) => void
  tone: "keep" | "remove"
}) {
  const anchor = useRef<number | null>(null)
  if (!pdf.doc) return null
  const doc = pdf.doc

  const click = (i: number, shift: boolean) => {
    const next = new Set(selected)
    if (shift && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)]
      const on = !selected.has(i)
      for (let p = a; p <= b; p++) {
        if (on) next.add(p)
        else next.delete(p)
      }
    } else if (next.has(i)) next.delete(i)
    else next.add(i)
    anchor.current = i
    onChange(next)
  }

  return (
    <div className={`${thumbGrid} max-h-[32rem] overflow-y-auto p-1 -m-1 [scrollbar-width:thin]`}>
      {Array.from({ length: pdf.pages }, (_, i) => {
        const on = selected.has(i)
        const remove = tone === "remove"
        return (
          <button
            key={i}
            type="button"
            onClick={(e) => click(i, e.shiftKey)}
            aria-pressed={on}
            aria-label={`Page ${i + 1}`}
            className={`group relative rounded-xl p-1.5 text-left transition-all ring-inset ${
              on
                ? remove
                  ? "ring-2 ring-rose-400 bg-rose-500/10"
                  : "ring-2 ring-brand bg-brand/10"
                : "ring-1 ring-tint/10 hover:ring-tint/25 bg-tint/[0.03]"
            }`}
          >
            <PageThumb
              doc={doc}
              index={i}
              width={140}
              className={`rounded-md shadow-sm transition-opacity ${on && remove ? "opacity-35" : ""}`}
            />
            {on && (
              <span
                className={`absolute top-3 right-3 grid place-items-center w-6 h-6 rounded-full text-white shadow animate-pop-in ${
                  remove ? "bg-rose-500" : "bg-brand text-navy"
                }`}
              >
                {remove ? <X className="w-3.5 h-3.5" strokeWidth={3} /> : <Check className="w-3.5 h-3.5" strokeWidth={3} />}
              </span>
            )}
            <span className="mt-1.5 block text-center text-xs tabular-nums text-fg-muted">{i + 1}</span>
          </button>
        )
      })}
    </div>
  )
}

export function SelectButtons({ onAll, onNone, onInvert }: { onAll: () => void; onNone: () => void; onInvert: () => void }) {
  const btn = "h-7 px-2.5 rounded-md text-xs font-medium text-fg-3 bg-tint/[0.06] hover:bg-tint/[0.12] hover:text-fg transition-colors"
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={btn} onClick={onAll}>
        All
      </button>
      <button type="button" className={btn} onClick={onNone}>
        None
      </button>
      <button type="button" className={btn} onClick={onInvert}>
        Invert
      </button>
    </div>
  )
}

// ---------------- talking to the API ----------------

/** POSTs the open PDF (and its password) to a PDF endpoint. */
export function sendPdf<T>(
  path: string,
  pdf: PdfHandle,
  fields: Record<string, string | Blob | [Blob, string]>,
  ctx: UploadOptions,
  fallback = "Couldn't process that PDF",
): Promise<T> {
  if (!pdf.file) return Promise.reject(new ApiError("Choose a PDF first"))
  const body = new FormData()
  body.append("file", pdf.file)
  if (pdf.password) body.append("password", pdf.password)
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) body.append(k, v[0], v[1])
    else body.append(k, v)
  }
  return postForm<T>(path, body, ctx, fallback)
}

/** Fetches JSON about the open PDF (metadata, word count…) whenever it changes. */
export function usePdfInfo<T>(path: string, pdf: PdfHandle) {
  const [state, setState] = useState<{ file: File; password: string; round: number; data?: T; error?: string } | null>(null)
  const [round, setRound] = useState(0)
  const ready = pdf.state === "ready" && pdf.file

  useEffect(() => {
    if (!ready || !pdf.file) return
    const file = pdf.file
    const password = pdf.password
    const controller = new AbortController()
    sendPdf<T>(path, pdf, {}, { signal: controller.signal }, "Couldn't read that PDF").then(
      (data) => setState({ file, password, round, data }),
      (e) => {
        if (!controller.signal.aborted) setState({ file, password, round, error: toUserMessage(e) })
      },
    )
    return () => controller.abort()
    // pdf is a fresh object every render; file + password identify what to fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ready, pdf.file, pdf.password, round])

  const current = state && state.file === pdf.file && state.password === pdf.password && state.round === round ? state : null
  return {
    loading: Boolean(ready && !current),
    data: current?.data ?? null,
    error: current?.error ?? null,
    reload: () => setRound((r) => r + 1),
  }
}

/** Status screen for a PDF job, wrapping the shared TaskView. */
export function PdfTaskView<T>({
  task,
  pdf,
  title,
  children,
}: {
  task: ReturnType<typeof useTask<T>>
  pdf: PdfHandle
  title?: Partial<Record<"uploading" | "processing" | "finished" | "failed", string>>
  children: (result: T) => React.ReactNode
}) {
  if (task.status === "idle") return null
  return (
    <TaskView
      tool="pdf"
      status={task.status}
      progress={task.progress}
      error={task.error}
      onRetry={task.reset}
      title={title}
      inputExt="pdf"
      outputExt="pdf"
      summary={pdf.file && task.status !== "finished" && <SelectedFile file={pdf.file} />}
    >
      {task.result && children(task.result)}
    </TaskView>
  )
}

/** Turns a finished job's file into the PDF being worked on, to chain tools. */
async function adopt(job: { download_url: string; download_name: string }, pdf: PdfHandle) {
  const res = await fetch(`${API_URL}${job.download_url}`)
  if (!res.ok) throw new ApiError("That result has expired. Run the tool again.")
  const blob = await res.blob()
  pdf.select(new File([blob], job.download_name, { type: "application/pdf" }))
}

/** Success screen for a tool that made one PDF. */
export function JobResult({
  job,
  pdf,
  onBack,
  label,
  children,
}: {
  job: PdfJob
  pdf: PdfHandle
  onBack: () => void
  label?: React.ReactNode
  children?: React.ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="space-y-5">
      <SuccessMark
        label={
          label ?? (
            <>
              <span className="font-medium text-fg">{job.download_name}</span>
              <br />
              {job.pages !== undefined && `${plural(job.pages, "page")} · `}
              {formatSize(job.size)}
            </>
          )
        }
      />
      {children}
      <DownloadButton path={job.download_url} fileName={job.download_name} label="Download PDF" />
      {error && <InlineError>{error}</InlineError>}
      <div className="grid gap-2 sm:grid-cols-2">
        <SecondaryButton
          icon={busy ? Loader2 : ArrowRight}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await adopt(job, pdf)
              onBack()
            } catch (e) {
              setError(toUserMessage(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          Keep working on the result
        </SecondaryButton>
        <SecondaryButton icon={RotateCcw} onClick={onBack}>
          Back to the original
        </SecondaryButton>
      </div>
    </div>
  )
}

/** Success screen for a tool that made several files (split, attachments). */
export function FilesResult({
  job,
  onBack,
  backLabel = "Back",
  zipLabel = "Download all as .zip",
}: {
  job: PdfFilesJob
  onBack: () => void
  backLabel?: string
  zipLabel?: string
}) {
  const total = job.files.reduce((s, f) => s + f.size, 0)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-fg-subtle">
        <span>{plural(job.files.length, "file")}</span>
        <span>{formatSize(total)} total</span>
      </div>
      <ul className="space-y-1.5 max-h-80 overflow-y-auto pr-1 -mr-1 [scrollbar-width:thin]">
        {job.files.map((f, i) => (
          <li
            key={f.index}
            className="animate-fade-up flex items-center gap-3 px-2.5 py-2 rounded-xl bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.07]"
            style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}
          >
            <FileBadge ext={getExtension(f.name)} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg">{f.name}</p>
              <p className="text-xs text-fg-subtle">
                {f.pages !== null && `${plural(f.pages, "page")} · `}
                {formatSize(f.size)}
              </p>
            </div>
            <DownloadIconButton path={f.download_url} fileName={f.name} />
          </li>
        ))}
      </ul>
      {job.download_url && job.files.length > 1 && (
        <DownloadButton path={job.download_url} fileName={job.download_name ?? "files.zip"} label={zipLabel} />
      )}
      <SecondaryButton icon={RotateCcw} onClick={onBack}>
        {backLabel}
      </SecondaryButton>
    </div>
  )
}

/** "4.2 MB → 1.1 MB, 74% smaller" */
export function SizeChange({ before, after }: { before: number; after: number }) {
  const saved = before - after
  const pct = before ? Math.round((saved / before) * 100) : 0
  return (
    <div className="flex items-center justify-center gap-3 text-sm tabular-nums">
      <span className="text-fg-muted">{formatSize(before)}</span>
      <ArrowRight className="w-4 h-4 text-fg-subtle" />
      <span className="font-semibold text-fg">{formatSize(after)}</span>
      {saved > 0 && (
        <span className="rounded-full px-2 py-0.5 text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
          {pct}% smaller
        </span>
      )}
    </div>
  )
}

/** The primary action under a sub-tool's options. */
export function RunButton({ pdf, children, ...props }: React.ComponentProps<typeof PrimaryButton> & { pdf: PdfHandle }) {
  if (pdf.state !== "ready") return null
  return <PrimaryButton {...props}>{children}</PrimaryButton>
}

export function Note({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" }) {
  return (
    <p
      className={`rounded-xl px-3 py-2.5 text-sm ring-1 ring-inset ${
        tone === "warn"
          ? "bg-amber-500/[0.07] ring-amber-400/25 text-fg-2"
          : "bg-tint/[0.03] ring-tint/[0.08] text-fg-muted"
      }`}
    >
      {children}
    </p>
  )
}
