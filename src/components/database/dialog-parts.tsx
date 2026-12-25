import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"

export const Field = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <label className="flex flex-col gap-1.5 text-xs">
    <span className="text-muted-foreground">{label}</span>
    {children}
  </label>
)

export const Actions = ({
  onClose,
  ...props
}: { onClose: () => void } & React.ComponentProps<typeof Button>) => (
  <DialogFooter>
    <Button variant="outline" onClick={onClose}>
      Cancel
    </Button>
    <Button {...props} />
  </DialogFooter>
)
