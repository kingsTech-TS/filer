"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

const SECTIONS = [
  { id: "tools", label: "Tools" },
  { id: "how", label: "How it works" },
]

/**
 * Phone navigation for the homepage: a floating dock that appears once you scroll
 * past the hero, highlights the section you're reading and links to Get Started.
 */
export default function HomeDock() {
  const [visible, setVisible] = useState(false)
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 420)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })

    // The section crossing the middle of the screen counts as the one being read
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id)
      },
      { rootMargin: "-45% 0px -50% 0px" },
    )
    for (const { id } of SECTIONS) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }
    return () => {
      window.removeEventListener("scroll", onScroll)
      observer.disconnect()
    }
  }, [])

  return (
    <nav
      aria-label="Sections"
      inert={!visible}
      className={`md:hidden fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible ? "translate-y-0 opacity-100" : "translate-y-24 opacity-0 pointer-events-none"
      }`}
    >
      <div className="flex items-center gap-1 rounded-full bg-navy/95 p-1.5 text-cream shadow-2xl shadow-navy/40 ring-1 ring-white/10 backdrop-blur-md">
        {SECTIONS.map(({ id, label }) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === id ? "location" : undefined}
            className={`h-10 px-4 inline-flex items-center rounded-full text-sm font-medium transition-colors ${
              active === id ? "bg-white/15 text-cream" : "text-cream/65 hover:text-cream"
            }`}
          >
            {label}
          </a>
        ))}
        <Link
          href="/get-started"
          className="h-10 pl-4 pr-3 inline-flex items-center gap-1.5 rounded-full bg-brand text-sm font-semibold text-navy shadow-lg shadow-brand/30 active:scale-[0.97] transition"
        >
          Get Started <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </nav>
  )
}
