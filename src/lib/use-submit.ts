import { useState, type FormEvent } from "react"
import { errorMessage } from "./baseforge"

/** Kirim formulir sekali jalan, dengan pesan kesalahan untuk ditampilkan. */
export function useSubmit(
  submit: (data: Record<string, string>, form: HTMLFormElement) => Promise<void>
) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >
    setBusy(true)
    setError("")
    try {
      await submit(data, form)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, onSubmit }
}
