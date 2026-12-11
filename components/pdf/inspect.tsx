"use client"

import type React from "react"
import { Loader2, Paperclip, RotateCw } from "lucide-react"
import { CopyButton, InlineError } from "@/components/controls"
import FileBadge from "@/components/file-badge"
import DownloadButton, { DownloadIconButton } from "@/components/download-button"
import { formatSize, getExtension } from "@/lib/files"
import { plural, type PdfOutFile } from "@/lib/pdf"
import { Note, PdfPicker, usePdfInfo, type PdfHandle } from "@/components/pdf/shared"

function Loading() {
  return (
    <p className="flex items-center justify-center gap-2 py-6 text-sm text-fg-subtle">
      <Loader2 className="w-4 h-4 animate-spin" /> Reading the PDF…
    </p>
  )
}

function Tiles({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl p-3 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
          <p className="text-xs text-fg-subtle">{label}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-fg">{value}</p>
        </div>
      ))}
    </div>
  )
}

/** Wraps an inspector: picker, loading, error with retry. */
function Inspector<T>({
  pdf,
  path,
  children,
}: {
  pdf: PdfHandle
  path: string
  children: (data: T) => React.ReactNode
}) {
  const info = usePdfInfo<T>(path, pdf)
  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {info.loading && <Loading />}
      {info.error && (
        <div className="space-y-2">
          <InlineError>{info.error}</InlineError>
          <button
            type="button"
            onClick={info.reload}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-fg-3 bg-tint/[0.06] hover:bg-tint/[0.12]"
          >
            <RotateCw className="w-3.5 h-3.5" /> Try again
          </button>
        </div>
      )}
      {info.data && <div className="space-y-5 animate-fade-up">{children(info.data)}</div>}
    </div>
  )
}

// ---------------- word count ----------------

interface WordCount {
  words: number
  characters: number
  characters_no_spaces: number
  pages: number
  reading_minutes: number
  reading_time: string
  per_page: { page: number; words: number; characters: number; characters_no_spaces: number }[]
  pages_without_text: number[]
  note: string | null
}

export function WordCountPdf({ pdf }: { pdf: PdfHandle }) {
  return (
    <Inspector<WordCount> pdf={pdf} path="/pdf/word-count">
      {(d) => {
        const most = Math.max(1, ...d.per_page.map((p) => p.words))
        const summary = `${d.words.toLocaleString()} words, ${d.characters.toLocaleString()} characters (${d.characters_no_spaces.toLocaleString()} without spaces), ${plural(d.pages, "page")}, about ${d.reading_time} to read`
        return (
          <>
            <Tiles
              items={[
                ["Words", d.words.toLocaleString()],
                ["Characters", d.characters.toLocaleString()],
                ["Without spaces", d.characters_no_spaces.toLocaleString()],
                ["Reading time", d.reading_time],
              ]}
            />
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-fg-subtle">Reading time at 238 words a minute.</p>
              <CopyButton text={summary} label="Copy summary" />
            </div>
            {d.note && <Note tone="warn">{d.note}</Note>}
            {!d.note && d.pages_without_text.length > 0 && (
              <Note>
                {plural(d.pages_without_text.length, "page")} without text (often pictures or scans):{" "}
                {d.pages_without_text.slice(0, 30).join(", ")}
                {d.pages_without_text.length > 30 && "…"}
              </Note>
            )}
            {d.per_page.length > 1 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Per page</h3>
                <ul className="max-h-80 overflow-y-auto space-y-1 pr-1 [scrollbar-width:thin]">
                  {d.per_page.map((p) => (
                    <li key={p.page} className="grid grid-cols-[3rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm">
                      <span className="text-fg-subtle tabular-nums">p. {p.page}</span>
                      <span className="h-2 rounded-full bg-tint/[0.06] overflow-hidden">
                        <span className="block h-full rounded-full bg-brand" style={{ width: `${(p.words / most) * 100}%` }} />
                      </span>
                      <span className="text-right tabular-nums text-fg-2">{p.words.toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )
      }}
    </Inspector>
  )
}

// ---------------- fonts ----------------

interface FontInfo {
  name: string
  type: string
  embedded: boolean
  subset: boolean
  status: string
  pages: number[]
}

interface Fonts {
  fonts: FontInfo[]
  count: number
  embedded: number
  not_embedded: number
  pages: number
}

function pageList(pages: number[]) {
  if (!pages.length) return "—"
  const parts: string[] = []
  for (let i = 0; i < pages.length; ) {
    let j = i
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++
    parts.push(j > i ? `${pages[i]}–${pages[j]}` : `${pages[i]}`)
    i = j + 1
  }
  return parts.length > 8 ? `${parts.slice(0, 8).join(", ")}…` : parts.join(", ")
}

function FontStatus({ f }: { f: FontInfo }) {
  const [label, tone] = f.embedded
    ? [f.subset ? "Embedded subset" : "Embedded", "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"]
    : f.status.startsWith("standard")
      ? ["Standard font", "bg-sky-500/15 text-sky-700 dark:text-sky-300"]
      : ["Not embedded", "bg-amber-500/15 text-amber-700 dark:text-amber-300"]
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`} title={f.status}>{label}</span>
}

export function FontsPdf({ pdf }: { pdf: PdfHandle }) {
  return (
    <Inspector<Fonts> pdf={pdf} path="/pdf/fonts">
      {(d) =>
        d.count === 0 ? (
          <Note>No fonts found. The pages are probably pictures (a scan) or drawn shapes, with no real text.</Note>
        ) : (
          <>
            <Tiles items={[["Fonts", d.count], ["Embedded", d.embedded], ["Not embedded", d.not_embedded], ["Pages", d.pages]]} />
            {d.fonts.some((f) => !f.embedded && !f.status.startsWith("standard")) && (
              <Note tone="warn">
                Fonts that aren&apos;t embedded are swapped for a similar one on computers that don&apos;t have them, so the text may look different or
                reflow. Converting or printing to PDF with &quot;embed fonts&quot; turned on fixes it.
              </Note>
            )}
            <ul className="space-y-1.5">
              {d.fonts.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.07]">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{f.name}</p>
                    <p className="truncate text-xs text-fg-subtle">
                      {f.type} · {f.pages.length === 1 ? "page" : "pages"} {pageList(f.pages)}
                    </p>
                  </div>
                  <FontStatus f={f} />
                </li>
              ))}
            </ul>
          </>
        )
      }
    </Inspector>
  )
}

// ---------------- attachments ----------------

interface Attachments {
  files: PdfOutFile[]
  file_count: number
  download_url: string | null
  download_name?: string
}

export function AttachmentsPdf({ pdf }: { pdf: PdfHandle }) {
  return (
    <Inspector<Attachments> pdf={pdf} path="/pdf/attachments">
      {(d) =>
        d.files.length === 0 ? (
          <Note>This PDF has no attached files.</Note>
        ) : (
          <>
            <p className="text-sm text-fg-muted">
              {plural(d.files.length, "file")} inside this PDF. Only open files you trust.
            </p>
            <ul className="space-y-1.5">
              {d.files.map((f) => (
                <li key={f.index} className="flex items-center gap-3 px-2.5 py-2 rounded-xl bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.07]">
                  {getExtension(f.name) ? <FileBadge ext={getExtension(f.name)} size="sm" /> : <Paperclip className="w-5 h-5 mx-2 text-fg-subtle" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-fg">{f.name}</p>
                    <p className="text-xs text-fg-subtle">{formatSize(f.size)}</p>
                  </div>
                  <DownloadIconButton path={f.download_url} fileName={f.name} />
                </li>
              ))}
            </ul>
            {d.download_url && d.files.length > 1 && (
              <DownloadButton path={d.download_url} fileName={d.download_name ?? "attachments.zip"} label="Download all as .zip" />
            )}
          </>
        )
      }
    </Inspector>
  )
}

// ---------------- color spaces ----------------

interface ImageInfo {
  width: number
  height: number
  color_space: string
  family: "RGB" | "CMYK" | "Gray" | "Other"
  bits_per_component: number | null
  compression: string | null
  has_transparency: boolean
  pages: number[]
}

interface ColorSpaces {
  images: ImageInfo[]
  image_count: number
  summary: Record<"RGB" | "CMYK" | "Gray" | "Other", number>
  annotations: { type: string; count: number; pages: number[] }[]
  annotation_count: number
  output_intent: string | null
  pages: number
}

const FAMILY_TONE: Record<string, string> = {
  RGB: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  CMYK: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300",
  Gray: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
  Other: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
}

export function ColorSpacesPdf({ pdf }: { pdf: PdfHandle }) {
  return (
    <Inspector<ColorSpaces> pdf={pdf} path="/pdf/color-spaces">
      {(d) => (
        <>
          <Tiles items={[["RGB images", d.summary.RGB], ["CMYK images", d.summary.CMYK], ["Gray images", d.summary.Gray], ["Other", d.summary.Other]]} />
          <p className="text-sm text-fg-muted">
            {d.summary.CMYK && d.summary.RGB
              ? "This PDF mixes RGB and CMYK images. Printers usually want CMYK; screens use RGB."
              : d.summary.CMYK
                ? "The images are CMYK, ready for print."
                : d.image_count
                  ? "No CMYK images: fine for screens, but a print shop may ask for CMYK."
                  : "This PDF has no images."}
            {d.output_intent && ` Output intent: ${d.output_intent}.`}
          </p>
          {d.images.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Images ({d.image_count})</h3>
              <ul className="max-h-96 overflow-y-auto space-y-1.5 pr-1 [scrollbar-width:thin]">
                {d.images.map((img, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-xl px-3 py-2.5 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.07]">
                    <span className={`shrink-0 w-14 text-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${FAMILY_TONE[img.family]}`}>
                      {img.family}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-fg">
                        {img.color_space} · {img.width.toLocaleString()} × {img.height.toLocaleString()} px
                      </p>
                      <p className="truncate text-xs text-fg-subtle">
                        {[
                          img.bits_per_component && `${img.bits_per_component}-bit`,
                          img.compression,
                          img.has_transparency && "transparency",
                          `${img.pages.length === 1 ? "page" : "pages"} ${pageList(img.pages)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Annotations ({d.annotation_count})</h3>
            {d.annotations.length ? (
              <ul className="space-y-1.5">
                {d.annotations.map((a) => (
                  <li key={a.type} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.07]">
                    <span className="text-fg">{a.type}</span>
                    <span className="text-xs text-fg-subtle tabular-nums">
                      {a.count} · {a.pages.length === 1 ? "page" : "pages"} {pageList(a.pages)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fg-subtle">No annotations (links, comments, highlights, form fields…).</p>
            )}
          </div>
        </>
      )}
    </Inspector>
  )
}
