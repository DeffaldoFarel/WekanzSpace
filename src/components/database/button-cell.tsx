import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/baseforge"
import { duplicatePage } from "@/lib/copy-pages"
import {
  addRowFrom,
  cachedValues,
  pressButton,
  useTables,
} from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { useOpenRow } from "@/lib/row-panel"
import { linkTarget, type Column } from "@/lib/table"
import { trashRow } from "./cards"

/** Tombol di sebuah baris; tulisannya nama kolomnya. */
export function ButtonCell({
  databaseId,
  row,
  column,
  rowName,
}: {
  databaseId: string
  row: Page
  column: Column
  rowName: string
}) {
  const { action } = column
  const [busy, setBusy] = useState(false)
  const tables = useTables()
  const openRow = useOpenRow()

  const run = async () => {
    if (!action) return pressButton(databaseId, row.id, column)
    switch (action.kind) {
      case "add": {
        const page = await addRowFrom(databaseId, row.id, action)
        if (!page) return
        toast(`Row added to “${tables.title(action.table)}”.`, {
          action: { label: "Open", onClick: () => void openRow(page.id) },
        })
        return
      }
      case "duplicate":
        await duplicatePage(row.id)
        toast(`“${rowName}” was duplicated.`)
        return
      case "delete":
        return trashRow(row)
      case "open": {
        const text = action.column
          ? cachedValues(databaseId, row.id)?.[action.column]
          : action.url
        const url = typeof text === "string" ? linkTarget(text) : undefined
        if (url) window.open(url, "_blank", "noopener")
        else toast.error("There’s no link to open in this row.")
      }
    }
  }
  const ready = action
    ? action.kind !== "open" || Boolean(action.column || action.url)
    : Boolean(column.button?.length)
  return (
    <div className="flex h-9 items-center px-2">
      <Button
        data-cell
        variant="outline"
        size="xs"
        disabled={!ready}
        aria-label={`${column.name}, ${rowName}`}
        title={ready ? undefined : "This button isn’t set up yet"}
        className="max-w-full"
        onClick={() => {
          if (busy) return
          setBusy(true)
          run()
            .catch((error: unknown) => toast.error(errorMessage(error)))
            .finally(() => setBusy(false))
        }}
      >
        <span className="truncate">{column.name || "Button"}</span>
      </Button>
    </div>
  )
}
