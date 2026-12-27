import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Option, Select } from "@/components/select"
import { Input } from "@/components/ui/input"
import { toastUndo } from "@/components/undo-toast"
import { errorMessage } from "@/lib/baseforge"
import { changeCells } from "@/lib/databases"
import { findCells, searchable } from "@/lib/find-replace"
import type { Column, Row } from "@/lib/table"
import { asOne } from "@/lib/undo"
import { plural } from "@/lib/utils"
import { rowName } from "./cards"
import { Actions, Field, Heading } from "./dialog-parts"
import { FormDialog } from "./form-dialog"
import { Toggle } from "./menu-parts"

/** Contoh yang ditampilkan sebelum diganti. */
const SAMPLES = 20

const matches = (count: number) => `${count} match${count === 1 ? "" : "es"}`

type Props = {
  databaseId: string
  columns: Column[]
  /** Yang sedang tampil; baris lain tidak ikut diubah. */
  rows: Row[]
  onClose: () => void
}

export const FindDialog = ({ open, ...props }: Props & { open: boolean }) => (
  <FormDialog open={open} onClose={props.onClose} className="sm:max-w-lg">
    <FindForm {...props} />
  </FormDialog>
)

function FindForm({ databaseId, columns, rows, onClose }: Props) {
  const [find, setFind] = useState("")
  const [replacement, setReplacement] = useState("")
  const [column, setColumn] = useState("")
  const [matchCase, setMatchCase] = useState(false)
  const [busy, setBusy] = useState(false)
  const choices = searchable(columns)
  const { cells, count } = useMemo(
    () =>
      findCells(
        rows,
        column ? columns.filter((c) => c.id === column) : columns,
        find,
        replacement,
        matchCase
      ),
    [rows, columns, column, find, replacement, matchCase]
  )
  const names = useMemo(
    () => new Map(rows.map((row) => [row.page.id, rowName(row)])),
    [rows]
  )

  const replace = async () => {
    setBusy(true)
    try {
      await asOne(() =>
        changeCells(
          databaseId,
          cells.filter((cell) => cell.value !== cell.before)
        )
      )
      toastUndo(
        `Replaced ${matches(count)} in ${plural(cells.length, "cell")}.`
      )
      onClose()
    } catch (error) {
      toast.error(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        if (count > 0 && !busy) void replace()
      }}
    >
      <Heading title="Find and replace">
        Looks in the {plural(rows.length, "row")} of this view, in the columns
        you type in.
      </Heading>
      <Field label="Find">
        <Input
          autoFocus
          value={find}
          maxLength={500}
          onChange={(event) => setFind(event.target.value)}
        />
      </Field>
      <Field label="Replace with">
        <Input
          value={replacement}
          maxLength={500}
          placeholder="Nothing, so the text is removed"
          onChange={(event) => setReplacement(event.target.value)}
        />
      </Field>
      <Field label="Look in">
        <Select aria-label="Look in" value={column} onChange={setColumn}>
          <Option value="">All text columns</Option>
          {choices.map((choice) => (
            <Option key={choice.id} value={choice.id}>
              {choice.name || "Untitled"}
            </Option>
          ))}
        </Select>
      </Field>
      <Toggle
        label="Match upper and lower case"
        checked={matchCase}
        onChange={setMatchCase}
      />
      <p role="status" className="text-sm text-muted-foreground">
        {find === ""
          ? "Type the text to look for."
          : count === 0
            ? "No matches."
            : `${matches(count)} in ${plural(cells.length, "cell")}`}
      </p>
      {cells.length > 0 && (
        <ul
          aria-label="Matches"
          className="flex flex-col divide-y border text-sm"
        >
          {cells.slice(0, SAMPLES).map((cell) => (
            <li key={`${cell.row}-${cell.column.id}`} className="px-2 py-1.5">
              <p className="truncate text-xs text-muted-foreground">
                {names.get(cell.row)} · {cell.column.name || "Untitled"}
              </p>
              <p className="line-clamp-2 wrap-anywhere text-muted-foreground line-through">
                {cell.before}
              </p>
              <p className="line-clamp-2 wrap-anywhere">
                {cell.value || (
                  <span className="text-muted-foreground">Empty</span>
                )}
              </p>
            </li>
          ))}
          {cells.length > SAMPLES && (
            <li className="px-2 py-1.5 text-muted-foreground">
              And {plural(cells.length - SAMPLES, "more cell")}
            </li>
          )}
        </ul>
      )}
      <Actions type="submit" onClose={onClose} disabled={count === 0 || busy}>
        {busy ? "Replacing…" : "Replace all"}
      </Actions>
    </form>
  )
}
