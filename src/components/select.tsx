import {
  Children,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react"
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Select as SelectRoot,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

type OptionProps = { value: string; children: ReactNode }

export const Option = ({ value, children }: OptionProps) => (
  <SelectItem value={value}>
    <span className="truncate">{children}</span>
  </SelectItem>
)

export const OptionGroup = ({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) => (
  <SelectGroup>
    <SelectLabel>{label}</SelectLabel>
    {children}
  </SelectGroup>
)

/**
 * Isi pilihan yang nilainya `value`. Daftarnya baru dipasang saat dibuka, jadi
 * yang tampil di tombolnya dicari dari anak-anaknya. Karena itu `Option` harus
 * ditulis langsung di dalam `Select`, bukan di dalam komponen lain.
 */
function labelOf(children: ReactNode, value: string): ReactNode {
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue
    if (child.type === Option) {
      const option = child as ReactElement<OptionProps>
      if (option.props.value === value) return option.props.children
    } else if (child.type === OptionGroup || child.type === Fragment) {
      const { props } = child as ReactElement<{ children: ReactNode }>
      const label = labelOf(props.children, value)
      if (label !== undefined) return label
    }
  }
}

/** Memilih satu dari beberapa `Option`. */
export function Select<Value extends string>({
  value,
  onChange,
  disabled,
  size,
  className,
  title,
  shown,
  children,
  ...props
}: {
  value: Value
  onChange: (value: Value) => void
  disabled?: boolean
  size?: "sm" | "default"
  className?: string
  /** Keterangan saat ditunjuk. */
  title?: string
  /** Yang tampil di tombolnya, bila nama pilihannya saja belum jelas. */
  shown?: ReactNode
  "aria-label"?: string
  children: ReactNode
}) {
  return (
    <SelectRoot
      value={value}
      disabled={disabled}
      onValueChange={(next) => next !== null && onChange(next)}
    >
      <SelectTrigger
        size={size}
        className={cn("min-w-0 data-placeholder:text-foreground", className)}
        data-tip={title}
        {...props}
      >
        <SelectValue className="block! min-w-0 truncate">
          {shown ?? labelOf(children, value)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        className="max-h-[min(var(--available-height),20rem)] w-auto max-w-80 min-w-(--anchor-width)"
      >
        {children}
      </SelectContent>
    </SelectRoot>
  )
}
