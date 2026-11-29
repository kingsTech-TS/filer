"use client"

import { useEffect, useState } from "react"

/**
 * A temporary URL for showing a File/Blob in an <img>, revoked when no longer needed.
 *
 * The URL is created inside the effect (not useMemo): React runs effects twice in
 * development, and a URL made in useMemo would be revoked by the first cleanup and
 * then reused, which shows up as a broken image.
 */
export function useObjectUrl(blob: Blob | null | undefined) {
  const [state, setState] = useState<{ blob: Blob; url: string } | null>(null)

  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setState({ blob, url }) // eslint-disable-line react-hooks/set-state-in-effect -- object URLs are an external resource
    return () => URL.revokeObjectURL(url)
  }, [blob])

  // Never hand back a URL that belongs to a previous blob
  return blob && state?.blob === blob ? state.url : null
}
