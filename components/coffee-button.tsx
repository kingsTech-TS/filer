"use client"

import { useRef, useState, type ReactNode } from "react"
import { Check, Copy, X } from "lucide-react"
import CoffeeCup from "@/components/coffee-cup"
import { COFFEE_ACCOUNT } from "@/lib/support"

/** Copy button that briefly confirms with a tick. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        } catch {
          // Clipboard blocked (e.g. insecure context): the number is still selectable
        }
      }}
      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold text-navy bg-brand hover:bg-violet-400 transition-colors"
    >
      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
      {copied ? "Copied" : label}
    </button>
  )
}

/**
 * A button that opens the "Buy me a coffee" pop-up with the bank details.
 * Whatever you pass as children is the button's content.
 */
export default function CoffeeButton({
  className,
  label,
  children,
}: {
  className?: string
  /** Accessible name and hover tooltip, for buttons that show only an icon. */
  label?: string
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { name, bank, number } = COFFEE_ACCOUNT

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} aria-label={label} title={label} className={className}>
        {children}
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="coffee-title"
        // Clicking the dimmed backdrop (the dialog element itself) closes it
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-card p-0 text-left text-fg shadow-2xl ring-1 ring-tint/10 backdrop:bg-navy/60 backdrop:backdrop-blur-sm open:animate-pop-in"
      >
        <div className="relative p-6">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close"
            className="absolute right-4 top-4 grid place-items-center w-8 h-8 rounded-full text-fg-subtle hover:bg-tint/10 hover:text-fg"
          >
            <X className="w-4 h-4" />
          </button>

          <CoffeeCup className="w-14 h-14 rounded-2xl" cupClassName="h-10" />
          <h2 id="coffee-title" className="mt-4 text-xl font-semibold">
            Buy me a coffee
          </h2>
          <p className="mt-1 text-sm text-fg-muted">Send any amount by bank transfer. Thank you!</p>

          <dl className="mt-5 divide-y divide-tint/10 rounded-2xl bg-sunken/70 ring-1 ring-inset ring-tint/10">
            <div className="px-4 py-3">
              <dt className="text-xs font-medium text-fg-subtle">Account name</dt>
              <dd className="mt-0.5 font-semibold">{name}</dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-xs font-medium text-fg-subtle">Bank</dt>
              <dd className="mt-0.5 font-semibold">{bank}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <dt className="text-xs font-medium text-fg-subtle">Account number</dt>
                <dd className="mt-0.5 font-mono text-xl font-semibold tracking-wider select-all">{number}</dd>
              </div>
              <CopyButton text={number} label="Copy" />
            </div>
          </dl>
        </div>
      </dialog>
    </>
  )
}
