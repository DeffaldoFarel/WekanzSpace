import { Component, type ReactNode, type RefObject } from "react"
import { settleOrder } from "@/lib/settle"

/** Daftar yang lebih panjang langsung berganti, supaya tetap ringan. */
const SHORT = 120

type Props = {
  /** Daerah yang ditandai `data-settle-area`. */
  area: RefObject<HTMLElement | null>
  /** Berganti bila isinya bertambah, berkurang, atau berpindah. */
  order: string
  rows: number
  children: ReactNode
}

/**
 * Isi yang bergeser ke tempat barunya saat urutannya berganti, dari mana pun
 * asalnya: diurutkan, disaring, atau diubah di tab lain. Berupa kelas, karena
 * hanya kelas yang diberi tahu tepat sebelum halamannya digambar ulang.
 */
export class Shifts extends Component<Props> {
  getSnapshotBeforeUpdate(before: Props) {
    const { area, order, rows } = this.props
    if (before.order !== order && Math.max(before.rows, rows) <= SHORT) {
      settleOrder(area.current)
    }
    return null
  }
  // React mewajibkannya bila ada `getSnapshotBeforeUpdate`.
  componentDidUpdate() {}
  render() {
    return this.props.children
  }
}
