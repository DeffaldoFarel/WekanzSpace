import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { useDatabases, useTables } from "@/lib/databases"
import { FUNCTIONS, columnReference } from "@/lib/formula"
import type { Column } from "@/lib/table"
import type { FormulaDraft } from "./use-formula-draft"

/** Kotak rumus beserta kolom dan fungsi yang bisa disisipkan. */
export function FormulaEditor({
  draft: { labels, text, setText },
  columns,
  databaseId,
  self,
  error,
  status,
  onSubmit,
}: {
  draft: FormulaDraft
  /** Yang bisa disebut tanpa nama tabel. */
  columns: Column[]
  /** Tabel tempat rumusnya berada, bila ia sebuah kolom. */
  databaseId?: string
  /** Kolom rumus itu sendiri, yang tidak bisa membaca dirinya. */
  self?: string
  error?: string
  /** Jenis dan contoh hasilnya. */
  status?: string
  onSubmit: () => void
}) {
  const configs = useDatabases().data
  const tables = useTables()
  const input = useRef<HTMLTextAreaElement>(null)
  const [other, setOther] = useState("")

  /** Sisipkan di kursor; kursor berhenti `back` huruf sebelum akhirnya. */
  const insert = (part: string, back = 0) => {
    const element = input.current!
    const { selectionStart: start, selectionEnd: end } = element
    setText(text.slice(0, start) + part + text.slice(end))
    requestAnimationFrame(() => {
      const cursor = start + part.length - back
      element.focus()
      element.setSelectionRange(cursor, cursor)
    })
  }

  const chips = (list: Column[], prefix = "") =>
    list
      .filter((c) => c.type !== "button" && prefix + c.id !== self)
      .map((c) => {
        const label = labels.get(prefix + c.id)
        return label === undefined ? null : (
          <Button
            key={c.id}
            variant="secondary"
            size="xs"
            onClick={() => insert(columnReference(label))}
          >
            {prefix ? c.name || "Untitled" : label}
          </Button>
        )
      })
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Textarea
          ref={input}
          autoFocus
          aria-label="Formula"
          aria-invalid={error !== undefined}
          spellCheck={false}
          autoCapitalize="off"
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              onSubmit()
            }
          }}
          className="max-h-48 font-mono"
        />
        <p
          role="status"
          className={
            error
              ? "min-h-4 text-xs text-destructive"
              : "min-h-4 text-xs text-muted-foreground"
          }
        >
          {error ?? status}
        </p>
      </div>
      {columns.length > 0 && (
        <div
          role="group"
          aria-label={databaseId ? "Insert column" : "Insert control"}
          className="flex max-h-24 flex-wrap gap-1 overflow-y-auto"
        >
          {chips(columns)}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <NativeSelect
          size="sm"
          aria-label={databaseId ? "From another table" : "From a table"}
          className="w-full"
          value={other}
          onChange={(event) => setOther(event.target.value)}
        >
          <NativeSelectOption value="">
            {databaseId
              ? "Columns from another table…"
              : "Columns from a table…"}
          </NativeSelectOption>
          {tables.available().map((id) => (
            <NativeSelectOption key={id} value={id}>
              {tables.title(id)}
              {id === databaseId && " (all rows of this table)"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {other && (
          <div
            role="group"
            aria-label="Insert column from another table"
            className="flex max-h-24 flex-wrap gap-1 overflow-y-auto"
          >
            {chips(
              configs?.find((d) => d.id === other)?.columns ?? [],
              `${other}/`
            )}
          </div>
        )}
      </div>
      <div
        role="group"
        aria-label="Insert function"
        className="max-h-44 overflow-y-auto border"
      >
        {FUNCTIONS.map(({ names: [name], usage, help }) => (
          <button
            key={name}
            type="button"
            className="flex w-full flex-wrap items-baseline gap-x-2 px-2 py-1 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted"
            onClick={() => insert(`${name}()`, usage ? 1 : 0)}
          >
            <code>
              {name}({usage})
            </code>
            <span className="text-muted-foreground">{help}</span>
          </button>
        ))}
        <p className="px-2 py-1 text-xs text-muted-foreground">
          Also: + - * / % ^, comparisons = != &lt; &gt;, and and, or, not, true,
          false, empty. Inside map, filter, and sort: item and index.
        </p>
      </div>
    </>
  )
}
