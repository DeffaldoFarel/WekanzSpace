import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function Field({
  label,
  hint,
  aside,
  trailing,
  ...props
}: React.ComponentProps<typeof Input> & {
  label: string
  hint?: string
  /** Di ujung kanan baris label. */
  aside?: React.ReactNode
  /** Di atas ujung kanan isian. */
  trailing?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <Label htmlFor={props.name}>{label}</Label>
        {aside}
      </div>
      <div className="relative">
        <Input id={props.name} required {...props} />
        {trailing}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
