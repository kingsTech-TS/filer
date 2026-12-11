"use client"

import { useEffect, useState } from "react"
import { API_URL } from "@/lib/api"

/** Shows a finished image job's result, sized to its own shape. */
export default function JobImage({ jobId, alt, width, height }: { jobId: string; alt: string; width: number; height: number }) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    fetch(`${API_URL}/download/${jobId}`)
      .then((res) => (res.ok ? res.blob() : Promise.reject()))
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [jobId])

  if (failed) return null
  const ratio = width / height

  return (
    <div
      className="animate-fade-up relative mx-auto w-full overflow-hidden rounded-2xl bg-checker ring-1 ring-tint/10"
      style={{ aspectRatio: ratio, maxWidth: `min(100%, ${Math.round(420 * ratio)}px)` }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="absolute inset-0 w-full h-full object-contain" />
      ) : (
        <div className="absolute inset-0 bg-tint/5 animate-pulse" />
      )}
    </div>
  )
}
