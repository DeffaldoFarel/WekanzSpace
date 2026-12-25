import type { Column } from "@/lib/table"
import { formatStyles } from "./column-settings"
import { columnTypes } from "./column-types"

export function ColumnIcon({ type, format }: Pick<Column, "type" | "format">) {
  const Icon =
    (type === "number" &&
      format &&
      format.style !== "average" &&
      format.style !== "year" &&
      formatStyles[format.style].icon) ||
    columnTypes[type].icon
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" />
}
