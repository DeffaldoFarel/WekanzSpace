import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/baseforge"
import { isStepReady, pressButton } from "@/lib/buttons"
import type { Page } from "@/lib/page-tree"
import { useOpenRow } from "@/lib/row-panel"
import type { Column } from "@/lib/table"

const report = (error: unknown) => {
  toast.error(errorMessage(error))
}

/** Tombol di sebuah baris; tulisannya nama kolomnya. */
export function ButtonCell({
  databaseId,
  row,
  column: { name, steps = [] },
  rowName,
}: {
  databaseId: string
  row: Page
  column: Column
  rowName: string
}) {
  const [busy, setBusy] = useState(false)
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
      <Button
        data-cell
        variant="outline"
        size="xs"
        disabled={!ready}
        aria-label={`${name}, ${rowName}`}
        aria-busy={busy}
        title={ready ? undefined : "This button isn’t set up yet"}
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
    </div>
  )
}
