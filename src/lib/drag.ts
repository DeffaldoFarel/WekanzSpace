import { MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core"

/** Melepas jari setelah menarik tidak ikut menekan tautan di bawahnya. */
class HoldSensor extends TouchSensor {
  constructor(props: ConstructorParameters<typeof TouchSensor>[0]) {
    let holding = false
    const release = () => {
      if (!holding) return
      const block = (event: Event) => event.preventDefault()
      window.addEventListener("click", block, true)
      setTimeout(() => window.removeEventListener("click", block, true), 50)
    }
    super({
      ...props,
      onStart: (at) => {
        holding = true
        props.onStart(at)
      },
      onEnd: () => {
        release()
        props.onEnd()
      },
      onCancel: () => {
        release()
        props.onCancel()
      },
    })
  }
}

export const useDragSensors = () =>
  useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Tahan sebentar, supaya sapuan jari tetap menggulir halaman.
    useSensor(HoldSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
    })
  )

/** Bawaannya terlalu cepat: tujuan di tepi lari sebelum sempat dilepas. */
export const gentleScroll = { threshold: { x: 0.1, y: 0.1 }, acceleration: 3 }
