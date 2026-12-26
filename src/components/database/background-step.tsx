import type { ReactNode } from "react"
import { BackgroundForm } from "@/components/background-status"
import { Heading } from "./dialog-parts"

/** Ditanyakan setelah menyimpan sesuatu yang berjalan sendiri. */
export const BackgroundStep = ({
  onClose,
  children,
}: {
  onClose: () => void
  /** Kenapa dibutuhkan. */
  children: ReactNode
}) => (
  <>
    <Heading title="Run in the background?">{children}</Heading>
    <BackgroundForm cancel="Not now" onClose={onClose} />
  </>
)
