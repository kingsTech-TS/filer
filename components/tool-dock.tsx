"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeft, ChevronLeft, ChevronRight, X } from "lucide-react"
import ThemeToggle from "@/components/theme-toggle"
import { TOOLS, type ToolId } from "@/lib/tools"

/**
 * Mobile/tablet tool navigation for the Get Started page: a floating dock with the
 * current tool (tap for all tools, swipe or use the arrows to step through them)
 * and a bottom sheet listing every tool. Hidden from the lg breakpoint, where the
 * sidebar takes over.
 */
export default function ToolDock({ tool, onSelect }: { tool: ToolId; onSelect: (id: ToolId) => void }) {
  const [open, setOpen] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number; swiped: boolean } | null>(null)

  const index = TOOLS.findIndex((t) => t.id === tool)
  const current = TOOLS[index]
  const CurrentIcon = current.icon
  const step = (delta: number) => onSelect(TOOLS[(index + delta + TOOLS.length) % TOOLS.length].id)

  // While the sheet is open: Escape closes it, the page behind doesn't scroll, focus starts on the current tool
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("keydown", onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    sheetRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = overflow
    }
  }, [open])

  const pick = (id: ToolId) => {
    setOpen(false)
    if (id !== tool) onSelect(id)
  }

  return (
    <>
      <nav
        aria-label="Tools"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none"
      >
        <div
          className="pointer-events-auto flex items-center gap-1 rounded-full bg-navy/95 p-1.5 text-cream shadow-2xl shadow-navy/40 ring-1 ring-white/10 backdrop-blur-md animate-fade-up"
          onTouchStart={(e) => {
            const t = e.touches[0]
            touch.current = { x: t.clientX, y: t.clientY, swiped: false }
          }}
          onTouchEnd={(e) => {
            const start = touch.current
            if (!start) return
            const t = e.changedTouches[0]
            const dx = t.clientX - start.x
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(t.clientY - start.y)) {
              start.swiped = true
              step(dx < 0 ? 1 : -1)
            }
          }}
        >
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous tool"
            className="grid place-items-center w-10 h-10 rounded-full text-cream/70 hover:text-cream hover:bg-white/10 active:scale-90 transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              // A swipe on the dock changes tool; it shouldn't also open the sheet
              if (touch.current?.swiped) {
                touch.current = null
                return
              }
              setOpen(true)
            }}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={`${current.label}, tool ${index + 1} of ${TOOLS.length}. Show all tools`}
            className="flex items-center gap-2.5 h-11 min-w-[11.5rem] pl-1.5 pr-4 rounded-full bg-brand text-navy shadow-lg shadow-brand/30 active:scale-[0.97] transition"
          >
            <span className="grid place-items-center w-8 h-8 shrink-0 rounded-full bg-navy text-brand">
              <CurrentIcon className="w-4 h-4" />
            </span>
            <span key={tool} className="min-w-0 text-left leading-tight animate-fade-up">
              <span className="block truncate text-sm font-semibold">{current.label}</span>
              <span className="flex items-center gap-1 mt-0.5" aria-hidden>
                {TOOLS.map((t, i) => (
                  <span
                    key={t.id}
                    className={`h-1 rounded-full transition-all duration-300 ${i === index ? "w-3 bg-navy" : "w-1 bg-navy/30"}`}
                  />
                ))}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next tool"
            className="grid place-items-center w-10 h-10 rounded-full text-cream/70 hover:text-cream hover:bg-white/10 active:scale-90 transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </nav>

      {/* All-tools sheet */}
      <div className={`lg:hidden fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`} inert={!open}>
        <div
          onClick={() => setOpen(false)}
          className={`absolute inset-0 bg-navy/50 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}
        />
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label="All tools"
          className={`absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[28px] bg-cream p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl dark:bg-card transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open ? "translate-y-0" : "translate-y-full"
          }`}
        >
          <div aria-hidden className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-tint/20" />
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">All tools</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="grid place-items-center w-9 h-9 rounded-full bg-tint/5 text-fg-muted hover:text-fg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <ul className="mt-4 grid grid-cols-2 gap-2.5">
            {TOOLS.map(({ id, label, icon: Icon, description }, i) => {
              const active = id === tool
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => pick(id)}
                    aria-current={active ? "page" : undefined}
                    style={{ transitionDelay: open ? `${60 + i * 30}ms` : "0ms" }}
                    className={`flex h-full w-full flex-col items-start gap-2 rounded-2xl p-3.5 text-left transition-all duration-300 ${
                      open ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
                    } ${active ? "bg-navy text-cream" : "bg-white/70 ring-1 ring-inset ring-tint/10 dark:bg-tint/5"}`}
                  >
                    <span
                      className={`grid place-items-center w-9 h-9 rounded-xl ${active ? "bg-brand text-navy" : "bg-navy text-brand dark:bg-brand/15"}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold">{label}</span>
                    <span className={`text-xs leading-snug ${active ? "text-cream/70" : "text-fg-subtle"}`}>{description}</span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="mt-5 flex items-center justify-between border-t border-tint/10 pt-4">
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg">
              <ArrowLeft className="w-4 h-4" /> Back to home
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </>
  )
}
