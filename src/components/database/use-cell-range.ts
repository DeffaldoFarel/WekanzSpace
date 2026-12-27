import { useEffect, useEffectEvent, useRef, useState } from "react"
import { toast } from "sonner"
import { toastUndo } from "@/components/undo-toast"
import { asOne } from "@/lib/undo"
import { errorMessage } from "@/lib/baseforge"
import {
  clearCells,
  copyCells,
  fillCells,
  gridHtml,
  gridText,
  parseGrid,
  planPaste,
  tileGrid,
  typedColumns,
  type Grid,
  type Paste,
} from "@/lib/cell-blocks"
import { changeCells, setCell, updateDatabase } from "@/lib/databases"
import {
  addOption,
  newId,
  type Column,
  type Row,
  type Values,
  isOff,
} from "@/lib/table"
import { keepOpened, TYPING } from "@/lib/grid"
import { plural } from "@/lib/utils"
import type { CellActions } from "./row-menu"
import { useTableLock } from "./table-lock"

type Spot = { row: string; column: string }
/** `from` sampai `to`, keduanya termasuk. */
type Range = {
  anchor: Spot
  head: Spot
  /** Dipilih dari judul kolomnya: semua baris, juga yang baru muncul. */
  whole?: boolean
}
export type Span = { from: number; to: number }
type Box = { rows: Span; columns: Span }

/** Yang perlu diketahui sebuah baris tentang blok yang dipilih. */
export type RowPick = {
  /** Kolom pertama dan terakhir yang diwarnai; -1 bila tidak ada. */
  pickFrom: number
  pickTo: number
  /** Kolom yang membawa pegangan isi; -1 bila tidak ada. */
  handle: number
}
const NO_PICK: RowPick = { pickFrom: -1, pickTo: -1, handle: -1 }

/** Tempelan lebih dari ini lebih mungkin salah salin. */
const MAX_ROWS = 5000
/** Di atas ini penyimpanannya terasa, jadi diberi tanda. */
const SLOW = 40

export const isTyping = (element: Element | null) =>
  element !== null && element.matches(TYPING)
const same = (a: Spot | null, b: Spot | null) =>
  a?.row === b?.row && a?.column === b?.column

export function spotOf(element: Element | null | undefined): Spot | null {
  const td = element?.closest<HTMLElement>("td[data-column]")
  const row = td?.closest<HTMLElement>("tr[data-row]")
  return td && row
    ? { row: row.dataset.row!, column: td.dataset.column! }
    : null
}

async function writeGrid(grid: Grid) {
  const part = (type: string, text: string) => new Blob([text], { type })
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": part("text/plain", gridText(grid)),
        "text/html": part("text/html", gridHtml(grid)),
      }),
    ])
  } catch {
    toast.error("Your browser didn’t allow copying. Use Ctrl+C instead.")
  }
}

const span = (a: number, b: number): Span => ({
  from: Math.min(a, b),
  to: Math.max(a, b),
})
const pick = <T>(list: T[], { from, to }: Span) => list.slice(from, to + 1)

const STEPS: Record<string, [rows: number, columns: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

/**
 * Blok sel di sebuah tabel: dipilih dengan menarik mouse, Shift+klik, atau
 * Shift+panah, atau sekolom penuh dari judulnya; disalin, dipotong, ditempel, dikosongkan, dan ditarik untuk
 * mengisi sel di atas atau bawahnya.
 */
export function useCellRange({
  databaseId,
  body,
  rows,
  parts,
  columns,
  onCreate,
  onOpen,
}: {
  databaseId: string
  /** Memuat semua tabelnya. */
  body: React.RefObject<HTMLElement | null>
  /** Yang sedang tampil, urut. */
  rows: Row[]
  /** Baris tiap tabel yang berjajar; bloknya tidak melewati tabelnya. */
  parts?: Span[]
  columns: Column[]
  /**
   * Baris baru setelah `after`. Kosong bila baris tidak bisa ditambah dari
   * sini.
   */
  onCreate?: (
    rows: { title: string; values: Values }[],
    after?: Row
  ) => Promise<string[]>
  /** Membuka halaman barisnya. */
  onOpen: (row: string) => void
}) {
  const lock = useTableLock()
  const locked = lock.rows
  const [range, setRange] = useState<Range | null>(null)
  /** Baris yang sedang ditunjuk pegangan isi. */
  const [fillTo, setFillTo] = useState<number | null>(null)
  const busy = useRef(false)
  const notice = useRef("")

  const rowIndex = (id: string) => rows.findIndex((r) => r.page.id === id)
  /** Baris-baris yang setabel dengan baris ke `index`. */
  const partOf = (index: number): Span =>
    parts?.find(({ from, to }) => from <= index && index <= to) ?? {
      from: 0,
      to: rows.length - 1,
    }
  const columnIndex = (id: string) => columns.findIndex((c) => c.id === id)
  const boxOf = (current: typeof range): Box | null => {
    if (!current) return null
    const { anchor, head } = current
    const y = [rowIndex(anchor.row), rowIndex(head.row)]
    const x = [columnIndex(anchor.column), columnIndex(head.column)]
    // Barisnya bisa sudah dihapus, disaring, atau dilipat.
    if ([...x, ...y].includes(-1)) return null
    return {
      rows: current.whole ? partOf(y[0]) : span(y[0], y[1]),
      columns: span(x[0], x[1]),
    }
  }
  const box = boxOf(range)
  const many =
    box !== null &&
    (box.rows.from !== box.rows.to || box.columns.from !== box.columns.to)
  const fillable =
    !locked &&
    box !== null &&
    typedColumns(pick(columns, box.columns)).length > 0
  const filled = box && fillTo !== null ? span(box.rows.from, fillTo) : null
  const tinted = box && {
    from: Math.min(box.rows.from, filled?.from ?? box.rows.from),
    to: Math.max(box.rows.to, filled?.to ?? box.rows.to),
  }

  const pickOf = (index: number): RowPick => {
    if (!box || !tinted || index < tinted.from || index > tinted.to) {
      return NO_PICK
    }
    const colored = many || fillTo !== null
    return {
      pickFrom: colored ? box.columns.from : -1,
      pickTo: colored ? box.columns.to : -1,
      handle: fillable && index === box.rows.to ? box.columns.to : -1,
    }
  }

  /** Selnya termasuk blok yang sedang dipilih. */
  const inside = (spot: Spot | null) => {
    if (!spot || !box) return false
    const [y, x] = [rowIndex(spot.row), columnIndex(spot.column)]
    const within = (at: number, { from, to }: Span) => from <= at && at <= to
    return within(y, box.rows) && within(x, box.columns)
  }

  const cellAt = ({ row, column }: Spot) =>
    body.current?.querySelector<HTMLElement>(
      `tr[data-row="${row}"] > td[data-column="${column}"]`
    )
  const focusCell = (spot: Spot) =>
    cellAt(spot)
      ?.querySelector<HTMLElement>("[data-cell]")
      ?.focus({ preventScroll: true })

  // ── Menjalankan perubahan ──────────────────────────────────────────────────

  const run = async (
    /** `off` banyaknya sel yang dilewati karena sedang mati. */
    done: (off: number) => string,
    {
      edits: all = [],
      rows: added = [],
      options = [],
      unread = 0,
    }: Partial<Paste>,
    dropped = 0,
    after?: Row
  ) => {
    if (busy.current) return
    if (locked) {
      toast.error("This table is locked, so its rows can’t be changed.")
      return
    }
    const known = new Map(rows.map((row) => [row.page.id, row]))
    const edits = all.filter((edit) => {
      const row = known.get(edit.row)
      return !row || !isOff(row, edit.column)
    })
    const off = all.length - edits.length
    const count = edits.length + added.length
    const skipped = [
      off > 0 && `${plural(off, "cell")} ${off === 1 ? "is" : "are"} disabled.`,
      unread > 0 && `${plural(unread, "cell")} didn’t fit the column type.`,
      dropped > 0 && `${plural(dropped, "row")} didn’t fit in the table.`,
    ]
      .filter(Boolean)
      .join(" ")
    if (count === 0) {
      if (skipped) toast.error(skipped)
      return
    }
    busy.current = true
    // ID baru tiap kali: pemberitahuan yang sedang menutup akan membawa serta
    // penggantinya bila ID-nya sama.
    if (notice.current) toast.dismiss(notice.current)
    const id = newId()
    notice.current = id
    if (count > SLOW) toast.loading("Saving cells…", { id })
    try {
      await asOne(async () => {
        for (const { column, option } of options) {
          updateDatabase(databaseId, addOption(column, option))
        }
        if (edits.length > 0) await changeCells(databaseId, edits)
        if (added.length === 0 || !onCreate) return
        const created = await onCreate(added, after)
        added.forEach(({ links }, index) =>
          links.forEach(([column, value]) =>
            setCell(databaseId, created[index], column, value)
          )
        )
      })
      toastUndo(done(off), { id, description: skipped || undefined })
    } catch (error) {
      toast.error(errorMessage(error), { id })
    } finally {
      busy.current = false
    }
  }

  const clear = (area: Box, verb: string) => {
    const edits = clearCells(pick(rows, area.rows), pick(columns, area.columns))
    void run((off) => `${verb} ${plural(edits.length - off, "cell")}.`, {
      edits,
    })
  }

  /** Tempel mulai dari pojok kiri atas `area`, atau sebagai baris baru. */
  const paste = (source: Grid, area: Box | null, near = rows.length - 1) => {
    const grid = area
      ? tileGrid(
          source,
          area.rows.to - area.rows.from + 1,
          area.columns.to - area.columns.from + 1
        )
      : source
    if (grid.length > MAX_ROWS) {
      toast.error(
        `Paste at most ${MAX_ROWS.toLocaleString("en")} rows at once.`
      )
      return
    }
    const { to: end } = partOf(area ? area.rows.from : near)
    const top = area ? area.rows.from : end + 1
    const left = area ? area.columns.from : 0
    const plan = planPaste(
      grid,
      rows.slice(top, end + 1),
      columns.slice(left),
      lock.setup
    )
    const dropped = onCreate ? 0 : plan.rows.length
    if (dropped) plan.rows = []
    const pasted = grid.length * Math.min(grid[0].length, columns.length - left)
    void run(
      (off) => `Pasted ${plural(pasted - off, "cell")}.`,
      plan,
      dropped,
      rows[end]
    )
    const lastRow = rows[Math.min(top + grid.length - 1, end)]
    const lastColumn =
      columns[Math.min(left + grid[0].length, columns.length) - 1]
    if (area && lastRow) {
      setRange({
        anchor: { row: rows[top].page.id, column: columns[left].id },
        head: { row: lastRow.page.id, column: lastColumn.id },
      })
    }
  }

  /** Isi baris di antara blok ini dan baris `to`. */
  const fill = (area: Box, to: number) => {
    const down = to > area.rows.to
    if (!down && to >= area.rows.from) return
    const source = pick(rows, area.rows)
    const targets = down
      ? rows.slice(area.rows.to + 1, to + 1)
      : rows.slice(to, area.rows.from).reverse()
    const edits = fillCells(
      down ? source : source.reverse(),
      targets,
      pick(columns, area.columns)
    )
    void run((off) => `Filled ${plural(edits.length - off, "cell")}.`, {
      edits,
    })
    setRange({
      anchor: {
        row: rows[Math.min(area.rows.from, to)].page.id,
        column: columns[area.columns.from].id,
      },
      head: {
        row: rows[Math.max(area.rows.to, to)].page.id,
        column: columns[area.columns.to].id,
      },
    })
  }

  /** Kolom pertama bloknya diulang ke kanan. */
  const fillRight = ({ rows: tall, columns: wide }: Box) => {
    const picked = pick(rows, tall)
    const targets = pick(columns, { from: wide.from + 1, to: wide.to })
    // Lewat tulisannya, karena jenis kolomnya bisa berbeda.
    const plan = planPaste(
      copyCells(picked, [columns[wide.from]]).map(([text]) =>
        targets.map(() => text)
      ),
      picked,
      targets,
      lock.setup
    )
    const count = plan.edits.length
    void run((off) => `Filled ${plural(count - off, "cell")}.`, plan)
  }

  // ── Papan klip ─────────────────────────────────────────────────────────────
  // Didengarkan di dokumen: tanpa tulisan yang disorot, browser mengirim
  // peristiwanya ke tempat lain, bukan ke sel yang sedang fokus.

  const onClipboard = useEffectEvent((event: ClipboardEvent) => {
    const focused = document.activeElement
    const data = event.clipboardData
    if (!data || !focused || !body.current?.contains(focused)) return
    if (event.defaultPrevented) return
    const handled = () => {
      event.preventDefault()
      event.stopPropagation()
    }
    const spot = spotOf(focused)
    const area = many ? box : spot && boxOf({ anchor: spot, head: spot })

    if (event.type === "paste") {
      const text = data.getData("text/plain")
      if (!text) return
      const grid = parseGrid(text)
      if (isTyping(focused)) {
        // Di kotak isian, hanya salinan tabel yang mengisi beberapa sel.
        const table =
          text.includes("\t") || data.getData("text/html").includes("<table")
        if (!table) return
        if (grid.length === 1 && grid[0].length === 1) {
          // Sel yang isinya beberapa baris disalin di antara tanda kutip.
          if (grid[0][0] === text) return
          handled()
          document.execCommand("insertText", false, grid[0][0])
          return
        }
        focused.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        )
      } else if (!focused.matches("[data-cell]")) return
      handled()
      if (area) paste(grid, area)
      else if (focused.matches("[data-new-row]")) {
        const above = focused.closest("tbody")?.querySelectorAll("tr[data-row]")
        const near = spotOf(
          [...(above ?? [])].at(-1)?.querySelector("td[data-column]")
        )
        paste(grid, null, near ? rowIndex(near.row) : undefined)
      }
      return
    }

    if (isTyping(focused) || !area) return
    // Tulisan yang sedang disorot disalin apa adanya.
    if (!many && !document.getSelection()?.isCollapsed) return
    handled()
    const grid = copyCells(pick(rows, area.rows), pick(columns, area.columns))
    data.setData("text/plain", gridText(grid))
    data.setData("text/html", gridHtml(grid))
    if (event.type === "cut") clear(area, "Cut")
  })
  useEffect(() => {
    const types = ["copy", "cut", "paste"] as const
    const listen = (event: ClipboardEvent) => onClipboard(event)
    types.forEach((type) => document.addEventListener(type, listen, true))
    return () =>
      types.forEach((type) => document.removeEventListener(type, listen, true))
  }, [])

  // Klik di luar tabel melepas pilihannya.
  const selecting = range !== null
  useEffect(() => {
    if (!selecting) return
    const release = (event: PointerEvent) => {
      const target = event.target as Element
      // Shift+klik di judul kolom lain memperluas pilihannya, dan menunya
      // tidak melepasnya.
      const kept = target.closest("tbody, th[data-column]")
      if (kept && body.current?.contains(kept)) return
      setRange(null)
    }
    document.addEventListener("pointerdown", release)
    return () => document.removeEventListener("pointerdown", release)
  }, [selecting, body])

  // ── Mouse dan papan ketik ──────────────────────────────────────────────────

  /** Ikuti mouse sampai dilepas. `move` mendapat sel yang ditunjuk. */
  const track = (
    start: Spot,
    move: (spot: Spot) => void,
    end: () => boolean
  ) => {
    const part = partOf(rowIndex(start.row))
    const onMove = (event: PointerEvent) => {
      const element = document.elementFromPoint(event.clientX, event.clientY)
      if (!element || !body.current?.contains(element)) return
      const spot = spotOf(element)
      const index = spot ? rowIndex(spot.row) : -1
      if (spot && index >= part.from && index <= part.to) move(spot)
    }
    const stop = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", stop)
      if (!end()) return
      // Melepas mouse di atas sebuah sel bukan berarti membukanya.
      const block = (event: MouseEvent) => {
        event.preventDefault()
        event.stopPropagation()
      }
      window.addEventListener("click", block, true)
      setTimeout(() => window.removeEventListener("click", block, true), 50)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", stop)
    window.addEventListener("pointercancel", stop)
  }
  const reveal = (spot: Spot) =>
    cellAt(spot)?.scrollIntoView({ block: "nearest", inline: "nearest" })

  const extending = useRef(false)
  /** Mouse baru saja memilih sel ini, jadi kliknya belum membukanya. */
  const selectOnly = useRef(false)
  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    const target = event.target as Element
    extending.current = false
    selectOnly.current = false
    if (event.button !== 0 || event.pointerType === "touch") return
    if (!event.currentTarget.contains(target) || isTyping(target)) return
    const spot = spotOf(target)
    if (!spot) return

    if (target.closest("[data-fill]") && box) {
      extending.current = true
      let to = box.rows.to
      track(
        spot,
        (next) => {
          const index = rowIndex(next.row)
          if (index < 0 || index === to) return
          to = index
          setFillTo(index)
          reveal(next)
        },
        () => {
          setFillTo(null)
          fill(box, to)
          return true
        }
      )
      return
    }

    // Tombol lain di dalam sel, misalnya untuk membuka barisnya.
    if (target.closest("a, button") && !target.closest("[data-cell]")) return
    const focused = document.activeElement
    selectOnly.current =
      many || !focused?.matches("[data-cell]") || !same(spotOf(focused), spot)
    const anchor = event.shiftKey && range ? range.anchor : spot
    let head = spot
    let dragged = false
    if (event.shiftKey && range) {
      extending.current = true
      dragged = true
      setRange({ anchor, head })
    }
    track(
      spot,
      (next) => {
        if (same(next, head)) return
        head = next
        dragged = true
        document.getSelection()?.removeAllRanges()
        setRange({ anchor, head })
        reveal(next)
      },
      () => {
        if (dragged) focusCell(anchor)
        return dragged
      }
    )
  }
  /**
   * Klik di judul kolom, di tabel yang baris pertamanya ke `first`. False bila
   * tidak ada baris yang bisa dipilih.
   */
  const selectColumn = (id: string, extend: boolean, first = 0): boolean => {
    if (!rows[first]) return false
    const start = extend && range ? range.anchor.column : id
    const anchor = { row: rows[first].page.id, column: start }
    const head = { row: rows[partOf(first).to].page.id, column: id }
    setRange({ anchor, head, whole: true })
    // Salin, tempel, dan Delete bekerja dari sel yang sedang fokus.
    focusCell(anchor)
    return true
  }

  /** Fokusnya tetap di sel awal selama bloknya diperluas. */
  const onMouseDown = (event: React.MouseEvent) => {
    // Klik kanan di dalam blok membuka menu untuk seluruh bloknya.
    const kept =
      event.button === 2 && many && inside(spotOf(event.target as Element))
    if (extending.current || kept) event.preventDefault()
  }

  /** Pilihan di menu klik kanan sebuah sel. */
  const actionsAt = (spot: Spot): CellActions | undefined => {
    const area =
      many && inside(spot) ? box : boxOf({ anchor: spot, head: spot })
    if (!area) return
    const picked = [pick(rows, area.rows), pick(columns, area.columns)] as const
    return {
      count: picked[0].length * picked[1].length,
      copy: () => void writeGrid(copyCells(...picked)),
      clear:
        locked || clearCells(...picked).length === 0
          ? undefined
          : () => clear(area, "Cleared"),
    }
  }

  /**
   * Klik pertama hanya memilih selnya; klik berikutnya membukanya, jadi klik
   * dua kali langsung mengubah isinya. Centang, bintang, dan tombol tidak
   * punya isian untuk dibuka, jadi tetap sekali klik. Di layar sentuh, sekali
   * ketuk langsung membukanya.
   */
  const onClickCapture = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as Element
    const cell = target.closest<HTMLElement>("button[data-cell]")
    const spot = cell && spotOf(cell)
    if (!cell || !spot || !event.currentTarget.contains(cell)) return
    if (cell.matches("[role=checkbox], [data-press]")) return
    if (cell.getAttribute("aria-expanded") === "true") return keepOpened(event)
    if (!selectOnly.current) return
    selectOnly.current = false
    event.preventDefault()
    event.stopPropagation()
    cell.focus({ preventScroll: true })
    setRange({ anchor: spot, head: spot })
  }

  const onFocus = (event: React.FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.target)) return
    const spot = spotOf(event.target)
    if (!spot) return setRange(null)
    setRange((current) =>
      same(current?.anchor ?? null, spot)
        ? current
        : { anchor: spot, head: spot }
    )
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as Element
    if (event.defaultPrevented || event.nativeEvent.isComposing) return
    if (!event.currentTarget.contains(target)) return
    if (!target.matches("[data-cell]") || !box || !range || event.altKey) return
    const { key, shiftKey } = event
    const act = (action: () => void) => {
      event.preventDefault()
      action()
    }
    if (event.ctrlKey || event.metaKey) {
      if (shiftKey) return
      const letter = key.toLowerCase()
      if (letter === "a") {
        const corner = (row: Row, column: Column) => ({
          row: row.page.id,
          column: column.id,
        })
        const { to } = partOf(box.rows.from)
        act(() =>
          setRange({
            anchor: range.anchor,
            head: corner(rows[to], columns.at(-1)!),
          })
        )
      } else if (letter === "d") {
        // Baris teratas blok diulang ke bawah, seperti di Excel.
        act(() => {
          const { from, to } = box.rows
          if (from < to) fill({ ...box, rows: { from, to: from } }, to)
        })
      } else if (letter === "r" && box.columns.from < box.columns.to) {
        // Dengan satu kolom, tombolnya tetap memuat ulang halaman.
        act(() => fillRight(box))
      } else if (key === "Enter") act(() => onOpen(range.head.row))
      return
    }
    if (key === "Delete" || key === "Backspace") {
      act(() => clear(box, "Cleared"))
    } else if (key === "Escape" && many) {
      act(() => setRange({ anchor: range.anchor, head: range.anchor }))
    } else if (shiftKey && STEPS[key]) {
      const [down, right] = STEPS[key]
      const at = rowIndex(range.head.row)
      const { from, to } = partOf(at)
      const row =
        at + down < from || at + down > to ? undefined : rows[at + down]
      const column = columns[columnIndex(range.head.column) + right]
      act(() => {
        if (!row || !column) return
        const head = { row: row.page.id, column: column.id }
        setRange({ anchor: range.anchor, head })
        reveal(head)
      })
    } else if (many && STEPS[key]) {
      // Panah biasa berangkat lagi dari sel awalnya.
      setRange({ anchor: range.anchor, head: range.anchor })
    }
  }

  return {
    pickOf,
    selectColumn,
    /** Seluruh kolom ini sedang dipilih. */
    isColumnPicked: (index: number, first = 0) =>
      range?.whole === true &&
      box !== null &&
      box.rows.from === first &&
      box.columns.from <= index &&
      index <= box.columns.to,
    actionsAt,
    /** Isi blok yang dipilih, bila lebih dari satu sel. */
    picked: many
      ? { rows: pick(rows, box.rows), columns: pick(columns, box.columns) }
      : null,
    /** Lebih dari satu sel terpilih, jadi tulisannya tidak ikut tersorot. */
    many: many || fillTo !== null,
    handlers: { onPointerDown, onMouseDown, onClickCapture, onFocus },
    onKeyDown,
  }
}
