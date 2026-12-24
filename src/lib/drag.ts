import { MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core"

export const useDragSensors = () =>
  useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Tahan sebentar, supaya sapuan jari tetap menggulir halaman.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
    })
  )

/** Bawaannya terlalu cepat: tujuan di tepi lari sebelum sempat dilepas. */
export const gentleScroll = { threshold: { x: 0.1, y: 0.1 }, acceleration: 3 }
