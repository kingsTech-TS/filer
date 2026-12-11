"use client"

import type React from "react"
import { useState } from "react"
import { FileCog, FileX2, KeyRound, Loader2, Lock, LockOpen, ShieldCheck } from "lucide-react"
import { Field, InlineError, Switch, inputClass } from "@/components/controls"
import { useTask } from "@/hooks/use-task"
import { plural, type PdfJob } from "@/lib/pdf"
import {
  JobResult,
  Note,
  PasswordField,
  PdfPicker,
  PdfTaskView,
  RunButton,
  sendPdf,
  usePdfInfo,
  type PdfHandle,
} from "@/components/pdf/shared"

type MetaField = "title" | "author" | "subject" | "keywords" | "creator" | "producer"

interface PdfMeta {
  fields: Record<MetaField, string>
  created: string | null
  modified: string | null
  info: Record<string, string>
  xmp: Record<string, string>
  pages: number
  pdf_version: string
  first_page_size: { width: number; height: number }
  encrypted: boolean
  encryption: { method: string | null; can_print: boolean; can_copy: boolean; can_modify: boolean; can_annotate: boolean } | null
  has_xmp: boolean
}

const FIELDS: { id: MetaField; label: string; placeholder: string }[] = [
  { id: "title", label: "Title", placeholder: "Shown in the reader's title bar" },
  { id: "author", label: "Author", placeholder: "Who wrote it" },
  { id: "subject", label: "Subject", placeholder: "What it's about" },
  { id: "keywords", label: "Keywords", placeholder: "Comma, separated, words" },
  { id: "creator", label: "Created with", placeholder: "The app it was made in" },
  { id: "producer", label: "PDF producer", placeholder: "The software that wrote the PDF" },
]

function formatDate(iso: string | null) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function Loading({ text = "Reading the PDF…" }: { text?: string }) {
  return (
    <p className="flex items-center justify-center gap-2 py-6 text-sm text-fg-subtle">
      <Loader2 className="w-4 h-4 animate-spin" /> {text}
    </p>
  )
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-xl p-3 text-sm bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-fg-subtle">{k}</dt>
          <dd className="truncate text-fg-2">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function XmpList({ xmp }: { xmp: Record<string, string> }) {
  const entries = Object.entries(xmp).filter(([k]) => k !== "error")
  if (!entries.length) return null
  return (
    <details className="group rounded-xl text-sm bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
      <summary className="cursor-pointer select-none px-3 py-2.5 text-fg-3 hover:text-fg">XMP metadata ({entries.length})</summary>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-3 pb-3">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-xs text-fg-subtle pt-0.5">{k}</dt>
            <dd className="break-words text-fg-2">{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

// ---------------- view and edit ----------------

export function MetadataPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const info = usePdfInfo<PdfMeta>("/pdf/metadata", pdf)
  const [edits, setEdits] = useState<{ base: PdfMeta; values: Partial<Record<MetaField, string>> } | null>(null)

  const data = info.data
  const values = edits && edits.base === data ? edits.values : {}
  const valueOf = (f: MetaField) => values[f] ?? data?.fields[f] ?? ""
  const changed = data ? FIELDS.filter(({ id }) => valueOf(id).trim() !== data.fields[id].trim()).map((f) => f.id) : []

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "Document info saved" }}>
        {(job) => <JobResult job={job} pdf={pdf} onBack={task.reset} />}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {info.loading && <Loading />}
      {info.error && <InlineError>{info.error}</InlineError>}
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map(({ id, label, placeholder }) => (
              <Field key={id} label={label} htmlFor={`meta-${id}`} hint={changed.includes(id) ? "Changed" : undefined}>
                <input
                  id={`meta-${id}`}
                  value={valueOf(id)}
                  onChange={(e) => setEdits({ base: data, values: { ...values, [id]: e.target.value } })}
                  placeholder={placeholder}
                  maxLength={1000}
                  className={inputClass}
                />
              </Field>
            ))}
          </div>
          <Facts
            rows={[
              ["Created", formatDate(data.created) ?? "—"],
              ["Modified", formatDate(data.modified) ?? "—"],
              ["Pages", data.pages.toLocaleString()],
              ["Page size", `${Math.round((data.first_page_size.width / 72) * 25.4)} × ${Math.round((data.first_page_size.height / 72) * 25.4)} mm`],
              ["PDF version", data.pdf_version],
              ["Protected", data.encrypted ? "Yes" : "No"],
            ]}
          />
          <XmpList xmp={data.xmp} />
          <RunButton
            pdf={pdf}
            icon={FileCog}
            disabled={!changed.length}
            onClick={() =>
              task.run((ctx) => {
                const fields: Record<string, string> = {}
                const clear: string[] = []
                for (const id of changed) {
                  const v = valueOf(id).trim()
                  if (v) fields[id] = v
                  else clear.push(id)
                }
                if (clear.length) fields.clear = clear.join(",")
                return sendPdf<PdfJob>("/pdf/metadata/edit", pdf, fields, ctx, "Couldn't save the document info")
              })
            }
          >
            {changed.length ? `Save ${plural(changed.length, "change")}` : "Edit a field to save"}
          </RunButton>
        </>
      )}
    </div>
  )
}

// ---------------- remove ----------------

export function StripMetadataPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob & { removed_entries: number }>()
  const info = usePdfInfo<PdfMeta>("/pdf/metadata", pdf)
  const data = info.data

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "Metadata removed" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <Note>
              {job.removed_entries
                ? `${plural(job.removed_entries, "entry", "entries")} removed. The pages themselves are unchanged.`
                : "There was no metadata to remove. The pages themselves are unchanged."}
            </Note>
          </JobResult>
        )}
      </PdfTaskView>
    )
  }

  const found: [string, string][] = data
    ? [
        ...FIELDS.filter(({ id }) => data.fields[id]).map(({ id, label }) => [label, data.fields[id]] as [string, string]),
        ...(data.created ? [["Created", formatDate(data.created)!] as [string, string]] : []),
        ...(data.modified ? [["Modified", formatDate(data.modified)!] as [string, string]] : []),
        ...Object.entries(data.info)
          .filter(([k]) => !["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate"].includes(k))
          .map(([k, v]) => [k, v] as [string, string]),
      ]
    : []
  const xmpCount = data ? Object.keys(data.xmp).filter((k) => k !== "error").length : 0

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} />
      {info.loading && <Loading />}
      {info.error && <InlineError>{info.error}</InlineError>}
      {data && (
        <>
          {found.length || data.has_xmp ? (
            <>
              <p className="text-sm text-fg-muted">This PDF says this about itself and where it came from:</p>
              {found.length > 0 && <Facts rows={found} />}
              {data.has_xmp && <XmpList xmp={data.xmp} />}
              {data.has_xmp && !xmpCount && <Note>It also has an XMP metadata block.</Note>}
            </>
          ) : (
            <Note>No document info or XMP metadata found. Any private app data hidden in the file will still be removed.</Note>
          )}
          <p className="text-sm text-fg-muted">
            Removes the author, the software it was made with, dates, XMP metadata and private app data. The pages stay exactly as they are.
          </p>
          <RunButton
            pdf={pdf}
            icon={FileX2}
            onClick={() => task.run((ctx) => sendPdf<PdfJob & { removed_entries: number }>("/pdf/metadata/remove", pdf, {}, ctx))}
          >
            Remove metadata
          </RunButton>
        </>
      )}
    </div>
  )
}

// ---------------- security ----------------

interface Perms {
  print: boolean
  copy: boolean
  annotate: boolean
  modify: boolean
}

const DEFAULT_PERMS: Perms = { print: true, copy: true, annotate: true, modify: false }

function permFields(p: Perms) {
  return {
    allow_print: String(p.print),
    allow_copy: String(p.copy),
    allow_annotate: String(p.annotate),
    allow_modify: String(p.modify),
  }
}

function Permissions({ value, onChange }: { value: Perms; onChange: (p: Perms) => void }) {
  return (
    <Field label="Allow people to">
      <div className="grid gap-3 sm:grid-cols-2 rounded-xl p-3 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
        <Switch checked={value.print} onChange={(print) => onChange({ ...value, print })} label="Print it" />
        <Switch checked={value.copy} onChange={(copy) => onChange({ ...value, copy })} label="Copy text and images" />
        <Switch checked={value.annotate} onChange={(annotate) => onChange({ ...value, annotate })} label="Comment and fill in forms" />
        <Switch checked={value.modify} onChange={(modify) => onChange({ ...value, modify })} label="Edit the pages" />
      </div>
    </Field>
  )
}

function NewPassword({
  value,
  confirm,
  onChange,
  onConfirm,
  optional,
}: {
  value: string
  confirm: string
  onChange: (v: string) => void
  onConfirm: (v: string) => void
  optional?: boolean
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={optional ? "New password (optional)" : "Password"} htmlFor="new-pw">
        <PasswordField id="new-pw" value={value} onChange={onChange} placeholder="Needed to open the PDF" autoComplete="new-password" />
      </Field>
      <Field label="Repeat it" htmlFor="new-pw2">
        <PasswordField id="new-pw2" value={confirm} onChange={onConfirm} placeholder="Type it again" autoComplete="new-password" />
      </Field>
    </div>
  )
}

function OwnerPassword({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(Boolean(value))
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-violet-600 dark:text-brand hover:underline">
        Set a separate owner password…
      </button>
    )
  }
  return (
    <Field label="Owner password (optional)" hint="Lifts the restrictions" htmlFor="owner-pw">
      <PasswordField id="owner-pw" value={value} onChange={onChange} placeholder="Leave empty to lock them for good" autoComplete="new-password" />
    </Field>
  )
}

function passwordError(pw: string, confirm: string, required: boolean) {
  if (required && !pw) return "Enter a password"
  if (pw && confirm && pw !== confirm) return "The passwords don't match"
  return null
}

export function ProtectPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const info = usePdfInfo<PdfMeta>("/pdf/metadata", pdf)
  const [pw, setPw] = useState("")
  const [confirm, setConfirm] = useState("")
  const [owner, setOwner] = useState("")
  const [perms, setPerms] = useState(DEFAULT_PERMS)
  const error = passwordError(pw, confirm, false)
  const ready = pw && pw === confirm

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ processing: "Encrypting", finished: "PDF protected" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <Note tone="warn">
              Encrypted with AES-256. Keep the password somewhere safe: without it, nobody (including us) can open the file.
            </Note>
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
          {info.data?.encrypted && <Note tone="warn">This PDF is already protected. The new password and permissions replace the old ones.</Note>}
          <NewPassword value={pw} confirm={confirm} onChange={setPw} onConfirm={setConfirm} />
          {error && <InlineError>{error}</InlineError>}
          <Permissions value={perms} onChange={setPerms} />
          <OwnerPassword value={owner} onChange={setOwner} />
          <RunButton
            pdf={pdf}
            icon={Lock}
            disabled={!ready}
            onClick={() =>
              task.run((ctx) =>
                sendPdf<PdfJob>(
                  "/pdf/protect",
                  pdf,
                  { user_password: pw, ...(owner ? { owner_password: owner } : {}), ...permFields(perms) },
                  ctx,
                  "Couldn't protect that PDF",
                ),
              )
            }
          >
            Protect PDF
          </RunButton>
        </>
      )}
    </div>
  )
}

function ProtectionSummary({ meta, password }: { meta: PdfMeta; password: string }) {
  const e = meta.encryption
  const blocked = e
    ? [!e.can_print && "printing", !e.can_copy && "copying", !e.can_modify && "editing", !e.can_annotate && "commenting"].filter(Boolean)
    : []
  return (
    <div className="flex items-start gap-3 rounded-xl p-3 bg-tint/[0.03] ring-1 ring-inset ring-tint/[0.08]">
      <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0 text-emerald-500" />
      <div className="text-sm text-fg-2 space-y-0.5">
        <p>{password ? "Needs a password to open." : "Opens without a password."}</p>
        <p className="text-fg-muted">{blocked.length ? `Blocks ${blocked.join(", ")}.` : "Allows printing, copying and editing."}</p>
      </div>
    </div>
  )
}

export function UnlockPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const info = usePdfInfo<PdfMeta>("/pdf/metadata", pdf)
  const data = info.data

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ finished: "PDF unlocked" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <Note>The password and all printing, copying and editing restrictions are gone.</Note>
          </JobResult>
        )}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} title="Click or drag a protected PDF here" />
      {info.loading && <Loading />}
      {info.error && <InlineError>{info.error}</InlineError>}
      {data && !data.encrypted && <Note>This PDF isn&apos;t protected, so there&apos;s nothing to unlock.</Note>}
      {data?.encrypted && (
        <>
          <ProtectionSummary meta={data} password={pdf.password} />
          <RunButton pdf={pdf} icon={LockOpen} onClick={() => task.run((ctx) => sendPdf<PdfJob>("/pdf/unlock", pdf, {}, ctx))}>
            Remove protection
          </RunButton>
        </>
      )}
    </div>
  )
}

export function ChangePasswordPdf({ pdf }: { pdf: PdfHandle }) {
  const task = useTask<PdfJob>()
  const info = usePdfInfo<PdfMeta>("/pdf/metadata", pdf)
  const [pw, setPw] = useState("")
  const [confirm, setConfirm] = useState("")
  const [owner, setOwner] = useState("")
  const [perms, setPerms] = useState<{ base: PdfMeta; value: Perms } | null>(null)
  const data = info.data

  const e = data?.encryption
  const current: Perms = perms && perms.base === data
    ? perms.value
    : e
      ? { print: e.can_print, copy: e.can_copy, annotate: e.can_annotate, modify: e.can_modify }
      : DEFAULT_PERMS
  const error = passwordError(pw, confirm, false)
  const ready = pw === confirm

  if (task.status !== "idle") {
    return (
      <PdfTaskView task={task} pdf={pdf} title={{ processing: "Encrypting", finished: "Password changed" }}>
        {(job) => (
          <JobResult job={job} pdf={pdf} onBack={task.reset}>
            <Note tone="warn">{pw ? "The new password opens it now; the old one no longer works." : "It now opens without a password, with your restrictions still in place."}</Note>
          </JobResult>
        )}
      </PdfTaskView>
    )
  }

  return (
    <div className="space-y-5">
      <PdfPicker pdf={pdf} title="Click or drag a protected PDF here" />
      {info.loading && <Loading />}
      {info.error && <InlineError>{info.error}</InlineError>}
      {data && !data.encrypted && <Note>This PDF isn&apos;t protected yet. Use Protect PDF to add a password.</Note>}
      {data?.encrypted && (
        <>
          <ProtectionSummary meta={data} password={pdf.password} />
          <NewPassword value={pw} confirm={confirm} onChange={setPw} onConfirm={setConfirm} optional />
          {!pw && <p className="text-xs text-fg-subtle">Leave it empty and anyone can open the PDF, with the permissions below still applied.</p>}
          {error && <InlineError>{error}</InlineError>}
          <Permissions value={current} onChange={(value) => data && setPerms({ base: data, value })} />
          <OwnerPassword value={owner} onChange={setOwner} />
          <RunButton
            pdf={pdf}
            icon={KeyRound}
            disabled={!ready}
            onClick={() =>
              task.run((ctx) =>
                sendPdf<PdfJob>(
                  "/pdf/change-password",
                  pdf,
                  { new_user_password: pw, ...(owner ? { new_owner_password: owner } : {}), ...permFields(current) },
                  ctx,
                  "Couldn't change the password",
                ),
              )
            }
          >
            Save new password
          </RunButton>
        </>
      )}
    </div>
  )
}
