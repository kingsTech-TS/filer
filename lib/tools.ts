import {
  AppWindow,
  Blend,
  Droplets,
  Eraser,
  FileCode,
  FileText,
  ImageDown,
  ImageUpscale,
  Laugh,
  Package,
  PackageOpen,
  Pipette,
  QrCode,
  Repeat,
  WandSparkles,
  type LucideIcon,
} from "lucide-react"

export type ToolId =
  | "convert"
  | "pdf"
  | "remove-bg"
  | "watermark"
  | "optimize"
  | "resize"
  | "blur"
  | "meme"
  | "color"
  | "gradient"
  | "svg"
  | "zip"
  | "unzip"
  | "favicon"
  | "qr"

export interface Tool {
  id: ToolId
  label: string
  icon: LucideIcon
  /** Middle step in the Upload → X → Download tracker. */
  step: string
  description: string
  /** Marked "Featured" on the home page. */
  featured?: boolean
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
    id: "blur",
    label: "Blur Image",
    icon: Droplets,
    step: "Blur",
    description: "Blur a whole image for backgrounds and wallpapers",
  },
  {
    id: "meme",
    label: "Meme Maker",
    icon: Laugh,
    step: "Make",
    description: "Add top and bottom text or caption bars to any picture",
  },
  {
    id: "color",
    label: "Color Picker",
    icon: Pipette,
    step: "Pick",
    description: "Pick and convert HEX, RGB, HSL and HSV, and pull colors from photos",
  },
  {
    id: "gradient",
    label: "Gradients",
    icon: Blend,
    step: "Render",
    description: "Linear, radial and conic CSS gradients, as code or a wallpaper",
    featured: true,
  },
  {
    id: "svg",
    label: "SVG Viewer",
    icon: FileCode,
    step: "Check",
    description: "Preview and inspect SVG files safely",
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

/** Sections of the workspace sidebar. */
export const TOOL_GROUPS: { name: string; tools: ToolId[] }[] = [
  { name: "Files & PDFs", tools: ["convert", "pdf", "zip", "unzip"] },
  { name: "Images", tools: ["remove-bg", "watermark", "optimize", "resize", "blur", "meme"] },
  { name: "Design & Web", tools: ["color", "gradient", "svg", "favicon", "qr"] },
]

export const groupOf = (id: ToolId) => TOOL_GROUPS.find((g) => g.tools.includes(id))!.name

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
  blur: ["meme", "resize"],
  meme: ["blur", "watermark"],
  color: ["gradient", "svg"],
  gradient: ["color", "favicon"],
  svg: ["color", "convert"],
  zip: ["unzip", "optimize"],
  unzip: ["zip", "convert"],
  favicon: ["remove-bg", "qr"],
  qr: ["favicon", "convert"],
}
