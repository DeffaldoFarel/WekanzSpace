import { Button } from "@/components/ui/button"
import {
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"

// Letak menempelnya dihitung dari dalam jarak tepi dialognya.

/** Judul dialog, yang tetap terlihat saat isinya digulir. */
export const Heading = ({
  title,
  children,
}: {
  title: string
  /** Penjelasan singkatnya. */
  children?: React.ReactNode
}) => (
  <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex flex-col gap-1 border-b bg-popover py-3 pr-12 pl-4">
    <DialogTitle>{title}</DialogTitle>
    {children && <DialogDescription>{children}</DialogDescription>}
  </div>
)

export const Field = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <label className="flex flex-col gap-1.5 text-sm">
    <span className="text-muted-foreground">{label}</span>
    {children}
  </label>
)

/** Tombol di bawah formulirnya, yang juga tetap terlihat. */
export const Actions = ({
  onClose,
  note,
  ...props
}: {
  onClose: () => void
  /** Yang masih kurang sebelum bisa disimpan. */
  note?: string | false
} & React.ComponentProps<typeof Button>) => (
  <DialogFooter className="sticky -bottom-4 z-10 -mx-4 -mb-4 border-t bg-popover px-4 py-3">
    {note && (
      <p className="mr-auto text-xs text-muted-foreground max-sm:basis-full">
        {note}
      </p>
    )}
    <Button variant="outline" onClick={onClose}>
      Cancel
    </Button>
    <Button {...props} />
  </DialogFooter>
)
