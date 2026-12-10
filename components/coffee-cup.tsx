import Image from "next/image"

/**
 * The coffee cup icon (transparent PNG) on a cream tile. The cup's outline is
 * navy, so the tile keeps it visible on dark backgrounds too.
 */
export default function CoffeeCup({
  className = "w-10 h-10 rounded-xl ring-1 ring-navy/10",
  cupClassName = "h-7",
}: {
  /** Size, rounding and ring of the cream tile. */
  className?: string
  /** Cup height; give a fixed size such as h-7 (a percentage won't resolve here). */
  cupClassName?: string
}) {
  return (
    <span className={`grid place-items-center shrink-0 bg-cream ${className}`}>
      <Image src="/coffee.png" alt="" width={355} height={512} className={`w-auto ${cupClassName}`} />
    </span>
  )
}
