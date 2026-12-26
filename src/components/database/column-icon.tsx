import type { Column } from "@/lib/table"
import { formatStyles } from "./column-settings"
import { kindOf } from "./column-types"

export function ColumnIcon({
  type,
  format,
  status,
}: Pick<Column, "type" | "format" | "status">) {
  const own =
    type === "number" && format
      ? Object.entries(formatStyles).find(([id]) => id === format.style)?.[1]
      : undefined
  const { icon: Icon } = own ?? kindOf({ type, status })
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" />
}
