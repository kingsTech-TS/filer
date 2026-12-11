import type { PDFDocumentProxy } from "pdfjs-dist"
import {
  ArrowLeftRight,
  BookOpenText,
  Columns2,
  Combine,
  FileCog,
  FileOutput,
  FileX2,
  Highlighter,
  KeyRound,
  Lock,
  LockOpen,
  Minimize2,
  Palette,
  Paperclip,
  Scaling,
  Scissors,
  Signature,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react"
import { ApiError } from "@/lib/api"

// ---------------- the PDF sub-tools ----------------

export type PdfToolId =
  | "merge"
  | "split"
  | "extract"
  | "reorder"
  | "delete"
  | "odd-even"
  | "compress"
  | "resize"
  | "annotate"
  | "sign"
  | "metadata"
  | "strip-metadata"
  | "protect"
  | "unlock"
  | "change-password"
  | "word-count"
  | "fonts"
  | "attachments"
  | "color-spaces"

export interface PdfToolInfo {
  id: PdfToolId
  label: string
  description: string
  icon: LucideIcon
}

export const PDF_GROUPS: { name: string; tools: PdfToolInfo[] }[] = [
  {
    name: "Organize",
    tools: [
      { id: "merge", label: "Merge PDFs", description: "Combine several PDFs into one, in any order", icon: Combine },
      { id: "split", label: "Split PDF", description: "Split by ranges, every page or every N pages", icon: Scissors },
      { id: "extract", label: "Extract pages", description: "Pick pages and save them as a new PDF", icon: FileOutput },
      { id: "reorder", label: "Reorder pages", description: "Drag pages into a new order", icon: ArrowLeftRight },
      { id: "delete", label: "Delete pages", description: "Remove unwanted pages", icon: Trash2 },
      { id: "odd-even", label: "Odd or even pages", description: "Split out odd or even pages, e.g. for duplex scans", icon: Columns2 },
    ],
  },
  {
    name: "Optimize",
    tools: [
      { id: "compress", label: "Compress PDF", description: "Make a PDF smaller by shrinking its images", icon: Minimize2 },
      { id: "resize", label: "Resize pages", description: "Scale pages to A4, Letter, A3, A5 or Legal", icon: Scaling },
    ],
  },
  {
    name: "Edit",
    tools: [
      { id: "annotate", label: "Annotate", description: "Highlight, underline, draw and comment", icon: Highlighter },
      { id: "sign", label: "Sign PDF", description: "Draw or type a signature and place it", icon: Signature },
    ],
  },
  {
    name: "Document info",
    tools: [
      { id: "metadata", label: "Edit metadata", description: "View and edit title, author and document info", icon: FileCog },
      { id: "strip-metadata", label: "Remove metadata", description: "Strip author, software and XMP metadata", icon: FileX2 },
    ],
  },
  {
    name: "Security",
    tools: [
      { id: "protect", label: "Protect PDF", description: "Encrypt a PDF with a password (AES-256)", icon: Lock },
      { id: "unlock", label: "Unlock PDF", description: "Remove a password or printing/copying restrictions", icon: LockOpen },
      { id: "change-password", label: "Change password", description: "Replace the password or permissions of a protected PDF", icon: KeyRound },
    ],
  },
  {
    name: "Inspect",
    tools: [
      { id: "word-count", label: "Word counter", description: "Words, characters, reading time and per-page counts", icon: BookOpenText },
      { id: "fonts", label: "Font inspector", description: "Which fonts are used, embedded or substituted", icon: Type },
      { id: "attachments", label: "Attachments", description: "List and save files embedded inside a PDF", icon: Paperclip },
      { id: "color-spaces", label: "Color spaces", description: "Image color spaces (RGB, CMYK, gray) and annotation types", icon: Palette },
    ],
  },
]

export const PDF_TOOLS = PDF_GROUPS.flatMap((g) => g.tools)
export const PDF_TOOL_BY_ID = Object.fromEntries(PDF_TOOLS.map((t) => [t.id, t])) as Record<PdfToolId, PdfToolInfo>
export const isPdfToolId = (v: unknown): v is PdfToolId => typeof v === "string" && v in PDF_TOOL_BY_ID

// Must match filer-api's pdf_service limits
export const MAX_PDF_PAGES = 2000
export const MAX_MERGE_FILES = 20
export const MAX_SPLIT_FILES = 500

// ---------------- API results ----------------

/** A tool that makes one PDF. */
export interface PdfJob {
  job_id: string
  download_url: string
  download_name: string
  size: number
  original_size: number
  pages?: number
  [extra: string]: unknown
}

export interface PdfOutFile {
  index: number
  name: string
  size: number
  pages: number | null
  download_url: string
}

/** A tool that makes several files (split, attachments). */
export interface PdfFilesJob {
  job_id?: string
  download_url: string | null
  download_name?: string
  files: PdfOutFile[]
}

// ---------------- pdf.js ----------------

let pdfjs: Promise<typeof import("pdfjs-dist")> | null = null

/** Loads pdf.js on first use (it's large and browser-only). */
export function loadPdfJs() {
  pdfjs ??= import("pdfjs-dist").then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()
    return lib
  })
  return pdfjs
}

/** The PDF needs a password to open (`wrong`: the one given didn't work). */
export class PdfPasswordError extends Error {
  constructor(public wrong: boolean) {
    super(wrong ? "That password is wrong." : "This PDF is password protected.")
  }
}

export async function openPdf(file: File, password?: string): Promise<PDFDocumentProxy> {
  const lib = await loadPdfJs()
  const data = new Uint8Array(await file.arrayBuffer())
  const task = lib.getDocument({ data, password: password || undefined })
  try {
    return await task.promise
  } catch (e) {
    if (e instanceof lib.PasswordException) {
      throw new PdfPasswordError(e.code === lib.PasswordResponses.INCORRECT_PASSWORD)
    }
    throw new ApiError("That PDF couldn't be opened. It may be damaged, or not really a PDF.")
  }
}

/** A page's size as displayed (rotation applied), in points. */
export async function pageSize(doc: PDFDocumentProxy, index: number) {
  const page = await doc.getPage(index + 1)
  const { width, height } = page.getViewport({ scale: 1 })
  return { width, height }
}

const renders = new WeakMap<PDFDocumentProxy, Map<string, Promise<string>>>()

/**
 * Renders a page to an image (object URL), `width` CSS pixels wide, sharp on hi-DPI screens.
 * Results are cached per document; call releasePageImages when done with the document.
 */
export function pageImage(doc: PDFDocumentProxy, index: number, width: number): Promise<string> {
  let cache = renders.get(doc)
  if (!cache) renders.set(doc, (cache = new Map()))
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const px = Math.ceil((width * dpr) / 50) * 50 // fewer distinct sizes → more cache hits
  const key = `${index}:${px}`
  let job = cache.get(key)
  if (!job) {
    job = (async () => {
      const page = await doc.getPage(index + 1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: px / base.width })
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88))
      canvas.width = canvas.height = 0
      if (!blob) throw new Error("Couldn't draw the page")
      return URL.createObjectURL(blob)
    })()
    job.catch(() => cache.delete(key))
    cache.set(key, job)
  }
  return job
}

export function releasePageImages(doc: PDFDocumentProxy) {
  const cache = renders.get(doc)
  if (!cache) return
  for (const job of cache.values()) job.then(URL.revokeObjectURL, () => {})
  renders.delete(doc)
}

// ---------------- page lists ----------------

/**
 * "1-3, 5, 8-" → groups of 0-based page indexes, mirroring filer-api's parse_ranges.
 * Returns an error message instead when the list is invalid.
 */
export function parseRanges(spec: string, count: number): number[][] | string {
  const text = spec.toLowerCase().replace(/\s+/g, "")
  if (!text) return "Enter the pages, e.g. 1-3,5"
  const groups: number[][] = []
  for (const part of text.split(",")) {
    if (!part) continue
    const m = /^(\d+|end|last)?(?:(-)(\d+|end|last)?)?$/.exec(part)
    if (!m || (m[1] === undefined && m[3] === undefined)) return `'${part}' isn't a page or range. Use numbers like 1-3,5`
    const num = (v: string | undefined, fallback: number) => (v === undefined ? fallback : v === "end" || v === "last" ? count : Number(v))
    const start = num(m[1], 1)
    const end = m[2] ? num(m[3], count) : start
    for (const p of [start, end]) {
      if (p < 1 || p > count) return `Page ${p} doesn't exist; this PDF has ${count} page${count === 1 ? "" : "s"}`
    }
    if (start > end) return `'${part}' goes backwards; write it as ${end}-${start}`
    groups.push(Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i))
  }
  return groups.length ? groups : "Enter the pages, e.g. 1-3,5"
}

/** Like parseRanges, flattened, repeats dropped, in the order given. */
export function parsePages(spec: string, count: number): number[] | string {
  const groups = parseRanges(spec, count)
  if (typeof groups === "string") return groups
  return [...new Set(groups.flat())]
}

/** 0-based indexes → "1-3, 5, 8-10" (sorted). */
export function formatPages(indexes: Iterable<number>): string {
  const sorted = [...new Set(indexes)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j > i ? `${sorted[i] + 1}-${sorted[j] + 1}` : `${sorted[i] + 1}`)
    i = j + 1
  }
  return parts.join(", ")
}

export const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`
