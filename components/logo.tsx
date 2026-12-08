import Link from "next/link"

/** Filer mark: navy tile with an orange file-arrow glyph. */
export function LogoMark({ className = "w-9 h-9 rounded-xl", iconClassName = "w-5 h-5" }: { className?: string; iconClassName?: string }) {
  return (
    <span className={`grid place-items-center shrink-0 bg-navy ring-1 ring-inset ring-white/10 shadow-lg shadow-navy/25 ${className}`}>
      <svg viewBox="0 0 24 24" className={`text-brand ${iconClassName}`} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
        <path d="M9 13h6M13 10l3 3-3 3" />
      </svg>
    </span>
  )
}

export default function Logo({ href = "/", textClassName = "text-fg" }: { href?: string; textClassName?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4">
      <LogoMark />
      <span className={`text-lg font-semibold tracking-tight ${textClassName}`}>Filer</span>
    </Link>
  )
}
