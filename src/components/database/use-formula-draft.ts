import { useMemo, useState } from "react"
import { useDatabases, useTables } from "@/lib/databases"
import { FormulaError, columnLabels, toEditable, toStored } from "@/lib/formula"
import type { Column } from "@/lib/table"

export type FormulaDraft = ReturnType<typeof useFormulaDraft>

/** Rumus yang sedang diketik, dengan nama kolom di tempat ID-nya. */
export function useFormulaDraft(columns: Column[], stored = "") {
  const configs = useDatabases().data
  const tables = useTables()
  const labels = useMemo(
    () =>
      columnLabels(
        columns,
        tables.available().map((id) => ({
          id,
          name: tables.title(id),
          columns: configs?.find((d) => d.id === id)?.columns ?? [],
        }))
      ),
    [columns, tables, configs]
  )
  const [text, setText] = useState(() =>
    toEditable(tables.current(stored), labels)
  )
  const read = useMemo((): { formula?: string; error?: string } => {
    if (!text.trim()) return {}
    try {
      return { formula: toStored(text, labels) }
    } catch (error) {
      if (error instanceof FormulaError) return { error: error.message }
      throw error
    }
  }, [text, labels])
  return { labels, text, setText, ...read }
}
