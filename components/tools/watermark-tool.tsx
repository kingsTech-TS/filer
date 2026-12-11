"use client"

import { useState } from "react"
import { Eraser, Stamp } from "lucide-react"
import { Segmented } from "@/components/controls"
import RemoveWatermark from "@/components/tools/remove-watermark"
import AddWatermark from "@/components/tools/add-watermark"

type Mode = "remove" | "add"

/** Watermark tool: erase one (paint over it) or add one (text or a logo). */
export default function WatermarkTool() {
  const [mode, setMode] = useState<Mode>("remove")
  return (
    <div className="space-y-5">
      <Segmented
        options={[
          { value: "remove", label: "Remove watermark", icon: Eraser },
          { value: "add", label: "Add watermark", icon: Stamp },
        ]}
        value={mode}
        onChange={setMode}
      />
      <div key={mode} className="animate-fade-up">
        {mode === "remove" ? <RemoveWatermark /> : <AddWatermark />}
      </div>
    </div>
  )
}
