import { useState } from "react"
import { isStepReady } from "@/lib/button-steps"
import { columnButton } from "@/lib/buttons"
import type { Page } from "@/lib/page-tree"
import type { Column, Value } from "@/lib/table"
import { ColumnDialog } from "./computed-dialogs"
import { RunButton } from "./run-button"
import { useTableLock } from "./table-lock"

/** Tombol di sebuah baris; tulisannya nama kolomnya, atau dari rumus. */
export function ButtonCell({
  databaseId,
  row,
  column,
  value,
  rowName,
}: {
  databaseId: string
  row: Page
  column: Column
  /** Tulisan dari rumusnya, dan "disabled" selama ia mati. */
  value?: Value
  rowName: string
}) {
  const { name, steps = [], look, error } = column
  const [editing, setEditing] = useState(false)
  const lock = useTableLock()
  const [label, state] = Array.isArray(value) ? value : []
  const ready = steps.length > 0 && steps.every((step) => isStepReady(step))
  return (
    <div className="flex h-9 items-center px-2">
      <RunButton
        data-cell
        data-press
        id={columnButton(databaseId, column.id)}
        inRow
        solid
        place={() => ({ table: databaseId, page: row })}
        steps={steps}
        look={look}
        label={label || name || "Button"}
        aria-label={`${label || name}, ${rowName}`}
        disabled={state === "disabled"}
        problem={ready ? error : "This button isn’t set up yet."}
        hint={lock.setup ? undefined : "Right-click to edit"}
        onEdit={lock.setup ? undefined : () => setEditing(true)}
      />
      {editing && (
        <ColumnDialog
          type="button"
          databaseId={databaseId}
          column={column}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  )
}
