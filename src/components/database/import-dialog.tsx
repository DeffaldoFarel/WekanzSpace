import { useMemo, useRef, useState } from "react"
import { FileUpIcon } from "lucide-react"
import { toast } from "sonner"
import { Option, OptionGroup, Select } from "@/components/select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toastUndo } from "@/components/undo-toast"
import { errorMessage } from "@/lib/baseforge"
import { typedColumns } from "@/lib/cell-blocks"
import {
  createRows,
  createTable,
  setCell,
  updateDatabase,
  useDatabases,
  useTable,
} from "@/lib/databases"
import {
  hasHeader,
  IMPORT_TYPES,
  matchColumns,
  MAX_IMPORT,
  planImport,
  type ImportType,
  type Target,
} from "@/lib/import-table"
import { askToImport, useImportPlace, type ImportPlace } from "@/lib/importing"
import { usePages } from "@/lib/pages"
import type { Sheet } from "@/lib/read-sheet"
import {
  addColumn,
  addOption,
  newView,
  TITLE_COLUMN,
  type Column,
} from "@/lib/table"
import { asOne } from "@/lib/undo"
import { cn, plural } from "@/lib/utils"
import { columnTypes } from "./column-types"
import { Actions, Field, Heading } from "./dialog-parts"
import { FormDialog } from "./form-dialog"
import { Toggle } from "./menu-parts"

/** Tabel yang belum ada: hanya nama barisnya, sisanya dari file. */
const NEW_TABLE: Column[] = [{ id: TITLE_COLUMN, name: "Name", type: "title" }]

/** Mengimpor file CSV atau Excel ke tempat yang diminta `askToImport`. */
export function ImportDialog() {
  const place = useImportPlace()
  const [busy, setBusy] = useState(false)
  const props = { busy, setBusy }
  return (
    <FormDialog
      open={place !== null}
      // Impor yang sedang berjalan tidak bisa ditinggal.
      onClose={() => !busy && askToImport(null)}
      className="sm:max-w-xl"
    >
      {place &&
        ("table" in place ? (
          <IntoTable {...props} id={place.table} />
        ) : (
          <ImportForm {...props} place={place} columns={NEW_TABLE} canAdd />
        ))}
    </FormDialog>
  )
}

type Busy = { busy: boolean; setBusy: (busy: boolean) => void }

function IntoTable({ id, ...busy }: Busy & { id: string }) {
  const { columns, readRow } = useTable(id)
  const database = useDatabases().data?.find((d) => d.id === id)
  const page = usePages().data?.find((p) => p.id === id)
  if (!readRow || !database) return <Heading title="Import CSV or Excel" />
  return (
    <ImportForm
      {...busy}
      place={{ table: id }}
      name={page?.title || "Untitled"}
      columns={columns}
      canAdd={!database.automations?.lock}
    />
  )
}

/** Isi file beserta nama dan tujuan tiap kolomnya. */
type Source = {
  file: string
  sheets: Sheet[]
  sheet: number
  header: boolean
  targets: Target[]
}

const contents = (sheet: Sheet, header: boolean) => ({
  names: sheet.grid[0].map((text, x) =>
    header && text ? text : `Column ${x + 1}`
  ),
  body: header ? sheet.grid.slice(1) : sheet.grid,
})

/** Nilai `Select` untuk sebuah tujuan, dan kebalikannya. */
const keyOf = (target: Target) =>
  target.kind === "skip"
    ? "skip"
    : target.kind === "new"
      ? `new:${target.type}`
      : `column:${target.id}`
function targetOf(key: string): Target {
  const [kind, ...rest] = key.split(":")
  if (kind === "new") return { kind, type: rest[0] as ImportType }
  if (kind === "column") return { kind, id: rest.join(":") }
  return { kind: "skip" }
}

function ImportForm({
  place,
  name,
  columns,
  canAdd,
  busy,
  setBusy,
}: Busy & {
  place: ImportPlace
  /** Nama tabel tujuannya. */
  name?: string
  columns: Column[]
  /** Boleh menambah kolom dan pilihan. */
  canAdd: boolean
}) {
  const [source, setSource] = useState<Source | null>(null)
  const [title, setTitle] = useState("")
  const [reading, setReading] = useState(false)
  const [over, setOver] = useState(false)
  const [done, setDone] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const typed = typedColumns(columns)
  const isNew = "parent" in place

  const show = (
    from: Pick<Source, "file" | "sheets">,
    sheet = 0,
    header = hasHeader(from.sheets[sheet].grid)
  ) => {
    const { names, body } = contents(from.sheets[sheet], header)
    const targets = matchColumns(names, body, columns, canAdd)
    setSource({ ...from, sheet, header, targets })
  }
  const read = async (file: File | undefined) => {
    if (!file) return
    setReading(true)
    try {
      const { readSheets } = await import("@/lib/read-sheet")
      show({ file: file.name, sheets: await readSheets(file) })
      setTitle(file.name.replace(/\.[^.]*$/, "").slice(0, 500))
    } catch (error) {
      toast.error("Couldn’t read this file.", {
        description: errorMessage(error),
      })
    } finally {
      setReading(false)
    }
  }

  const { names, body } = useMemo(
    () =>
      source
        ? contents(source.sheets[source.sheet], source.header)
        : { names: [], body: [] },
    [source]
  )
  const result = useMemo(
    () => source && planImport(body, names, source.targets, columns, !canAdd),
    [source, body, names, columns, canAdd]
  )
  const tooLong = body.length > MAX_IMPORT
  const used = source?.targets.some(({ kind }) => kind !== "skip") ?? false

  const choose = (at: number, target: Target) =>
    setSource(
      (current) =>
        current && {
          ...current,
          targets: current.targets.map((other, x) =>
            x === at
              ? target
              : // Satu kolom tabel hanya bisa diisi satu kolom file.
                other.kind === "column" &&
                  target.kind === "column" &&
                  other.id === target.id
                ? { kind: "skip" }
                : other
          ),
        }
    )

  const save = async () => {
    if (!source || !result) return
    const { columns: added, plan } = result
    const rows = plan.rows.map(({ title, values }) => ({ title, values }))
    setBusy(true)
    setDone(0)
    try {
      if ("parent" in place) {
        // Kolom namanya memakai nama kolom filenya.
        const at = source.targets.findIndex(
          (target) => target.kind === "column" && target.id === TITLE_COLUMN
        )
        const all = [
          {
            ...NEW_TABLE[0],
            ...(at >= 0 && { name: names[at].slice(0, 100) }),
          },
          ...added.map((column) => {
            const options = plan.options
              .filter((o) => o.column === column.id)
              .map((o) => o.option)
            return options.length > 0 ? { ...column, options } : column
          }),
        ]
        const id = crypto.randomUUID()
        await createTable(
          { id, title: title.trim(), parent: place.parent },
          {
            columns: all,
            views: [newView("table", { columns: [], views: [] })],
          }
        )
        // Tabelnya sudah ada, jadi ditampilkan juga bila barisnya gagal.
        place.onCreated(id)
        await createRows(id, rows, {
          onProgress: setDone,
          undoable: false,
          imported: true,
        })
        toast.success(`${plural(rows.length, "row")} imported.`)
      } else {
        const { table } = place
        await asOne(async () => {
          for (const column of added) updateDatabase(table, addColumn(column))
          for (const { column, option } of plan.options) {
            updateDatabase(table, addOption(column, option))
          }
          const ids = await createRows(table, rows, {
            onProgress: setDone,
            imported: true,
          })
          plan.rows.forEach(({ links }, index) =>
            links.forEach(([column, value]) =>
              setCell(table, ids[index], column, value)
            )
          )
        })
        toastUndo(`${plural(rows.length, "row")} imported.`)
      }
      setBusy(false)
      askToImport(null)
    } catch (error) {
      setBusy(false)
      askToImport(null)
      toastUndo("The import stopped before it was finished.", {
        description: errorMessage(error),
      })
    }
  }

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy && result && used && !tooLong) void save()
      }}
    >
      <Heading title="Import CSV or Excel">
        {isNew
          ? "The file becomes a new table on this page."
          : `Its rows are added to “${name}”. Rows already there stay as they are.`}
      </Heading>
      <input
        ref={input}
        type="file"
        aria-label="File to import"
        accept=".csv,.tsv,.txt,.xlsx,.xlsm"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void read(event.target.files?.[0])
          // File yang sama bisa dipilih lagi setelah diperbaiki.
          event.target.value = ""
        }}
      />
      <div
        className={cn(
          "flex flex-wrap items-center gap-3 border border-dashed p-3 text-sm",
          over && "border-ring bg-muted"
        )}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          if (!busy) void read(event.dataTransfer.files[0])
        }}
      >
        <Button
          type="button"
          variant="outline"
          disabled={reading || busy}
          onClick={() => input.current?.click()}
        >
          <FileUpIcon /> {source ? "Choose another file" : "Choose a file"}
        </Button>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {reading
            ? "Reading…"
            : (source?.file ?? "A .csv or .xlsx file, or drop it here")}
        </span>
      </div>
      {source && result && (
        <div className="contents" inert={busy}>
          {isNew && (
            <Field label="Table name">
              <Input
                value={title}
                maxLength={500}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
          )}
          {source.sheets.length > 1 && (
            <Field label="Sheet">
              <Select
                aria-label="Sheet"
                value={String(source.sheet)}
                onChange={(sheet) => show(source, Number(sheet))}
              >
                {source.sheets.map((sheet, index) => (
                  <Option key={index} value={String(index)}>
                    {sheet.name || `Sheet ${index + 1}`}
                  </Option>
                ))}
              </Select>
            </Field>
          )}
          <Toggle
            label="The first row has the column names"
            checked={source.header}
            onChange={(header) => show(source, source.sheet, header)}
          />
          <ul aria-label="Columns in the file" className="divide-y border">
            {source.targets.map((target, x) => (
              <li
                key={x}
                className="flex items-center gap-3 px-2.5 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate">{names[x]}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {body
                      .slice(0, 50)
                      .flatMap((row) => row[x] || [])
                      .slice(0, 3)
                      .join(", ") || "Empty"}
                  </p>
                </div>
                <Select
                  aria-label={`Import ${names[x]} as`}
                  size="sm"
                  className="w-44 shrink-0"
                  value={keyOf(target)}
                  onChange={(key) => choose(x, targetOf(key))}
                >
                  <Option value="skip">Don’t import</Option>
                  <OptionGroup label={isNew ? "Row name" : "Existing column"}>
                    {typed.map((column) => (
                      <Option key={column.id} value={`column:${column.id}`}>
                        {column.name || "Untitled"}
                      </Option>
                    ))}
                  </OptionGroup>
                  {canAdd && (
                    <OptionGroup label="New column">
                      {IMPORT_TYPES.map((type) => (
                        <Option key={type} value={`new:${type}`}>
                          {`New: ${columnTypes[type].label}`}
                        </Option>
                      ))}
                    </OptionGroup>
                  )}
                </Select>
              </li>
            ))}
          </ul>
          {result.plan.unread > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {plural(result.plan.unread, "cell")} can’t be read as the chosen
              type, so {result.plan.unread === 1 ? "it stays" : "they stay"}{" "}
              empty or incomplete.
            </p>
          )}
        </div>
      )}
      <Actions
        type="submit"
        onClose={() => !busy && askToImport(null)}
        disabled={!result || !used || body.length === 0 || tooLong || busy}
        note={
          tooLong &&
          `At most ${MAX_IMPORT.toLocaleString("en")} rows at once. Split the file first.`
        }
      >
        {busy
          ? `Importing ${done} of ${body.length}…`
          : source
            ? `Import ${plural(body.length, "row")}`
            : "Import"}
      </Actions>
    </form>
  )
}
