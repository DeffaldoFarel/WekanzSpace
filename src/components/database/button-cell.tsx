import { Button } from "@/components/ui/button"
import { pressButton } from "@/lib/databases"
import type { Column } from "@/lib/table"

/** Tombol di sebuah baris; tulisannya nama kolomnya. */
export const ButtonCell = ({
  databaseId,
  row,
  column,
  rowName,
}: {
  databaseId: string
  row: string
  column: Column
  rowName: string
}) => (
  <div className="flex h-9 items-center px-2">
    <Button
      data-cell
      variant="outline"
      size="xs"
      disabled={!column.button?.length}
      aria-label={`${column.name}, ${rowName}`}
      title={column.button?.length ? undefined : "This button isn’t set up yet"}
      className="max-w-full"
      onClick={() => pressButton(databaseId, row, column)}
    >
      <span className="truncate">{column.name || "Button"}</span>
    </Button>
  </div>
)
