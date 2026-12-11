"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import { pageImage, pageSize } from "@/lib/pdf"

export interface PageBox {
  /** Displayed page size in points (rotation applied). */
  w: number
  h: number
}

/**
 * One page, as big as fits (width of the column, and most of the window's height),
 * with an overlay on top sized exactly to it.
 */
export function PageStage({
  doc,
  index,
  children,
}: {
  doc: PDFDocumentProxy
  index: number
  children?: (box: PageBox) => React.ReactNode
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [box, setBox] = useState<{ key: string; w: number; h: number } | null>(null)
  const [img, setImg] = useState<{ key: string; url: string } | null>(null)
  const key = `${doc.fingerprints[0]}:${index}`

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => setRoom({ width: el.clientWidth, height: Math.max(320, window.innerHeight * 0.78) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener("resize", measure)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])

  useEffect(() => {
    let alive = true
    pageSize(doc, index).then(
      ({ width, height }) => alive && setBox({ key, w: width, h: height }),
      () => {},
    )
    return () => {
      alive = false
    }
  }, [doc, index, key])

  const size = box?.key === key ? box : null
  const width = size && room.width ? Math.floor(Math.min(room.width, room.height * (size.w / size.h))) : 0

  useEffect(() => {
    if (!width) return
    let alive = true
    pageImage(doc, index, width).then(
      (url) => alive && setImg({ key, url }),
      () => {},
    )
    return () => {
      alive = false
    }
  }, [doc, index, width, key])

  const url = img?.key === key ? img.url : null

  return (
    <div ref={wrap} className="w-full">
      {size && width > 0 ? (
        <div
          className="relative mx-auto bg-white shadow-lg shadow-black/10 ring-1 ring-tint/10 select-none"
          style={{ width, aspectRatio: `${size.w} / ${size.h}` }}
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={`Page ${index + 1}`} draggable={false} className="absolute inset-0 w-full h-full" />
          ) : (
            <div className="absolute inset-0 grid place-items-center">
              <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
            </div>
          )}
          {children?.({ w: size.w, h: size.h })}
        </div>
      ) : (
        <div className="mx-auto aspect-[3/4] max-h-[70vh] rounded bg-tint/[0.05] animate-pulse" />
      )}
    </div>
  )
}

export function PageNav({
  index,
  count,
  onChange,
  aside,
}: {
  index: number
  count: number
  onChange: (index: number) => void
  aside?: React.ReactNode
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const go = (i: number) => onChange(Math.min(count - 1, Math.max(0, i)))
  const btn =
    "grid place-items-center w-9 h-9 rounded-lg text-fg-3 bg-tint/[0.05] ring-1 ring-inset ring-tint/10 hover:bg-tint/10 hover:text-fg disabled:opacity-35 transition-colors"
  return (
    <div className="flex items-center justify-center gap-2">
      <button type="button" className={btn} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous page">
        <ChevronLeft className="w-4 h-4" />
      </button>
      <label className="inline-flex items-center gap-1.5 text-sm text-fg-muted tabular-nums">
        Page
        <input
          value={draft ?? String(index + 1)}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            if (draft) go(Number(draft) - 1)
            setDraft(null)
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          inputMode="numeric"
          aria-label="Page number"
          className="w-12 h-9 rounded-lg text-center text-sm text-fg bg-tint/[0.04] ring-1 ring-inset ring-tint/10 focus:outline-none focus:ring-2 focus:ring-violet-400/60"
        />
        of {count}
      </label>
      <button type="button" className={btn} onClick={() => go(index + 1)} disabled={index >= count - 1} aria-label="Next page">
        <ChevronRight className="w-4 h-4" />
      </button>
      {aside}
    </div>
  )
}

/** Pointer position as fractions (0–1) of an element's box. */
export function fractionOf(e: { clientX: number; clientY: number }, el: Element): [number, number] {
  const r = el.getBoundingClientRect()
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]
}
