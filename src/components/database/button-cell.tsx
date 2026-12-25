import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/baseforge"
import { isStepReady, pressButton } from "@/lib/buttons"
import type { Page } from "@/lib/page-tree"
import { useOpenRow } from "@/lib/row-panel"
import type { Column } from "@/lib/table"
import { ColumnDialog } from "./computed-dialogs"

const report = (error: unknown) => {
  toast.error(errorMessage(error))
}

/** Tombol di sebuah baris; tulisannya nama kolomnya. Klik kanan mengaturnya. */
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
  const { name, steps = [] } = column
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const openRow = useOpenRow()

  const run = async () => {
    const { message, added, undo, error } = await pressButton(
      { table: databaseId, page: row },
      steps
    )
    if (message) {
      toast(message, {
        // Beberapa baris sekaligus butuh waktu untuk diperiksa.
        duration: undo && !added ? 10_000 : undefined,
        action: added
          ? { label: "Open", onClick: () => void openRow(added) }
          : undo && {
              label: "Undo",
              onClick: () => void undo().catch(report),
            },
      })
    }
    if (error) report(error)
  }
  const ready = steps.length > 0 && steps.every(isStepReady)
  return (
    <div className="flex h-9 items-center px-2">
      {/* Tombol yang sedang mati tidak menerima klik kanan; bungkusnya ya. */}
      <span
        className="flex max-w-full"
        title={
          ready
            ? "Right-click to edit"
            : "This button isn’t set up yet. Right-click to edit"
        }
        onContextMenu={(event) => {
          event.preventDefault()
          setEditing(true)
        }}
      >
        <Button
          data-cell
          variant="outline"
          size="xs"
          disabled={!ready}
          aria-label={`${name}, ${rowName}`}
          aria-busy={busy}
          className="max-w-full"
          onClick={() => {
            if (busy) return
            setBusy(true)
            run()
              .catch(report)
              .finally(() => setBusy(false))
          }}
        >
          <span className="truncate">{name || "Button"}</span>
        </Button>
      </span>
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
