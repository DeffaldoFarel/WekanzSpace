import { createContext, use, useEffect, useState } from "react"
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
import { Dialog, DialogContent } from "@/components/ui/dialog"

const Unsaved = createContext<(changed: boolean) => void>(() => {})

/** Beri tahu dialognya bahwa isian ini hilang bila ditutup begitu saja. */
export function useUnsaved(changed: boolean) {
  const report = use(Unsaved)
  useEffect(() => {
    report(changed)
    return () => report(false)
  }, [report, changed])
}

/**
 * Dialog berisi formulir: judul dan tombolnya tetap terlihat saat isinya
 * digulir, dan menutupnya tidak membuang perubahan tanpa bertanya.
 */
export function FormDialog({
  open,
  onClose,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  /** Lebarnya. */
  className: string
  children: React.ReactNode
}) {
  const [unsaved, setUnsaved] = useState(false)
  const [asking, setAsking] = useState(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) return
        if (unsaved) setAsking(true)
        else onClose()
      }}
    >
      <DialogContent
        className={`flex max-h-[90svh] flex-col gap-0 overflow-hidden p-0 ${className}`}
      >
        {/* isolate: tombol tutup dialognya tetap di atas judul yang menempel. */}
        <div className="isolate flex min-h-0 scroll-pt-14 scroll-pb-16 flex-col gap-4 overflow-y-auto p-4">
          <Unsaved value={setUnsaved}>{open && children}</Unsaved>
        </div>
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
              <AlertDialogDescription>
                What you changed here isn’t saved yet.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setAsking(false)
                  onClose()
                }}
              >
                Discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
