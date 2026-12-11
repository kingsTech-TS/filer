import { Anton, Bangers, Comic_Neue, Oswald } from "next/font/google"

// Self-hosted at build time; loaded only when the meme preview uses them.
// Same families and weights as MEME_FONTS in filer-api/services/effects_service.py
const anton = Anton({ weight: "400", subsets: ["latin", "latin-ext"], preload: false })
const oswald = Oswald({ weight: "700", subsets: ["latin", "latin-ext"], preload: false })
const bangers = Bangers({ weight: "400", subsets: ["latin", "latin-ext"], preload: false })
const comic = Comic_Neue({ weight: "700", subsets: ["latin"], preload: false })

export const MEME_FONTS = [
  { id: "Anton", label: "Anton", family: anton.style.fontFamily, weight: 400 },
  { id: "Oswald", label: "Oswald", family: oswald.style.fontFamily, weight: 700 },
  { id: "Bangers", label: "Bangers", family: bangers.style.fontFamily, weight: 400 },
  { id: "Comic Neue", label: "Comic", family: comic.style.fontFamily, weight: 700 },
] as const

export type MemeFontId = (typeof MEME_FONTS)[number]["id"]
