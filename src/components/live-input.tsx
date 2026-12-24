import { useState } from "react"
import { Input } from "@/components/ui/input"

/**
 * Kotak isian yang menyimpan setiap ketikan. Nilai dari luar baru tiba sesaat
 * kemudian, jadi selama mengetik yang ditampilkan ketikannya sendiri; tanpa itu
 * huruf yang diketik cepat bisa hilang.
 */
export function LiveInput({
  value,
  onType,
  onBlur,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string
  onType: (value: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      {...props}
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value)
        onType(event.target.value)
      }}
      onBlur={(event) => {
        setDraft(null)
        onBlur?.(event)
      }}
    />
  )
}
