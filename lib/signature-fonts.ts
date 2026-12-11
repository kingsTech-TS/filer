import { Caveat, Dancing_Script, Great_Vibes } from "next/font/google"

// Self-hosted at build time; loaded only when a typed signature uses them
const greatVibes = Great_Vibes({ weight: "400", subsets: ["latin", "latin-ext"], preload: false })
const dancing = Dancing_Script({ weight: "600", subsets: ["latin", "latin-ext"], preload: false })
const caveat = Caveat({ weight: "500", subsets: ["latin", "latin-ext"], preload: false })

export const SIGNATURE_FONTS = [
  { id: "elegant", label: "Elegant", family: greatVibes.style.fontFamily, weight: 400 },
  { id: "flowing", label: "Flowing", family: dancing.style.fontFamily, weight: 600 },
  { id: "casual", label: "Casual", family: caveat.style.fontFamily, weight: 500 },
] as const

export type SignatureFontId = (typeof SIGNATURE_FONTS)[number]["id"]
