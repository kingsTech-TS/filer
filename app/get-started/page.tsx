import type { Metadata } from "next"
import Workspace from "@/components/workspace"
import { isToolId } from "@/lib/tools"
import { isPdfToolId } from "@/lib/pdf"

export const metadata: Metadata = {
  title: "Get started — Filer",
  description: "Convert files, edit and secure PDFs, optimize and resize images, remove backgrounds, zip and unzip, make favicons and QR codes.",
}

export default async function GetStartedPage({ searchParams }: { searchParams: Promise<{ tool?: string | string[]; pdf?: string | string[] }> }) {
  const { tool, pdf } = await searchParams
  return <Workspace initialTool={isToolId(tool) ? tool : "convert"} initialPdfTool={isPdfToolId(pdf) ? pdf : null} />
}
