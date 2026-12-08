"use client"

import type React from "react"
import { useRef, useState } from "react"
import { CloudUpload, Plus, type LucideIcon } from "lucide-react"
import { MAX_FILE_SIZE_MB } from "@/lib/api"

interface DropzoneProps {
  /** Allowed extensions; null accepts anything. */
  accept: string[] | null
  multiple?: boolean
  disabled?: boolean
  onFiles: (files: File[]) => void
  title?: string
  /** Shown under the title instead of the extension chips. */
  hint?: React.ReactNode
  icon?: LucideIcon
  /** Slim "add more" bar instead of the large drop area. */
  compact?: boolean
}

export default function Dropzone({
  accept,
  multiple = false,
  disabled = false,
  onFiles,
  title,
  hint,
  icon: Icon = CloudUpload,
  compact = false,
}: DropzoneProps) {
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    setDragActive(e.type === "dragenter" || e.type === "dragover")
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (disabled) return
    const files = Array.from(e.dataTransfer.files)
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (files.length) onFiles(files)
    e.target.value = ""
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      multiple={multiple}
      accept={accept ? accept.map((e) => `.${e}`).join(",") : undefined}
      onChange={handleChange}
      className="hidden"
    />
  )

  const dragProps = {
    onDragEnter: handleDrag,
    onDragLeave: handleDrag,
    onDragOver: handleDrag,
    onDrop: handleDrop,
  }

  if (compact) {
    return (
      <>
        {input}
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          {...dragProps}
          className={`w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl border border-dashed text-sm transition-colors disabled:opacity-50 ${
            dragActive
              ? "border-violet-400/70 bg-violet-500/10 text-violet-200"
              : "border-tint/15 text-fg-muted hover:border-violet-400/40 hover:text-fg-2 hover:bg-tint/[0.03]"
          }`}
        >
          <Plus className="w-4 h-4" />
          {dragActive ? "Drop to add" : (title ?? "Add more files")}
        </button>
      </>
    )
  }

  return (
    <>
      {input}
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        {...dragProps}
        className={`group relative w-full overflow-hidden rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-all duration-300 disabled:opacity-50 ${
          dragActive
            ? "border-violet-500 bg-violet-500/15 scale-[1.01]"
            : "border-violet-500/50 bg-violet-500/[0.07] hover:border-violet-500/80 hover:bg-violet-500/10"
        }`}
      >
        <div
          className={`relative mx-auto mb-3 grid place-items-center w-12 h-12 transition-transform duration-300 ${
            dragActive ? "-translate-y-1 scale-110" : "group-hover:-translate-y-0.5"
          }`}
        >
          <Icon className="w-8 h-8 text-fg-2" strokeWidth={1.6} />
        </div>
        <p className="relative text-sm font-medium text-fg">
          {dragActive ? (
            "Drop it like it's hot"
          ) : (
            <>
              {title ?? (multiple ? "Click or drag your files here" : "Click or drag your file here")}
            </>
          )}
        </p>
        <div className="relative mt-4">
          {hint ??
            (accept && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {accept.map((e) => (
                  <span
                    key={e}
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wide text-fg-muted bg-tint/5 ring-1 ring-inset ring-tint/5"
                  >
                    {e}
                  </span>
                ))}
              </div>
            ))}
        </div>
        <p className="relative mt-3 text-xs text-fg-subtle">
          Up to {MAX_FILE_SIZE_MB} MB{multiple ? " per file" : ""}
        </p>
      </button>
    </>
  )
}
