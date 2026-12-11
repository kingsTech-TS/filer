"use client"

import { useEffect, useState } from "react"
import { Minimize2, Scaling } from "lucide-react"
import { Field, Segmented } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { pageSize, type PdfJob } from "@/lib/pdf"
import { JobResult, Note, PdfPicker, PdfTaskView, RunButton, SizeChange, sendPdf, type PdfHandle } from "@/components/pdf/shared"

// ---------------- compress ----------------

type Level = "low" | "medium" | "high"

const LEVELS: Record<Level, { label: string; detail: string }> = {
  low: { label: "Light", detail: "Images up to 2400 px at high quality. Best for printing." },
  medium: { label: "Balanced", detail: "Images up to 1600 px. Looks the same on screen, much smaller." },
  high: { label: "Strong", detail: "Images up to 1100 px at lower quality. Smallest file, for email and the web." },
}

interface CompressJob extends PdfJob {
  saved_bytes: number
  saved_percent: number
  images_recompressed: number
}

export function CompressPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<CompressJob>()
  const [level, setLevel] = useState<Level>("medium")

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ processing: "Compressing", finished: "PDF compressed" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <SizeChange before={job.original_size} after={job.size} />
            {job.saved_bytes <= 0 ? (
              <Note>
                This PDF is already compact, so there was nothing to gain: you get the original back.
                {level !== "high" && " Try Strong to shrink its images further."}
              </Note>
            ) : (
              job.images_recompressed === 0 && (
                <Note>No images needed shrinking; the rest of the file was packed tighter.</Note>
              )
            )}
          </JobResult>
        )}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && (
        <>
          <Field label="Compression">
            <Segmented
              options={(Object.keys(LEVELS) as Level[]).map((value) => ({ value, label: LEVELS[value].label }))}
              value={level}
              onChange={setLevel}
            />
          </Field>
          <p className="text-sm text-fg-muted">{LEVELS[level].detail} Text and vector graphics stay sharp.</p>
          <RunButton
            pdf={pdf}
            icon={Minimize2}
            onClick={() => task.run((ctx) => sendPdf<CompressJob>("/pdf/compress", pdf, { level }, ctx, "Couldn't compress that PDF"))}
          >
            Compress PDF
          </RunButton>
        </>
      )}
    </div>
  )
}

// ---------------- resize ----------------

type Paper = "a4" | "letter" | "a3" | "a5" | "legal"

// Points (1/72 in); must match PAPER_SIZES in filer-api
const PAPERS: Record<Paper, { label: string; w: number; h: number; size: string }> = {
  a4: { label: "A4", w: 595.28, h: 841.89, size: "210 × 297 mm" },
  letter: { label: "Letter", w: 612, h: 792, size: "8.5 × 11 in" },
  a3: { label: "A3", w: 841.89, h: 1190.55, size: "297 × 420 mm" },
  a5: { label: "A5", w: 419.53, h: 595.28, size: "148 × 210 mm" },
  legal: { label: "Legal", w: 612, h: 1008, size: "8.5 × 14 in" },
}

type Orientation = "auto" | "portrait" | "landscape"

function describe(w: number, h: number) {
  const short = Math.min(w, h)
  const long = Math.max(w, h)
  const known = (Object.keys(PAPERS) as Paper[]).find((k) => Math.abs(PAPERS[k].w - short) < 3 && Math.abs(PAPERS[k].h - long) < 3)
  const mm = (pt: number) => Math.round((pt / 72) * 25.4)
  const name = known ? `${PAPERS[known].label}, ` : ""
  return `${name}${mm(w)} × ${mm(h)} mm${w > h ? " (landscape)" : ""}`
}

export function ResizePdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const [paper, setPaper] = useState<Paper>("a4")
  const [orientation, setOrientation] = useState<Orientation>("auto")
  const [current, setCurrent] = useState<{ doc: unknown; text: string } | null>(null)

  useEffect(() => {
    const doc = pdf.doc
    if (!doc) return
    let alive = true
    pageSize(doc, 0).then(
      ({ width, height }) => alive && setCurrent({ doc, text: describe(width, height) }),
      () => {},
    )
    return () => {
      alive = false
    }
  }, [pdf.doc])

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ processing: "Resizing pages", finished: `Pages resized to ${PAPERS[paper].label}` }}>
        {(job) => <JobResult job={job} pdf={pdf} onBack={task.reset} />}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {pdf.state === "ready" && (
        <>
          {current?.doc === pdf.doc && (
            <p className="text-sm text-fg-muted">
              First page now: <span className="text-fg-2">{current.text}</span>
            </p>
          )}
          <Field label="Paper size" hint={PAPERS[paper].size}>
            <Segmented
              options={(Object.keys(PAPERS) as Paper[]).map((value) => ({ value, label: PAPERS[value].label }))}
              value={paper}
              onChange={setPaper}
            />
          </Field>
          <Field label="Orientation">
            <Segmented
              options={[
                { value: "auto", label: "Match each page" },
                { value: "portrait", label: "Portrait" },
                { value: "landscape", label: "Landscape" },
              ]}
              value={orientation}
              onChange={setOrientation}
            />
          </Field>
          <p className="text-sm text-fg-muted">
            Each page is scaled to fit and centered, keeping its shape. Links and annotations move with it.
          </p>
          <RunButton
            pdf={pdf}
            icon={Scaling}
            onClick={() => task.run((ctx) => sendPdf<PdfJob>("/pdf/resize", pdf, { size: paper, orientation }, ctx, "Couldn't resize that PDF"))}
          >
            Resize to {PAPERS[paper].label}
          </RunButton>
        </>
      )}
    </div>
  )
}
