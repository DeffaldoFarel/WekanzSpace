import { useEffect, useMemo, useState } from "react"
import { useDatabases, useTables } from "@/lib/databases"
import {
  FormulaError,
  columnLabels,
  namedTables,
  toEditable,
  toStored,
} from "@/lib/formula"
import type { Column } from "@/lib/table"

/** Lama berhenti mengetik sebelum kesalahannya ditunjukkan. */
const PAUSE = 800

export type FormulaDraft = ReturnType<typeof useFormulaDraft>

/** Rumus yang sedang diketik, dengan nama kolom di tempat ID-nya. */
export function useFormulaDraft(columns: Column[], stored = "") {
  const configs = useDatabases().data
  const tables = useTables()
  const sources = useMemo(() => {
    const others = tables.available().map((id) => ({
      id,
      name: tables.title(id),
      columns: configs?.find((d) => d.id === id)?.columns ?? [],
    }))
    return {
      columns,
      tables: namedTables(others),
      labels: columnLabels(columns, others),
    }
  }, [columns, tables, configs])
  const { labels } = sources
  const [text, setText] = useState(() =>
    toEditable(tables.current(stored), labels)
  )
  const [initial] = useState(text)
  /** Tulisan yang kesalahannya sudah boleh ditunjukkan. */
  const [judged, setJudged] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setJudged(text), PAUSE)
    return () => clearTimeout(timer)
  }, [text])
  const read = useMemo((): { formula?: string; error?: string } => {
    if (!text.trim()) return {}
    try {
      return { formula: toStored(text, labels) }
    } catch (error) {
      if (error instanceof FormulaError) return { error: error.message }
      throw error
    }
  }, [text, labels])
  return {
    sources,
    labels,
    text,
    setText,
    changed: text !== initial,
    judged: judged === text,
    /** Tunjukkan yang salah sekarang, tanpa menunggu ketikan berhenti. */
    judge: () => setJudged(text),
    ...read,
  }
}
