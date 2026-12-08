import type { Metadata } from "next"
import Workspace from "@/components/workspace"
import { isToolId } from "@/lib/tools"

export const metadata: Metadata = {
  title: "Get started — Filer",
  description: "Convert, optimize, resize, zip and unzip files, remove backgrounds, make favicons and QR codes.",
}

export default async function GetStartedPage({ searchParams }: { searchParams: Promise<{ tool?: string | string[] }> }) {
  const { tool } = await searchParams
  return <Workspace initialTool={isToolId(tool) ? tool : "convert"} />
}
