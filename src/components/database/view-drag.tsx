import { useLayoutEffect, useRef } from "react"
import { OrderedTab, TabOrderArea } from "@/components/tab-order"
import { stretchFrom } from "@/lib/settle"
import type { View } from "@/lib/table"
import { useTableLock } from "./table-lock"
import { viewTypes } from "./view-types"

/** Tab tampilan yang urutannya diubah dengan ditarik. */
export function ViewOrderArea({
  views,
  onPlace,
  children,
}: {
  views: View[]
  onPlace: (id: string, before: string | null) => void
  children: React.ReactNode
}) {
  return (
    <TabOrderArea
      ids={views.map((view) => view.id)}
      onPlace={onPlace}
      lifted={(id) => <Lifted view={views.find((v) => v.id === id)!} />}
    >
      {children}
    </TabOrderArea>
  )
}

function Lifted({ view }: { view: View }) {
  const { label, icon: Icon } = viewTypes[view.type]
  return (
    <>
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{view.name || label}</span>
    </>
  )
}

/** Latar tab yang aktif, yang bergeser dari tab sebelumnya. */
function Marker({ previous }: { previous: string | null }) {
  const marker = useRef<HTMLSpanElement>(null)
  const from = useRef(previous)
  useLayoutEffect(() => {
    const tabs = marker.current?.closest("[data-tab-order]")
    const last = [
      ...(tabs?.querySelectorAll<HTMLElement>("[data-tab-place]") ?? []),
    ].find((tab) => tab.dataset.settle === from.current)
    if (marker.current && last) stretchFrom(marker.current, last)
    from.current = null
  }, [])
  return (
    <span
      ref={marker}
      aria-hidden
      data-marker
      className="absolute inset-0 -z-1 bg-secondary"
    />
  )
}

/** Satu tab tampilan. */
export function ViewTab({
  id,
  active,
  previous,
  children,
}: {
  id: string
  active: boolean
  /** Tab yang aktif sebelumnya, tempat penandanya berangkat. */
  previous: string | null
  children: React.ReactNode
}) {
  return (
    <OrderedTab
      id={id}
      disabled={useTableLock().setup}
      gap={4}
      // Penandanya lewat di belakang tab lain.
      className={active ? "isolate -z-1" : undefined}
    >
      {active && <Marker previous={previous} />}
      {children}
    </OrderedTab>
  )
}
