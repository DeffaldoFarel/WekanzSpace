import { keepOpened } from "@/lib/grid"
import { useId, useRef, useState } from "react"
import { CircleCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { initialValues } from "@/lib/automation"
import { today } from "@/lib/calendar"
import { createRow, setCell, updateDatabase } from "@/lib/databases"
import { useOpenRow } from "@/lib/row-panel"
import {
  addOption,
  changeForm,
  LINK_TYPES,
  formColumns,
  hideColumn,
  readAnswers,
  type Answers,
  type Column,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { Cell, inputModes } from "./cells"
import { EmptyHint } from "./empty-hint"
import { LockContext, useTableLock } from "./table-lock"

/** Diketik di kotak isian biasa; bintang dipilih seperti di tabel. */
const isTyped = ({ type, format }: Column) =>
  type === "title" ||
  type === "text" ||
  LINK_TYPES.includes(type) ||
  (type === "number" &&
    format?.style !== "rating" &&
    format?.style !== "slider")

/** Mengisi satu baris baru lewat pertanyaan, satu untuk tiap kolom. */
export function FormView({
  databaseId,
  view,
  columns,
}: {
  databaseId: string
  view: View
  columns: Column[]
}) {
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const openRow = useOpenRow()
  const first = () => initialValues(columns, today())
  const [answers, setAnswers] = useState<Answers>(first)
  /** Kesalahan baru ditunjukkan setelah tombol kirim ditekan. */
  const [checked, setChecked] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<string | null>(null)
  const lock = useTableLock()
  const { description = "", required = [] } = view.form ?? {}
  const questions = formColumns(view, columns)
  const { title, values, errors, wrong } = readAnswers(
    answers,
    questions,
    required
  )

  const submit = async () => {
    if (sending) return
    setChecked(true)
    if (wrong) {
      form.current
        ?.querySelector<HTMLElement>(
          `[data-question="${CSS.escape(wrong)}"] :is(input, textarea, button)`
        )
        ?.focus()
      return
    }
    // Yang sengaja dikosongkan tidak terisi lagi oleh isi awal kolomnya.
    // Yang dari rumus baru dihitung saat barisnya dibuat, jadi tidak terlihat.
    const cleared = questions.filter(
      (c) => c.initial && c.initial.kind !== "formula" && !(c.id in values)
    )
    // Isi sisi balik relasi disimpan di tabel seberang, setelah barisnya ada.
    const reverse = questions.filter((c) => c.relation?.column)
    const own = Object.fromEntries([
      ...cleared.map((c) => [c.id, null]),
      ...Object.entries(values).filter(([key]) =>
        reverse.every((column) => column.id !== key)
      ),
    ])
    setSending(true)
    const page = await createRow(databaseId, own, title)
    setSending(false)
    // Isiannya tetap ada bila gagal, supaya bisa dikirim ulang.
    if (!page) return
    for (const column of reverse) {
      const value = values[column.id]
      if (value) setCell(databaseId, page.id, column, value)
    }
    setAnswers(first())
    setChecked(false)
    setSent(page.id)
  }

  if (sent) {
    return (
      <div
        role="status"
        className="mx-auto flex max-w-xl flex-col items-center gap-3 py-12 text-center text-sm"
      >
        <CircleCheckIcon className="size-6 text-muted-foreground" />
        <p>Your response was added to the table.</p>
        <div className="flex gap-2">
          <Button autoFocus onClick={() => setSent(null)}>
            Submit another
          </Button>
          <Button variant="outline" onClick={() => void openRow(sent)}>
            Open row
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      ref={form}
      noValidate
      aria-label={view.name}
      className="mx-auto flex max-w-xl flex-col gap-5 py-6 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      {description && (
        <p className="whitespace-pre-wrap text-muted-foreground">
          {description}
        </p>
      )}
      {questions.map((column) => {
        const field = `${id}-${column.id}`
        const name = column.name || "Untitled"
        const error = checked ? errors[column.id] : undefined
        const answer = (value: Answers[string]) =>
          setAnswers((current) => ({ ...current, [column.id]: value }))
        const label = (
          <>
            {name}
            {required.includes(column.id) && (
              <span className="text-destructive">
                <span aria-hidden> *</span>
                <span className="sr-only"> (required)</span>
              </span>
            )}
          </>
        )
        const about = column.description && (
          <p
            id={`${field}-about`}
            className="-mt-1 whitespace-pre-wrap text-muted-foreground"
          >
            {column.description}
          </p>
        )
        const typed = {
          id: field,
          value: String(answers[column.id] ?? ""),
          onChange: (
            event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
          ) => answer(event.target.value),
          maxLength: column.type === "title" ? 500 : 5000,
          "aria-required": required.includes(column.id),
          "aria-invalid": error !== undefined,
          "aria-describedby":
            [about && `${field}-about`, error && `${field}-error`]
              .filter(Boolean)
              .join(" ") || undefined,
        }
        return (
          <div
            key={column.id}
            data-question={column.id}
            className="flex flex-col gap-1.5"
          >
            {isTyped(column) ? (
              <>
                <label htmlFor={field} className="font-medium">
                  {label}
                </label>
                {about}
                {column.type === "text" ? (
                  <Textarea {...typed} rows={1} className="min-h-0" />
                ) : (
                  <Input
                    {...typed}
                    inputMode={
                      column.type === "number" &&
                      column.format?.style !== "duration"
                        ? "decimal"
                        : inputModes[column.type]
                    }
                  />
                )}
              </>
            ) : (
              <>
                <span className="font-medium">{label}</span>
                {about}
                <div
                  onClickCapture={keepOpened}
                  className={cn(
                    "group/value relative",
                    column.type !== "checkbox" &&
                      "border border-input focus-within:border-ring dark:bg-input/30",
                    column.type === "checkbox" && "-ml-2",
                    error && "border-destructive"
                  )}
                >
                  {/* Form tetap bisa diisi walau barisnya dikunci. */}
                  <LockContext value={lock.setup ? "setup" : undefined}>
                    <Cell
                      lines={0}
                      column={column}
                      value={answers[column.id] ?? null}
                      rowName="new response"
                      onChange={answer}
                      onCreateOption={(option) =>
                        updateDatabase(databaseId, addOption(column.id, option))
                      }
                    />
                  </LockContext>
                  <EmptyHint column={column} value={answers[column.id] ?? null}>
                    {column.type === "date"
                      ? "Pick a date"
                      : column.type === "file"
                        ? "Add files"
                        : "Select…"}
                  </EmptyHint>
                </div>
              </>
            )}
            {error && (
              <p id={`${field}-error`} className="text-xs text-destructive">
                {error}
              </p>
            )}
          </div>
        )
      })}
      <Button
        type="submit"
        disabled={sending}
        focusableWhenDisabled
        className="w-fit data-disabled:opacity-50"
      >
        Submit
      </Button>
    </form>
  )
}

/** Keterangan formulir, serta pertanyaan mana yang tampil dan wajib diisi. */
export function FormPanel({
  databaseId,
  view,
  columns,
}: {
  databaseId: string
  view: View
  columns: Column[]
}) {
  const { hidden = [], form = {} } = view
  const [draft, setDraft] = useState<string | null>(null)
  const describe = (description: string) =>
    updateDatabase(
      databaseId,
      changeForm(view.id, () => ({ description }))
    )
  return (
    <>
      <Textarea
        aria-label="Form description"
        placeholder="Add a description…"
        maxLength={2000}
        value={draft ?? form.description ?? ""}
        onChange={(event) => {
          setDraft(event.target.value)
          describe(event.target.value)
        }}
        onBlur={() => setDraft(null)}
        className="min-h-14"
      />
      <table className="w-full">
        <thead className="text-muted-foreground">
          <tr>
            <th className="px-1 text-left font-normal">Question</th>
            <th className="w-14 font-normal">Show</th>
            <th className="w-16 font-normal">Required</th>
          </tr>
        </thead>
        <tbody>
          {formColumns({ ...view, hidden: [] }, columns).map((column) => {
            const name = column.name || "Untitled"
            const shown = column.type === "title" || !hidden.includes(column.id)
            return (
              <tr key={column.id} className="h-7 hover:bg-muted">
                <td className="max-w-0 truncate px-1">{name}</td>
                <td>
                  <Checkbox
                    aria-label={`Show ${name}`}
                    className="mx-auto"
                    checked={shown}
                    // Tiap baris harus bisa diberi nama.
                    disabled={column.type === "title"}
                    onCheckedChange={(show) =>
                      updateDatabase(
                        databaseId,
                        hideColumn(view.id, column.id, !show)
                      )
                    }
                  />
                </td>
                <td>
                  <Checkbox
                    aria-label={`Require ${name}`}
                    className="mx-auto"
                    checked={shown && form.required?.includes(column.id)}
                    disabled={!shown}
                    onCheckedChange={(require) =>
                      updateDatabase(
                        databaseId,
                        changeForm(view.id, ({ required = [] }) => ({
                          required: [
                            ...required.filter((r) => r !== column.id),
                            ...(require ? [column.id] : []),
                          ],
                        }))
                      )
                    }
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
  )
}
