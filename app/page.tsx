import Link from "next/link"
import { ArrowRight, Check, Download, MousePointerClick, Upload } from "lucide-react"
import Logo, { LogoMark } from "@/components/logo"
import ThemeToggle from "@/components/theme-toggle"
import FileBadge from "@/components/file-badge"
import HomeDock from "@/components/home-dock"
import CoffeeCup from "@/components/coffee-cup"
import { TOOLS, TOOL_BY_ID } from "@/lib/tools"
import { MAX_FILE_SIZE_MB, MAX_ZIP_FILES } from "@/lib/api"

const card = "rounded-2xl bg-card ring-1 ring-tint/10 shadow-xl shadow-navy/10 dark:shadow-black/30"

/** Small labelled tile, like a sticky note pointing at a tool. */
function ToolTag({ id, className }: { id: keyof typeof TOOL_BY_ID; className: string }) {
  const { icon: Icon, label } = TOOL_BY_ID[id]
  return (
    <div className={`absolute hidden lg:flex items-center gap-2 px-3 py-2 text-xs font-medium text-fg-2 animate-float ${card} ${className}`}>
      <Icon className="w-3.5 h-3.5 text-violet-600 dark:text-brand" />
      {label}
    </div>
  )
}

/** Deterministic little QR-like pattern for the mock card. */
function MiniQr() {
  const cells = Array.from({ length: 81 }, (_, i) => {
    const x = i % 9
    const y = Math.floor(i / 9)
    const finder = (x < 3 && y < 3) || (x > 5 && y < 3) || (x < 3 && y > 5)
    return finder ? !(x % 6 === 1 && y % 6 === 1) : (x * 7 + y * 13 + x * y) % 3 === 0
  })
  return (
    <div className="grid grid-cols-9 gap-px p-1.5 rounded-md bg-white w-16 h-16">
      {cells.map((on, i) => (
        <span key={i} className={on ? "bg-navy rounded-[1px]" : ""} />
      ))}
    </div>
  )
}

const FORMATS = ["pdf", "docx", "xlsx", "png", "mp4", "zip"]

const STEPS = [
  {
    icon: Upload,
    title: "Upload",
    text: `Drag and drop or browse. Up to ${MAX_FILE_SIZE_MB} MB per file, and up to ${MAX_ZIP_FILES} files in one zip.`,
  },
  {
    icon: MousePointerClick,
    title: "Pick what you need",
    text: "Choose an output format, a size, a background cut-out, a favicon style or a link to encode.",
  },
  {
    icon: Download,
    title: "Download",
    text: "Your file is processed in the cloud and ready to download in seconds.",
  },
]

export default function Home() {
  return (
    <div className="relative min-h-screen bg-page text-fg">
      {/* Nav */}
      <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 py-5">
        <Logo />
        <nav aria-label="Main" className="hidden md:flex items-center gap-8 text-sm font-medium text-fg-3">
          <a href="#tools" className="hover:text-fg transition-colors">Tools</a>
          <a href="#how" className="hover:text-fg transition-colors">How it works</a>
          <a href="#formats" className="hover:text-fg transition-colors">Formats</a>
          <Link href="/coffee" className="inline-flex items-center gap-1.5 hover:text-fg transition-colors">
            <CoffeeCup className="w-6 h-6 rounded-md" cupClassName="h-4" /> Buy me a coffee
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/get-started"
            className="inline-flex items-center h-9 px-4 rounded-lg text-sm font-semibold text-navy bg-brand hover:bg-violet-400 shadow-md shadow-brand/25 transition-colors"
          >
            Get Started
          </Link>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="px-3 sm:px-6">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[32px] bg-sunken/60 ring-1 ring-tint/10">
            <div aria-hidden className="absolute inset-0 bg-dots [mask-image:radial-gradient(ellipse_80%_70%_at_50%_40%,black_30%,transparent_100%)]" />
            {/* Dotted guide lines fanning out from the mark */}
            <svg aria-hidden className="absolute inset-0 w-full h-full text-violet-500/40" preserveAspectRatio="none" viewBox="0 0 1000 600">
              <g stroke="currentColor" strokeWidth="1.5" strokeDasharray="1 7" strokeLinecap="round" fill="none">
                <path d="M500 130 L120 0" />
                <path d="M500 130 L880 0" />
                <path d="M500 130 L0 210" />
                <path d="M500 130 L1000 210" />
                <path d="M500 130 L330 0" />
                <path d="M500 130 L670 0" />
              </g>
            </svg>

            {/* Floating tool cards (decorative) */}
            <div aria-hidden>
              <ToolTag id="convert" className="top-14 left-10" />
              <div className={`absolute hidden lg:block top-12 left-44 p-2.5 animate-float [animation-delay:-2s] [--tilt:4deg] ${card}`}>
                <div className="flex items-center gap-2">
                  <FileBadge ext="docx" size="sm" />
                  <ArrowRight className="w-3.5 h-3.5 text-fg-subtle" />
                  <FileBadge ext="pdf" size="sm" />
                </div>
              </div>

              <ToolTag id="remove-bg" className="top-48 left-6" />
              <div className={`absolute hidden lg:block top-44 left-40 p-1.5 animate-float [animation-delay:-4s] [--tilt:-5deg] ${card}`}>
                <div className="relative w-14 h-16 rounded-lg bg-checker overflow-hidden">
                  <span className="absolute left-1/2 top-2.5 -translate-x-1/2 w-5 h-5 rounded-full bg-violet-400" />
                  <span className="absolute left-1/2 bottom-0 -translate-x-1/2 w-10 h-6 rounded-t-full bg-navy" />
                </div>
              </div>

              <ToolTag id="qr" className="top-14 right-36" />
              <div className={`absolute hidden lg:block top-10 right-10 p-1.5 animate-float [animation-delay:-1s] [--tilt:6deg] ${card}`}>
                <MiniQr />
              </div>

              <ToolTag id="favicon" className="top-52 right-40" />
              <div className={`absolute hidden lg:flex items-end gap-1.5 top-48 right-10 p-2.5 animate-float [animation-delay:-3s] [--tilt:-4deg] ${card}`}>
                <LogoMark className="w-4 h-4 rounded-[4px] shadow-none" iconClassName="w-3 h-3" />
                <LogoMark className="w-6 h-6 rounded-md shadow-none" iconClassName="w-4 h-4" />
                <LogoMark className="w-9 h-9 rounded-lg shadow-none" iconClassName="w-5 h-5" />
              </div>

              {/* Optimize card, bottom left */}
              <div className={`absolute hidden lg:block bottom-16 left-8 w-64 p-4 animate-float [animation-delay:-5s] [--tilt:-6deg] ${card}`}>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Optimize</p>
                <div className="mt-3 flex items-center gap-3">
                  <FileBadge ext="png" size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-fg-2">photo.png</p>
                    <div className="mt-1.5 h-1.5 rounded-full bg-tint/10">
                      <div className="h-full w-1/3 rounded-full bg-brand" />
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-fg-subtle">Smaller file, same look</p>
              </div>

              {/* Zip card, bottom right */}
              <div className={`absolute hidden lg:block bottom-14 right-8 w-64 p-4 animate-float [animation-delay:-2.5s] [--tilt:5deg] ${card}`}>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Zip</p>
                <ul className="mt-3 space-y-2">
                  {["notes.txt", "budget.xlsx", "cover.jpg"].map((n) => (
                    <li key={n} className="flex items-center gap-2 text-xs text-fg-3">
                      <span className="w-1.5 h-1.5 rounded-full bg-tint/30" />
                      {n}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex items-center gap-2 rounded-lg bg-tint/[0.04] px-2.5 py-2">
                  <FileBadge ext="zip" size="sm" />
                  <span className="text-xs font-semibold text-fg-2">files.zip</span>
                  <Check className="ml-auto w-4 h-4 text-emerald-500" />
                </div>
              </div>
            </div>

            {/* Copy */}
            <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center px-5 pt-16 sm:pt-20 pb-40 sm:pb-44 text-center">
              <LogoMark className="w-16 h-16 rounded-2xl animate-pop-in" iconClassName="w-8 h-8" />
              <h1 className="mt-8 text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.05] text-fg animate-fade-up">
                Every file tool.
                <br />
                <span className="text-violet-600 dark:text-brand">One place.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base sm:text-lg text-fg-muted animate-fade-up [animation-delay:80ms]">
                Convert documents, media and spreadsheets, remove photo backgrounds, optimize and resize images, zip and unzip
                files, generate favicons, and turn links into QR codes — in seconds.
              </p>

              <div id="formats" className="mt-7 flex items-center gap-3 scroll-mt-24 animate-fade-up [animation-delay:140ms]">
                <div className="flex -space-x-2">
                  {["pdf", "xlsx", "pptx", "jpg", "mp3", "mp4"].map((e) => (
                    <span key={e} className="rounded-lg ring-2 ring-page bg-card">
                      <FileBadge ext={e} size="sm" />
                    </span>
                  ))}
                </div>
                <span className="text-left text-sm text-fg-muted">Docs, sheets, slides, images, audio &amp; video</span>
              </div>

              <Link
                href="/get-started"
                className="mt-8 inline-flex items-center gap-2 h-12 px-7 rounded-xl text-base font-semibold text-navy bg-brand hover:bg-violet-400 shadow-[0_12px_40px] shadow-brand/40 transition-colors animate-fade-up [animation-delay:200ms]"
              >
                Get Started for Free
              </Link>
              <p className="mt-4 text-sm text-fg-subtle">No sign-up required.</p>
            </div>

            {/* Format tiles along the bottom */}
            <div aria-hidden className="absolute inset-x-0 bottom-6 flex justify-center gap-3 sm:gap-5">
              {FORMATS.map((ext, i) => (
                <span
                  key={ext}
                  style={{ ["--tilt" as string]: `${[-8, 6, -4, 7, -6, 5][i]}deg`, animationDelay: `${-i * 0.9}s` }}
                  className={`${i >= 4 ? "hidden sm:grid" : "grid"} place-items-center p-2 animate-float ${card} ${i % 2 ? "mt-6" : ""}`}
                >
                  <FileBadge ext={ext} size="md" />
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Tools */}
        <section id="tools" className="mt-24 bg-navy py-20 scroll-mt-0 dark:bg-transparent dark:py-0">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-brand">Tools</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight text-cream">Fifteen tools for everyday files</h2>
            <p className="mt-3 text-cream/70 dark:text-fg-muted">Pick one and get going — no account, no install.</p>
          </div>
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TOOLS.map(({ id, icon: Icon, label, description, featured }) => (
              <Link
                key={id}
                href={`/get-started?tool=${id}`}
                className="group relative flex items-start gap-4 sm:block rounded-2xl p-4 sm:p-5 bg-cream ring-1 ring-tint/10 hover:ring-brand hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/20 transition-all dark:bg-card"
              >
                <span className="grid place-items-center w-10 h-10 shrink-0 rounded-xl bg-navy text-brand dark:bg-brand/15">
                  <Icon className="w-5 h-5" />
                </span>
                {featured && (
                  <span className="absolute top-3 right-3 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-navy">
                    Featured
                  </span>
                )}
                <div className="min-w-0">
                <h3 className="sm:mt-4 font-semibold">{label === "Remove BG" ? "Remove background" : label}</h3>
                <p className="mt-1 text-sm text-fg-subtle">{description}</p>
                <span className="mt-4 hidden sm:inline-flex items-center gap-1 text-sm font-medium text-violet-600 dark:text-brand">
                  Open <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
                </div>
              </Link>
            ))}
          </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl px-4 sm:px-6 pt-24 scroll-mt-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-violet-600 dark:text-brand">How it works</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight">Upload, pick, download</h2>
          </div>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="rounded-2xl p-6 bg-card ring-1 ring-tint/10">
                <div className="flex items-center gap-3">
                  <span className="grid place-items-center w-10 h-10 rounded-xl bg-brand/15 text-violet-700 dark:text-brand">
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="text-sm font-semibold text-fg-subtle">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-fg-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* CTA band */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-24">
          <div className="relative overflow-hidden rounded-[28px] bg-navy px-6 py-14 text-center dark:ring-1 dark:ring-tint/10">
            <div aria-hidden className="absolute -right-20 -top-24 w-80 h-80 rounded-full bg-brand/25 blur-3xl" />
            <h2 className="relative text-3xl sm:text-4xl font-semibold tracking-tight text-cream">Got a file to sort out?</h2>
            <p className="relative mt-3 text-cream/70">Free, fast, and no sign-up.</p>
            <Link
              href="/get-started"
              className="relative mt-8 inline-flex items-center gap-2 h-12 px-7 rounded-xl font-semibold text-navy bg-brand hover:bg-violet-400 transition-colors"
            >
              Get Started <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </main>

      <HomeDock />
      <footer className="bg-navy pt-6 pb-24 md:pb-6 text-center text-xs text-cream/60 dark:bg-transparent dark:border-t dark:border-tint/10">
        <Link
          href="/coffee"
          className="mb-4 inline-flex items-center gap-2 h-9 pl-1.5 pr-4 rounded-full bg-white/10 text-sm font-medium text-cream hover:bg-white/15 transition-colors"
        >
          <CoffeeCup className="w-6 h-6 rounded-full" cupClassName="h-4" /> Buy me a coffee
        </Link>
        <p>© {new Date().getFullYear()} Filer</p>
      </footer>
    </div>
  )
}
