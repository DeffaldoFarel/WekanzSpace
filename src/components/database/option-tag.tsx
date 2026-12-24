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
      optionColors[option.color],
      className
    )}
  >
    {option.name || "Tanpa nama"}
  </span>
)
