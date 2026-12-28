import { useState } from "react"

/**
 * Kelas untuk isi yang menggantikan kerangkanya, supaya memudar masuk. Kosong
 * bila isinya sudah siap sejak awal, jadi yang tersimpan tidak berkedip.
 */
export function useArrival(waiting: boolean) {
  const [waited, setWaited] = useState(waiting)
  if (waiting && !waited) setWaited(true)
  return waited && !waiting ? "arrive" : undefined
}
