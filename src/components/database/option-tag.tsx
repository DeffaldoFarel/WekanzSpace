import type { SelectOption } from "@/lib/table"
import { cn } from "@/lib/utils"
import { optionColors } from "./cell-class"

export const OptionTag = ({
  option,
  className,
}: {
  option: SelectOption
  className?: string
}) => (
  <span
    className={cn(
      "inline-block max-w-full truncate px-1.5 py-0.5 text-xs",
      // Label yang warnanya sama dengan warna barisnya tetap punya batas.
      "in-data-tinted:ring-1 in-data-tinted:ring-foreground/15 in-data-tinted:ring-inset",
      optionColors[option.color],
      className
    )}
  >
    {option.name || "Untitled"}
  </span>
)
