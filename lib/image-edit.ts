/**
 * Helpers shared by the watermark tools (remove and add): canvas ↔ PNG, talking to
 * filer-api with a browser fallback, and saving an edit into the original file.
 */
import { API_URL, ApiError, MAX_FILE_SIZE_MB, postForm } from "@/lib/api"
import { getStem } from "@/lib/files"

/** Images the editors accept (ones a browser can draw onto a canvas). */
export const EDIT_INPUTS = ["png", "jpg", "jpeg", "webp", "bmp", "gif"]
/** Bigger images are refused: editing happens on this device. */
export const MAX_PIXELS = 40_000_000
/** Past this the server is probably still waking up (or the job is huge), so the browser takes over. */
export const SERVER_TIMEOUT_MS = 45_000

/** A rectangle of the image, in image pixels. */
export type Rect = { x: number; y: number; w: number; h: number }

export function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

/** Output type follows the input (formats canvas can't write become PNG). */
export function outputOf(ext: string) {
  if (ext === "jpg" || ext === "jpeg") return { mime: "image/jpeg", ext: "jpg" }
  if (ext === "webp") return { mime: "image/webp", ext: "webp" }
  return { mime: "image/png", ext: "png" }
}

export function canvasBlob(c: HTMLCanvasElement, type = "image/png", quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read the image"))), type, quality),
  )
}

export function pngOf(data: ImageData) {
  const c = document.createElement("canvas")
  c.width = data.width
  c.height = data.height
  c.getContext("2d")!.putImageData(data, 0, 0)
  return canvasBlob(c)
}

/**
 * A one-bit mask as a PNG: opaque white = yes, transparent = no.
 * (Canvas PNGs always have an alpha channel and the API reads alpha first,
 * so "no" must be transparent, not just black.)
 */
export function maskPng(mask: Uint8Array, w: number, h: number) {
  const data = new ImageData(w, h)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = data.data[i * 4 + 3] = 255
  }
  return pngOf(data)
}

/** Which pixels differ between two same-sized images (1 = changed). */
export function diffMask(a: ImageData, b: ImageData): Uint8Array {
  const out = new Uint8Array(a.width * a.height)
  const x = a.data
  const y = b.data
  for (let i = 0; i < out.length; i++) {
    const o = i * 4
    out[i] = x[o] !== y[o] || x[o + 1] !== y[o + 1] || x[o + 2] !== y[o + 2] || x[o + 3] !== y[o + 3] ? 1 : 0
  }
  return out
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Posts to filer-api and downloads the job's file. Returns null when the server can't be
 * reached in time (or the upload is over the limit), so the caller can fall back to the
 * browser. Errors the server reports (bad input) are thrown as ApiError.
 */
export async function viaServer(
  path: string,
  body: FormData,
  uploadBytes: number,
): Promise<{ blob: Blob; name: string } | null> {
  if (uploadBytes > MAX_FILE_SIZE_MB * 1024 * 1024) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SERVER_TIMEOUT_MS)
  try {
    const res = await postForm<{ download_url: string; download_name: string }>(
      path,
      body,
      { signal: controller.signal },
      "The server couldn't process this image",
    )
    const dl = await fetch(`${API_URL}${res.download_url}`, { signal: controller.signal })
    if (!dl.ok) return null
    return { blob: await dl.blob(), name: res.download_name }
  } catch (e) {
    if (e instanceof ApiError) throw e
    return null // offline, asleep or timed out
  } finally {
    clearTimeout(timer)
  }
}

/** Decodes an image blob into pixels; null if it isn't the expected size. */
export async function pixelsOf(blob: Blob, w: number, h: number): Promise<ImageData | null> {
  const bitmap = await createImageBitmap(blob)
  if (bitmap.width !== w || bitmap.height !== h) return null
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const ctx = c.getContext("2d")!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, w, h)
}

/**
 * Downloads the edited image. Goes through filer-api's /image/apply-patch, which pastes only
 * the `changed` pixels of `area` into the original file and keeps its compression, color
 * profile and camera info. If the server can't be reached, the whole canvas is saved instead.
 */
export async function saveEdit({
  file,
  canvas,
  area,
  changed,
  suffix,
}: {
  file: File
  /** The full edited image. */
  canvas: HTMLCanvasElement
  area: Rect
  /** One byte per pixel of `area`; 1 = changed. */
  changed: Uint8Array
  /** Added to the file name, e.g. "clean" → photo_clean.jpg */
  suffix: string
}) {
  const stem = getStem(file.name)
  const patch = await pngOf(canvas.getContext("2d")!.getImageData(area.x, area.y, area.w, area.h))
  const body = new FormData()
  body.append("file", file)
  body.append("patch", patch, "patch.png")
  body.append("mask", await maskPng(changed, area.w, area.h), "mask.png")
  body.append("x", String(area.x))
  body.append("y", String(area.y))
  const res = await viaServer("/image/apply-patch", body, file.size + patch.size)
  if (res) {
    const ext = res.name.slice(res.name.lastIndexOf(".") + 1)
    return saveBlob(res.blob, `${stem}_${suffix}.${ext}`)
  }
  const out = outputOf(file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase())
  saveBlob(await canvasBlob(canvas, out.mime, 0.95), `${stem}_${suffix}.${out.ext}`)
}
