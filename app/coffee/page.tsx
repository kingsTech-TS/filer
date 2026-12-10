import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Heart, Server, Sparkles } from "lucide-react"
import Logo from "@/components/logo"
import ThemeToggle from "@/components/theme-toggle"
import CoffeeCup from "@/components/coffee-cup"
import CoffeeButton from "@/components/coffee-button"

export const metadata: Metadata = {
  title: "Buy me a coffee — Filer",
  description: "Filer is free with no sign-up. If it saved you some time, you can buy me a coffee to help keep it running.",
}

const REASONS = [
  {
    icon: Server,
    title: "Keeps the servers on",
    text: "Every conversion, cut-out and QR code is processed in the cloud. Coffees pay for that.",
  },
  {
    icon: Sparkles,
    title: "Funds new tools",
    text: "More formats, more QR styles and new tools come from the time your support buys.",
  },
  {
    icon: Heart,
    title: "Keeps Filer free",
    text: "No sign-up, no ads and no paywall, for everyone, including people who can't chip in.",
  },
]

/** Three wisps of steam drifting up off the cup. */
function Steam() {
  return (
    <svg aria-hidden viewBox="0 0 60 40" className="w-16 h-11 text-fg-subtle" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
      <path className="animate-steam" d="M14 38c-6-8 6-12 0-20s4-12 0-16" />
      <path className="animate-steam [animation-delay:-0.9s]" d="M30 38c-6-8 6-12 0-20s4-12 0-16" />
      <path className="animate-steam [animation-delay:-1.8s]" d="M46 38c-6-8 6-12 0-20s4-12 0-16" />
    </svg>
  )
}

export default function CoffeePage() {
  return (
    <div className="relative min-h-screen bg-page text-fg">
      <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 py-5">
        <Logo />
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
        <section className="px-3 sm:px-6">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[32px] bg-sunken/60 ring-1 ring-tint/10">
            <div aria-hidden className="absolute inset-0 bg-dots [mask-image:radial-gradient(ellipse_70%_70%_at_50%_35%,black_30%,transparent_100%)]" />
            <div aria-hidden className="absolute left-1/2 top-24 -translate-x-1/2 w-80 h-80 rounded-full bg-brand/20 blur-3xl" />

            <div className="relative mx-auto flex max-w-2xl flex-col items-center px-5 pt-12 pb-16 sm:pt-16 sm:pb-20 text-center">
              <Steam />
              <div className="animate-float [--tilt:-4deg]">
                <CoffeeCup
                  className="w-32 h-32 sm:w-36 sm:h-36 rounded-[28px] shadow-xl shadow-navy/15 animate-pop-in"
                  cupClassName="h-[5.5rem] sm:h-24"
                />
              </div>

              <h1 className="mt-8 text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.05] animate-fade-up">
                Buy me a <span className="text-violet-600 dark:text-brand">coffee</span>
              </h1>
              <p className="mt-5 max-w-lg text-base sm:text-lg text-fg-muted animate-fade-up [animation-delay:80ms]">
                Filer is free, with no sign-up and no ads. If it saved you some time, a coffee helps keep it running.
              </p>

              <CoffeeButton className="group mt-8 inline-flex items-center gap-3 h-14 pl-2 pr-6 rounded-2xl text-base font-semibold text-navy bg-brand hover:bg-violet-400 shadow-[0_12px_40px] shadow-brand/40 transition-colors animate-fade-up [animation-delay:140ms]">
                <CoffeeCup className="w-10 h-10 rounded-xl transition-transform group-hover:-rotate-6" cupClassName="h-7" />
                Buy me a coffee
              </CoffeeButton>
              <p className="mt-4 text-sm text-fg-subtle">Any amount by bank transfer.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-violet-600 dark:text-brand">Where it goes</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight">What a coffee pays for</h2>
          </div>
          <ul className="mt-10 grid gap-4 md:grid-cols-3">
            {REASONS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-2xl p-6 bg-card ring-1 ring-tint/10">
                <span className="grid place-items-center w-10 h-10 rounded-xl bg-brand/15 text-violet-700 dark:text-brand">
                  <Icon className="w-5 h-5" />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-fg-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-20">
          <div className="relative overflow-hidden rounded-[28px] bg-navy px-6 py-12 text-center dark:ring-1 dark:ring-tint/10">
            <div aria-hidden className="absolute -right-20 -top-24 w-80 h-80 rounded-full bg-brand/25 blur-3xl" />
            <h2 className="relative text-2xl sm:text-3xl font-semibold tracking-tight text-cream">Can&apos;t chip in? No problem.</h2>
            <p className="relative mt-3 text-cream/70">Telling a friend about Filer helps just as much.</p>
            <Link
              href="/"
              className="relative mt-7 inline-flex items-center gap-2 h-11 px-6 rounded-xl font-semibold text-navy bg-cream hover:bg-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Filer
            </Link>
          </div>
        </section>
      </main>

      <footer className="bg-navy py-6 text-center text-xs text-cream/60 dark:bg-transparent dark:border-t dark:border-tint/10">
        © {new Date().getFullYear()} Filer
      </footer>
    </div>
  )
}
