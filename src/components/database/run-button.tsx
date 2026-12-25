import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/baseforge"
import { pressButton, type PageHost, type Pressed } from "@/lib/buttons"
import { useOpenRow } from "@/lib/row-panel"
import type { ButtonLook, Step } from "@/lib/table"
import type { RowPlace } from "@/lib/tables"
import { cn } from "@/lib/utils"
import { optionColors } from "./cell-class"

const report = (error: unknown) => {
  toast.error(errorMessage(error))
}

function showResult(
  { message, added, undo, error }: Pressed,
  openRow: (id: string) => unknown
) {
  if (message) {
    const undoing = undo && {
      label: "Undo",
      onClick: () => void undo().catch(report),
    }
    toast(message, {
      // Beberapa baris sekaligus butuh waktu untuk diperiksa.
      duration: undo ? 10_000 : undefined,
      ...(added
        ? {
            action: { label: "Open", onClick: () => void openRow(added) },
            cancel: undoing,
          }
        : { action: undoing }),
    })
  }
  if (error) report(error)
}

/**
 * Tombol yang menjalankan langkah-langkahnya, di baris tabel atau di halaman.
 * Klik kanan mengaturnya.
 */
export function RunButton({
  id,
  place,
  steps,
  look = {},
  label,
  icon,
  problem,
  hint,
  onEdit,
  onPress,
  className,
  ...props
}: {
  /** Pengenal tombolnya, lihat pressButton. */
  id: string
  place: () => RowPlace | PageHost
  steps: Step[]
  look?: ButtonLook
  label: string
  /** Bila tidak ada ikon yang dipilih. */
  icon?: React.ReactNode
  /** Mengapa tombolnya belum bisa ditekan. */
  problem?: string
  hint?: string
  onEdit?: () => void
  /** Menggantikan langkahnya, untuk tombol yang belum diatur. */
  onPress?: () => void
} & Pick<
  React.ComponentProps<typeof Button>,
  "size" | "disabled" | "className" | "aria-label"
>) {
  const navigate = useNavigate()
  const openRow = useOpenRow()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)

  const run = async () => {
    if (busy) return
    setBusy(true)
    try {
      const pressed = await pressButton(place(), steps, id)
      showResult(pressed, openRow)
      const { row, page } = pressed.open ?? {}
      if (row) await openRow(row)
      if (page) await navigate({ to: "/p/$pageId", params: { pageId: page } })
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {/* Tombol yang sedang mati tidak menerima klik kanan; bungkusnya ya. */}
      <span
        className="flex max-w-full"
        title={[problem, hint].filter(Boolean).join(" ") || undefined}
        onContextMenu={(event) => {
          if (!onEdit) return
          event.preventDefault()
          onEdit()
        }}
      >
        <Button
          variant="outline"
          aria-busy={busy}
          {...props}
          disabled={props.disabled || problem !== undefined}
          className={cn(
            "max-w-full",
            look.color && [
              optionColors[look.color],
              "border-transparent hover:opacity-80 dark:border-transparent",
            ],
            className
          )}
          onClick={() => {
            if (onPress) return onPress()
            if (look.confirm !== undefined) return setAsking(true)
            void run()
          }}
        >
          {look.icon ? <span aria-hidden>{look.icon}</span> : icon}
          <span className="truncate">{label}</span>
        </Button>
      </span>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{label}</AlertDialogTitle>
            <AlertDialogDescription>
              {look.confirm || DEFAULT_QUESTION}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAsking(false)
                void run()
              }}
            >
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const DEFAULT_QUESTION = "Do you want to run this button?"
