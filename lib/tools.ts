import { AppWindow, Eraser, FileText, ImageDown, ImageUpscale, Package, PackageOpen, QrCode, Repeat, WandSparkles, type LucideIcon } from "lucide-react"

export type ToolId = "convert" | "pdf" | "remove-bg" | "watermark" | "optimize" | "resize" | "zip" | "unzip" | "favicon" | "qr"

export interface Tool {
  id: ToolId
  label: string
  icon: LucideIcon
  /** Middle step in the Upload → X → Download tracker. */
  step: string
  description: string
}

export const TOOLS: Tool[] = [
  {
    id: "convert",
    label: "Convert",
    icon: Repeat,
    step: "Convert",
    description: "Docs, slides, sheets, images, audio & video",
  },
  {
    id: "pdf",
    label: "PDF Tools",
    icon: FileText,
    step: "Edit",
    description: "Merge, split, compress, sign, annotate, protect and inspect PDFs",
  },
  {
    id: "remove-bg",
    label: "Remove BG",
    icon: WandSparkles,
    step: "Remove BG",
    description: "Cut out the subject into a transparent PNG",
  },
  {
    id: "watermark",
    label: "Watermark",
    icon: Eraser,
    step: "Edit",
    description: "Add text or a logo to a photo, or paint over a mark to erase it",
  },
  {
    id: "optimize",
    label: "Optimize",
    icon: ImageDown,
    step: "Optimize",
    description: "Shrink image files without visible quality loss",
  },
  {
    id: "resize",
    label: "Resize",
    icon: ImageUpscale,
    step: "Resize",
    description: "Resize or upscale images and keep them sharp",
  },
  {
    id: "zip",
    label: "Zip",
    icon: Package,
    step: "Compress",
    description: "Bundle up to 50 files into one archive",
  },
  {
    id: "unzip",
    label: "Unzip",
    icon: PackageOpen,
    step: "Extract",
    description: "Open a .zip or .rar and grab the files inside",
  },
  {
    id: "favicon",
    label: "Favicon",
    icon: AppWindow,
    step: "Generate",
    description: "Icons for every device from text, emoji or an image",
  },
  {
    id: "qr",
    label: "QR Code",
    icon: QrCode,
    step: "Generate",
    description: "Turn any link into a QR code, and shorten it too",
  },
]

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t])) as Record<ToolId, Tool>

export const isToolId = (v: unknown): v is ToolId => typeof v === "string" && v in TOOL_BY_ID

/** Tools suggested next to each tool on the Get Started page. */
export const RELATED_TOOLS: Record<ToolId, [ToolId, ToolId]> = {
  convert: ["pdf", "optimize"],
  pdf: ["convert", "zip"],
  "remove-bg": ["resize", "favicon"],
  watermark: ["remove-bg", "optimize"],
  optimize: ["resize", "convert"],
  resize: ["optimize", "watermark"],
  zip: ["unzip", "optimize"],
  unzip: ["zip", "convert"],
  favicon: ["remove-bg", "qr"],
  qr: ["favicon", "convert"],
}
