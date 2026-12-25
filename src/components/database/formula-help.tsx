import { SquareFunctionIcon, TableIcon, VariableIcon } from "lucide-react"
import { today } from "@/lib/calendar"
import { cachedValues, useTables } from "@/lib/databases"
import type { FunctionInfo, Suggestion } from "@/lib/formula-typing"
import { formulaText } from "@/lib/page-formulas"
import type { Tables } from "@/lib/tables"
import { ColumnIcon } from "./column-icon"
import { columnTypes } from "./column-types"

/** Hasil contohnya, dihitung sungguhan; kosong bila ia memerlukan tabel. */
function exampleResult(tables: Tables, example: string) {
  const compiled = tables.pageFormula(example, [])
  if (!compiled.formula) return undefined
  return formulaText(compiled, tables.reader(cachedValues, today()), [])
}

/** `round(number, decimals)`, dengan isian yang sedang ditulis disorot. */
export function Signature({
  info,
  argument,
}: {
  info: FunctionInfo
  argument?: number
}) {
  const parts = info.usage ? info.usage.split(", ") : []
  const current =
    argument === undefined
      ? undefined
      : parts.at(-1) === "…"
        ? Math.min(argument, parts.length - 1)
        : argument
  return (
    <code className="break-words">
      {info.names[0]}(
      {parts.map((part, at) => (
        <span key={part}>
          {at > 0 && ", "}
          {at === current ? (
            <mark className="bg-(--chart-yellow)/30 px-0.5 text-foreground">
              {part}
            </mark>
          ) : (
            <span className="text-muted-foreground">{part}</span>
          )}
        </span>
      ))}
      )
    </code>
  )
}

export function SuggestionIcon({ suggestion }: { suggestion: Suggestion }) {
  const className = "size-3.5 shrink-0 text-muted-foreground"
  switch (suggestion.kind) {
    case "column":
      return <ColumnIcon {...suggestion.column} />
    case "table":
      return <TableIcon className={className} />
    case "value":
      return <VariableIcon className={className} />
    case "function":
      return <SquareFunctionIcon className={className} />
  }
}

/** Penjelasan saran yang sedang ditunjuk. */
export function SuggestionDetail({ suggestion }: { suggestion: Suggestion }) {
  const tables = useTables()
  if (suggestion.kind === "function") {
    const { info } = suggestion
    const result = exampleResult(tables, info.example)
    return (
      <>
        <Signature info={info} />
        <p>{info.help}</p>
        <div className="flex flex-col gap-1 border p-1.5">
          <code className="break-words">{info.example}</code>
          {result !== undefined && (
            <span className="text-muted-foreground">= {result}</span>
          )}
        </div>
      </>
    )
  }
  if (suggestion.kind === "value") {
    return (
      <>
        <code>{suggestion.label}</code>
        <p>{suggestion.help}</p>
      </>
    )
  }
  if (suggestion.kind === "table") {
    const count = suggestion.table.columns.length
    return (
      <>
        <p className="font-medium break-words">{suggestion.label}</p>
        <p className="text-muted-foreground">
          Table with {count} {count === 1 ? "column" : "columns"}. Choose it to
          pick a column; a formula reads all its rows.
        </p>
      </>
    )
  }
  const { column, table } = suggestion
  return (
    <>
      <p className="font-medium break-words">{column.name || "Untitled"}</p>
      <p className="text-muted-foreground">
        {columnTypes[column.type].label}
        {table !== undefined && ` in ${table}, from all its rows`}
      </p>
    </>
  )
}
