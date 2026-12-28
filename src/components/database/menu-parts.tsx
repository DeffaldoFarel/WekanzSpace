import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

export const MenuSeparator = () => <div className="-mx-2 my-0.5 border-t" />

/** Satu baris menu; `more` berarti isinya terbuka di dalam menu yang sama. */
export const MenuItem = ({
  className,
  detail,
  more = false,
  active = false,
  children,
  ...props
}: React.ComponentProps<typeof Button> & {
  /** Yang sedang berlaku, di ujung kanan barisnya. */
  detail?: React.ReactNode
  more?: boolean
  /** Sedang berlaku, jadi bercentang. */
  active?: boolean
}) => (
  <Button
    variant="ghost"
    size="sm"
    aria-pressed={active || undefined}
    className={cn("w-full justify-start gap-2 px-2 font-normal", className)}
    {...props}
  >
    {children}
    {(detail || more || active) && (
      <span className="ml-auto flex min-w-0 items-center gap-1 pl-2 text-muted-foreground">
        <span className="max-w-28 truncate">{detail || null}</span>
        {active && <CheckIcon />}
        {more && <ChevronRightIcon />}
      </span>
    )}
  </Button>
)

/** Kembali dari isi sebuah baris ke daftarnya. */
export const MenuBack = ({
  children,
  ...props
}: React.ComponentProps<typeof Button>) => (
  <Button
    autoFocus
    variant="ghost"
    size="sm"
    className="-mx-1 -mt-1 w-fit px-1.5 font-medium"
    {...props}
  >
    <ChevronLeftIcon /> {children}
  </Button>
)

/** Satu pilihan dari beberapa, dengan centang di yang sedang berlaku. */
export const Choice = ({
  icon,
  label,
  hint,
  active,
  onClick,
}: {
  icon?: React.ReactNode
  label: string
  hint?: string
  active: boolean
  onClick: () => void
}) => (
  <Button
    variant="ghost"
    aria-pressed={active}
    className="h-auto min-h-8 w-full justify-start gap-2 px-2 py-1.5 text-left font-normal whitespace-normal"
    onClick={onClick}
  >
    {icon}
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      {label}
      {hint && <span className="text-muted-foreground">{hint}</span>}
    </span>
    {active && <CheckIcon />}
  </Button>
)

export const Toggle = ({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) => (
  <label className="flex h-7 cursor-pointer items-center justify-between gap-2 text-muted-foreground pointer-coarse:h-10">
    {label}
    <Switch
      aria-label={label}
      checked={checked}
      onCheckedChange={(on) => onChange(on)}
    />
  </label>
)
