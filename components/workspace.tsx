"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, ShieldCheck } from "lucide-react"
import Logo from "@/components/logo"
import ThemeToggle from "@/components/theme-toggle"
import FileBadge from "@/components/file-badge"
import ConvertTool from "@/components/tools/convert-tool"
import ZipTool from "@/components/tools/zip-tool"
import UnzipTool from "@/components/tools/unzip-tool"
import FaviconTool from "@/components/tools/favicon-tool"
import QrTool from "@/components/tools/qr-tool"
import ImageTool from "@/components/tools/image-tool"
import { RELATED_TOOLS, TOOLS, TOOL_BY_ID, type ToolId } from "@/lib/tools"
import { MAX_FILE_SIZE_MB, MAX_ZIP_FILES } from "@/lib/api"

const panel = "rounded-2xl bg-white ring-1 ring-tint/[0.06] dark:bg-card dark:ring-tint/10"

/** What the Convert tool accepts, grouped for the side list. Mirrors CONVERT_INPUTS in convert-tool.tsx. */
const FORMAT_GROUPS = [
  { name: "Documents", badge: "pdf", exts: ["pdf", "docx", "doc", "wps", "txt", "html", "md"] },
  { name: "Slides", badge: "pptx", exts: ["ppt", "pptx"] },
  { name: "Spreadsheets", badge: "xlsx", exts: ["csv", "xls", "xlsm", "xlsx"] },
  { name: "Images", badge: "png", exts: ["png", "jpg", "jpeg", "svg"] },
  { name: "Audio", badge: "mp3", exts: ["mp3", "wav", "wma"] },
  { name: "Video", badge: "mp4", exts: ["mp4"] },
  { name: "Archives", badge: "zip", exts: ["zip", "rar"] },
]

/** The tool spotlighted in the right column. */
const FEATURE: Record<"remove-bg" | "qr", { title: string; lines: string[] }> = {
  "remove-bg": {
    title: "Remove background",
    lines: ["Cut the subject out of any photo", "Download it as a transparent PNG"],
  },
  qr: {
    title: "QR codes & short links",
    lines: ["Turn any link into a QR code", "Shorten the link at the same time"],
  },
}

function ToolView({ tool }: { tool: ToolId }) {
  switch (tool) {
    case "convert":
      return <ConvertTool mode="convert" />
    case "remove-bg":
      return <ConvertTool mode="remove-bg" />
    case "optimize":
      return <ImageTool mode="optimize" />
    case "resize":
      return <ImageTool mode="resize" />
    case "zip":
      return <ZipTool />
    case "unzip":
      return <UnzipTool />
    case "favicon":
      return <FaviconTool />
    case "qr":
      return <QrTool />
  }
}

export default function Workspace({ initialTool }: { initialTool: ToolId }) {
  const [tool, setTool] = useState<ToolId>(initialTool)
  const current = TOOL_BY_ID[tool]
  const featured = tool === "remove-bg" ? "qr" : "remove-bg"
  const FeaturedIcon = TOOL_BY_ID[featured].icon

  const select = (id: ToolId) => {
    setTool(id)
    window.history.replaceState(null, "", `/get-started?tool=${id}`)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  return (
    <div className="min-h-screen bg-navy p-2 sm:p-6 lg:p-10 dark:bg-[#0b1230]">
      <div className="mx-auto grid max-w-[88rem] gap-4 rounded-[28px] bg-page p-3 sm:p-5 lg:grid-cols-[14.5rem_minmax(0,1fr)] xl:grid-cols-[14.5rem_minmax(0,1fr)_18.75rem]">
        {/* Left: brand, tools, info */}
        <aside className="flex flex-col gap-4 lg:row-span-2 xl:row-span-1">
          <div className={`${panel} flex flex-col p-4 lg:flex-1`}>
            <div className="flex items-center justify-between gap-2 px-2 pt-1">
              <Logo />
              <Link href="/" className="lg:hidden inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
                <ArrowLeft className="w-4 h-4" /> Home
              </Link>
            </div>
            <nav
              aria-label="Tools"
              className="mt-6 flex gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-col lg:overflow-visible"
            >
              {TOOLS.map(({ id, label, icon: Icon }) => {
                const active = id === tool
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => select(id)}
                    aria-current={active ? "page" : undefined}
                    className={`shrink-0 inline-flex items-center gap-3 h-11 px-3 rounded-xl text-sm transition-colors ${
                      active
                        ? "bg-violet-500/10 font-semibold text-violet-700 dark:bg-brand/15 dark:text-brand"
                        : "font-medium text-fg-3 hover:bg-tint/[0.04] hover:text-fg"
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                    {label}
                  </button>
                )
              })}
            </nav>
            <Link
              href="/"
              className="mt-auto hidden lg:inline-flex items-center gap-3 h-11 px-3 pt-6 rounded-xl text-sm font-medium text-fg-3 hover:text-fg"
            >
              <ArrowLeft className="w-[18px] h-[18px]" strokeWidth={1.8} /> Back to home
            </Link>
          </div>

          <div className={`${panel} hidden lg:flex flex-col items-center p-5 text-center`}>
            <span className="grid place-items-center w-14 h-14 rounded-full bg-violet-500/10 ring-4 ring-violet-500/10">
              <ShieldCheck className="w-6 h-6 text-violet-700 dark:text-brand" />
            </span>
            <p className="mt-3 font-semibold">Free · No sign-up</p>
            <p className="mt-0.5 text-xs text-fg-subtle">No account needed</p>
            <p className="mt-3 text-sm text-fg-2">
              {MAX_FILE_SIZE_MB} MB per file
              <br />
              {MAX_ZIP_FILES} files per zip
            </p>
            <Link
              href="/#how"
              className="mt-4 flex w-full items-center justify-center h-10 rounded-xl text-sm font-semibold bg-navy text-cream hover:bg-indigo-600 dark:bg-tint/10 dark:hover:bg-tint/15 transition-colors"
            >
              How it works
            </Link>
          </div>
        </aside>

        {/* Center: the active tool */}
        <main className="flex min-w-0 flex-col gap-4">
          <section className={`${panel} p-4 sm:p-6`}>
            <header className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h1 className="text-lg font-semibold">{current.label === "Remove BG" ? "Remove background" : current.label}</h1>
                <p className="mt-0.5 text-sm text-fg-subtle">{current.description}</p>
              </div>
              <ThemeToggle />
            </header>
            <div key={tool} className="animate-fade-up">
              <ToolView tool={tool} />
            </div>
          </section>

          <section className={`${panel} p-4 sm:p-6`}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Recommended tools</h2>
              <Link href="/#tools" className="text-sm font-medium text-fg-2 hover:text-fg">
                View all
              </Link>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {RELATED_TOOLS[tool].map((id) => {
                const { icon: Icon, label, description } = TOOL_BY_ID[id]
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => select(id)}
                    className="group flex items-start gap-3 rounded-xl p-4 text-left ring-1 ring-inset ring-tint/10 hover:ring-violet-500/50 transition-all"
                  >
                    <span className="grid place-items-center w-10 h-10 shrink-0 rounded-xl bg-violet-500/10 text-violet-700 dark:text-brand">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{label}</span>
                      <span className="mt-0.5 block text-sm text-fg-subtle">{description}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        </main>

        {/* Right: spotlight + formats */}
        <aside className="flex flex-col gap-4 lg:col-start-2 xl:col-start-auto">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-violet-400 via-indigo-500 to-navy p-5 text-white">
            <div aria-hidden className="absolute inset-0 bg-dots opacity-30 [--filer-tint:#ffffff]" />
            <div className="relative">
              <span className="inline-flex rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-navy">Try this</span>
              <div className="mt-14 flex items-center gap-2">
                <FeaturedIcon className="w-5 h-5" />
                <h2 className="text-lg font-semibold">{FEATURE[featured].title}</h2>
              </div>
              {FEATURE[featured].lines.map((l) => (
                <p key={l} className="mt-1.5 text-sm text-white/80">
                  {l}
                </p>
              ))}
              <button
                type="button"
                onClick={() => select(featured)}
                className="mt-5 flex w-full items-center justify-center h-10 rounded-xl bg-white text-sm font-semibold text-navy hover:bg-cream transition-colors"
              >
                Try now
              </button>
            </div>
          </div>

          <div className={`${panel} p-4 sm:p-5 flex-1`}>
            <h2 className="font-semibold">Supported formats</h2>
            <ul className="mt-4 divide-y divide-tint/[0.07] rounded-xl ring-1 ring-inset ring-tint/10">
              {FORMAT_GROUPS.map(({ name, badge, exts }) => (
                <li key={name} className="flex items-center gap-3 px-3 py-2.5">
                  <FileBadge ext={badge} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg-2">{name}</p>
                    <p className="truncate text-xs uppercase text-fg-subtle">{exts.join(" · ")}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  )
}
