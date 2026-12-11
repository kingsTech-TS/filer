"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, ChevronDown, ShieldCheck } from "lucide-react"
import Logo from "@/components/logo"
import ThemeToggle from "@/components/theme-toggle"
import CoffeeCup from "@/components/coffee-cup"
import CoffeeButton from "@/components/coffee-button"
import ToolDock from "@/components/tool-dock"
import FileBadge from "@/components/file-badge"
import ConvertTool from "@/components/tools/convert-tool"
import ZipTool from "@/components/tools/zip-tool"
import UnzipTool from "@/components/tools/unzip-tool"
import FaviconTool from "@/components/tools/favicon-tool"
import QrTool from "@/components/tools/qr-tool"
import ImageTool from "@/components/tools/image-tool"
import WatermarkTool from "@/components/tools/watermark-tool"
import PdfTool from "@/components/tools/pdf-tool"
import BlurTool from "@/components/tools/blur-tool"
import MemeTool from "@/components/tools/meme-tool"
import ColorTool from "@/components/tools/color-tool"
import GradientTool from "@/components/tools/gradient-tool"
import SvgTool from "@/components/tools/svg-tool"
import { RELATED_TOOLS, TOOL_BY_ID, TOOL_GROUPS, groupOf, type ToolId } from "@/lib/tools"
import { MAX_FILE_SIZE_MB, MAX_ZIP_FILES } from "@/lib/api"
import type { PdfToolId } from "@/lib/pdf"

const panel = "rounded-2xl bg-cream ring-1 ring-tint/[0.08] dark:bg-card dark:ring-tint/10"
const side = "rounded-2xl bg-navy text-cream ring-1 ring-white/5 dark:bg-card dark:ring-tint/10"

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
const FEATURE: Record<"gradient" | "remove-bg", { title: string; lines: string[] }> = {
  gradient: {
    title: "Gradient generator",
    lines: ["Linear, radial and conic gradients", "Copy the CSS or download a 4K wallpaper"],
  },
  "remove-bg": {
    title: "Remove background",
    lines: ["Cut the subject out of any photo", "Download it as a transparent PNG"],
  },
}

function ToolView({ tool, pdfTool }: { tool: ToolId; pdfTool?: PdfToolId | null }) {
  switch (tool) {
    case "convert":
      return <ConvertTool mode="convert" />
    case "pdf":
      return <PdfTool initial={pdfTool} />
    case "remove-bg":
      return <ConvertTool mode="remove-bg" />
    case "watermark":
      return <WatermarkTool />
    case "optimize":
      return <ImageTool mode="optimize" />
    case "resize":
      return <ImageTool mode="resize" />
    case "blur":
      return <BlurTool />
    case "meme":
      return <MemeTool />
    case "color":
      return <ColorTool />
    case "gradient":
      return <GradientTool />
    case "svg":
      return <SvgTool />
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

export default function Workspace({ initialTool, initialPdfTool }: { initialTool: ToolId; initialPdfTool?: PdfToolId | null }) {
  const [tool, setTool] = useState<ToolId>(initialTool)
  // Sidebar sections that are expanded; the open tool's section always is
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set([groupOf(initialTool)]))
  const toggleGroup = (name: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  const current = TOOL_BY_ID[tool]
  const featured = tool === "gradient" ? "remove-bg" : "gradient"
  const FeaturedIcon = TOOL_BY_ID[featured].icon

  const select = (id: ToolId) => {
    setTool(id)
    setOpenGroups((prev) => (prev.has(groupOf(id)) ? prev : new Set(prev).add(groupOf(id))))
    window.history.replaceState(null, "", `/get-started?tool=${id}`)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  return (
    <div className="min-h-screen bg-navy p-2 pb-28 sm:p-6 sm:pb-28 lg:p-10 dark:bg-[#0b1230]">
      <div className="mx-auto grid max-w-[88rem] gap-4 rounded-[28px] bg-sunken p-3 sm:p-5 dark:bg-page grid-cols-[minmax(0,1fr)] lg:grid-cols-[14.5rem_minmax(0,1fr)] xl:grid-cols-[14.5rem_minmax(0,1fr)_18.75rem]">
        {/* Left: brand, tools, info. Sticks while the middle column scrolls; scrolls itself if taller than the window */}
        <aside className="flex min-w-0 flex-col gap-4 self-start lg:row-span-2 xl:row-span-1 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:rounded-2xl [scrollbar-width:none] [&>*]:shrink-0">
          <div className={`${side} flex flex-col p-4`}>
            <div className="flex items-center justify-between gap-2 px-2 pt-1">
              <Logo textClassName="text-cream" />
              <Link href="/" className="lg:hidden inline-flex items-center gap-1.5 text-sm text-cream/70 hover:text-cream">
                <ArrowLeft className="w-4 h-4" /> Home
              </Link>
            </div>
            <nav
              aria-label="Tools"
              className="mt-5 hidden lg:flex flex-col gap-1"
            >
              {TOOL_GROUPS.map(({ name, tools }) => {
                const open = openGroups.has(name)
                const hasActive = tools.includes(tool)
                return (
                  <div key={name}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(name)}
                      aria-expanded={open}
                      className="flex w-full items-center justify-between h-8 px-3 rounded-lg text-[11px] font-semibold uppercase tracking-wider text-cream/45 hover:text-cream/80 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        {name}
                        {!open && hasActive && <span className="w-1.5 h-1.5 rounded-full bg-brand" aria-label="(current tool)" />}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        {!open && <span className="font-mono normal-case tracking-normal">{tools.length}</span>}
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
                      </span>
                    </button>
                    {open && (
                      <div className="mt-0.5 mb-1.5 flex flex-col gap-0.5 animate-fade-up">
                        {tools.map((id) => {
                          const { label, icon: Icon } = TOOL_BY_ID[id]
                          const active = id === tool
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => select(id)}
                              aria-current={active ? "page" : undefined}
                              className={`shrink-0 inline-flex items-center gap-3 h-9 px-3 rounded-xl text-sm transition-colors ${
                                active
                                  ? "bg-brand font-semibold text-navy"
                                  : "font-medium text-cream/75 hover:bg-white/[0.06] hover:text-cream"
                              }`}
                            >
                              <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                              {label}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </nav>
            <Link
              href="/"
              className="mt-4 hidden lg:inline-flex items-center gap-3 h-11 px-3 rounded-xl text-sm font-medium text-cream/75 hover:text-cream"
            >
              <ArrowLeft className="w-[18px] h-[18px]" strokeWidth={1.8} /> Back to home
            </Link>
          </div>

          <div className={`${side} hidden lg:flex flex-col items-center p-5 text-center`}>
            <span className="grid place-items-center w-14 h-14 rounded-full bg-brand/15 ring-4 ring-brand/10">
              <ShieldCheck className="w-6 h-6 text-brand" />
            </span>
            <p className="mt-3 font-semibold">Free · No sign-up</p>
            <p className="mt-0.5 text-xs text-cream/60">No account needed</p>
            <p className="mt-3 text-sm text-cream/85">
              {MAX_FILE_SIZE_MB} MB per file
              <br />
              {MAX_ZIP_FILES} files per zip
            </p>
            <Link
              href="/#how"
              className="mt-4 flex w-full items-center justify-center h-10 rounded-xl text-sm font-semibold bg-cream text-navy hover:bg-white transition-colors"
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
              <ToolView tool={tool} pdfTool={tool === initialTool ? initialPdfTool : null} />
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
                    className="group flex items-start gap-3 rounded-xl p-4 text-left ring-1 ring-inset ring-tint/10 hover:ring-brand transition-all"
                  >
                    <span className="grid place-items-center w-10 h-10 shrink-0 rounded-xl bg-navy text-brand dark:bg-brand/15">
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
        <aside className="flex min-w-0 flex-col gap-4 self-start md:grid md:grid-cols-2 md:items-start xl:flex lg:col-start-2 xl:col-start-auto xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto xl:rounded-2xl [scrollbar-width:none] [&>*]:shrink-0">          <div className="relative overflow-hidden rounded-2xl bg-navy p-5 text-cream ring-1 ring-white/5 dark:bg-card dark:ring-tint/10">
            <div aria-hidden className="absolute -right-16 -top-16 w-48 h-48 rounded-full bg-brand/30 blur-3xl" />
            <div aria-hidden className="absolute inset-0 bg-dots opacity-25 [--filer-tint:#f7f2ea]" />
            <div className="relative">
              <span className="inline-flex rounded-full bg-cream px-2.5 py-1 text-[11px] font-semibold text-navy">Try this</span>
              <div className="mt-14 flex items-center gap-2">
                <FeaturedIcon className="w-5 h-5 text-brand" />
                <h2 className="text-lg font-semibold">{FEATURE[featured].title}</h2>
              </div>
              {FEATURE[featured].lines.map((l) => (
                <p key={l} className="mt-1.5 text-sm text-cream/75">
                  {l}
                </p>
              ))}
              <button
                type="button"
                onClick={() => select(featured)}
                className="mt-5 flex w-full items-center justify-center h-10 rounded-xl bg-brand text-sm font-semibold text-navy hover:bg-violet-400 transition-colors"
              >
                Try now
              </button>
            </div>
          </div>

          <div className={`${panel} p-4 sm:p-5`}>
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
      <ToolDock tool={tool} onSelect={select} />

      {/* Floating coffee button. On phones it sits above the tool dock, which fills the bottom edge */}
      <div className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 lg:right-8 lg:bottom-8">
        <CoffeeButton
          label="Buy me a coffee"
          className="block rounded-full animate-coffee-bounce hover:[animation-play-state:paused] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        >
          <CoffeeCup
            className="w-14 h-14 lg:w-16 lg:h-16 rounded-full ring-4 ring-brand shadow-xl shadow-navy/30 transition-transform hover:scale-110"
            cupClassName="h-9 lg:h-10"
          />
        </CoffeeButton>
      </div>
    </div>
  )
}
