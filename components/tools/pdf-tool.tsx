"use client"

import type React from "react"
import { useState } from "react"
import { ArrowLeft, FileText } from "lucide-react"
import { PDF_GROUPS, PDF_TOOL_BY_ID, type PdfToolId } from "@/lib/pdf"
import { usePdfDoc, type PdfHandle } from "@/components/pdf/shared"
import { DeletePages, ExtractPages, MergePdf, OddEvenPages, ReorderPages, SplitPdf } from "@/components/pdf/organize"
import { CompressPdf, ResizePdf } from "@/components/pdf/optimize"
import { AnnotatePdf } from "@/components/pdf/annotate"
import { SignPdf } from "@/components/pdf/sign"
import { ChangePasswordPdf, MetadataPdf, ProtectPdf, StripMetadataPdf, UnlockPdf } from "@/components/pdf/document"
import { AttachmentsPdf, ColorSpacesPdf, FontsPdf, WordCountPdf } from "@/components/pdf/inspect"

const VIEWS: Record<PdfToolId, (props: { pdf: PdfHandle }) => React.ReactNode> = {
  merge: MergePdf,
  split: SplitPdf,
  extract: ExtractPages,
  reorder: ReorderPages,
  delete: DeletePages,
  "odd-even": OddEvenPages,
  compress: CompressPdf,
  resize: ResizePdf,
  annotate: AnnotatePdf,
  sign: SignPdf,
  metadata: MetadataPdf,
  "strip-metadata": StripMetadataPdf,
  protect: ProtectPdf,
  unlock: UnlockPdf,
  "change-password": ChangePasswordPdf,
  "word-count": WordCountPdf,
  fonts: FontsPdf,
  attachments: AttachmentsPdf,
  "color-spaces": ColorSpacesPdf,
}

/** Every PDF tool. The open PDF is kept while switching between them, so they can be chained. */
export default function PdfTool({ initial }: { initial?: PdfToolId | null }) {
  const [active, setActive] = useState<PdfToolId | null>(initial ?? null)
  const pdf = usePdfDoc()

  const open = (id: PdfToolId | null) => {
    setActive(id)
    window.history.replaceState(null, "", id ? `/get-started?tool=pdf&pdf=${id}` : "/get-started?tool=pdf")
  }

  if (!active) {
    return (
      <div className="space-y-6">
        {pdf.file && pdf.state !== "empty" && (
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Working on <span className="font-medium text-fg-2">{pdf.file.name}</span>. Pick what to do next.
            </span>
          </p>
        )}
        {PDF_GROUPS.map((group) => (
          <section key={group.name}>
            <h2 className="mb-2.5 text-xs font-medium uppercase tracking-wider text-fg-subtle">{group.name}</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {group.tools.map(({ id, label, description, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => open(id)}
                  className="group flex items-start gap-3 rounded-xl p-3 text-left ring-1 ring-inset ring-tint/10 hover:ring-brand hover:bg-brand/[0.04] transition-all"
                >
                  <span className="grid place-items-center w-9 h-9 shrink-0 rounded-lg bg-navy text-brand dark:bg-brand/15">
                    <Icon className="w-[18px] h-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="mt-0.5 block text-xs text-fg-subtle">{description}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    )
  }

  const info = PDF_TOOL_BY_ID[active]
  const View = VIEWS[active]
  const Icon = info.icon
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => open(null)}
          className="inline-flex items-center gap-1.5 h-9 pl-2 pr-3 rounded-lg text-sm font-medium text-fg-3 bg-tint/[0.05] ring-1 ring-inset ring-tint/10 hover:bg-tint/10 hover:text-fg transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> All PDF tools
        </button>
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="w-4 h-4 shrink-0 text-violet-600 dark:text-brand" />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{info.label}</h2>
            <p className="hidden sm:block truncate text-xs text-fg-subtle">{info.description}</p>
          </div>
        </div>
      </div>
      <div key={`${active}:${pdf.fileId}`} className="animate-fade-up">
        <View pdf={pdf} />
      </div>
    </div>
  )
}
