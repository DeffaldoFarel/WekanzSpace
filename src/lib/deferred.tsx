import { useEffect, useReducer, useState, type ComponentType } from "react"

/**
 * Komponen dari berkas yang diunduh terpisah; kosong sampai berkasnya siap.
 * Tidak memakai Suspense, karena React menahan isinya sampai 300 ms walau
 * berkasnya sudah siap.
 */
export function deferred<P extends object>(
  load: () => Promise<ComponentType<P>>
) {
  let Loaded: ComponentType<P> | undefined
  return function Deferred(props: P) {
    const [, redraw] = useReducer((count: number) => count + 1, 0)
    const [failure, setFailure] = useState<{ error: unknown }>()
    useEffect(() => {
      if (Loaded) return
      let gone = false
      load().then(
        (component) => {
          Loaded = component
          if (!gone) redraw()
        },
        (error: unknown) => !gone && setFailure({ error })
      )
      return () => {
        gone = true
      }
    }, [])
    // Ditampilkan oleh halaman galat milik router.
    if (failure) throw failure.error
    return Loaded ? <Loaded {...props} /> : null
  }
}
