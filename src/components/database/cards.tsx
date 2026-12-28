import { useState } from "react"
import { PlusIcon, SquareCheckIcon } from "lucide-react"
import { toastUndo } from "@/components/undo-toast"
import { asOne } from "@/lib/undo"
import { Input } from "@/components/ui/input"
import { IconView } from "@/components/page-icon"
import { trashRow as moveToTrash } from "@/lib/databases"
import { nameOf, type Page } from "@/lib/page-tree"
import {
  formatValue,
  getValue,
  isChoice,
  selectedOptions,
  valueType,
  type Column,
  type Row,
} from "@/lib/table"
import { cn, plural } from "@/lib/utils"
import { OptionTag } from "./option-tag"
import { useTableLock } from "./table-lock"

export async function trashRow(page: Page, kind = "Row") {
  if (await moveToTrash(page.id)) toastUndo(`${kind} moved to Trash.`)
}

/** Banyak baris sekaligus, dengan satu tombol untuk mengembalikan semuanya. */
export async function trashRows(pages: Page[]) {
  const trashed = await asOne(() =>
    inTurns(pages, (page) => moveToTrash(page.id))
  )
  if (trashed.length === 0) return
  toastUndo(`${plural(trashed.length, "row")} moved to Trash.`)
}

/** Berhenti di kegagalan pertama. Mengembalikan yang berhasil. */
export async function inTurns(
  pages: Page[],
  change: (page: Page) => Promise<boolean>
): Promise<Page[]> {
  const done: Page[] = []
  for (let i = 0; i < pages.length; i += 20) {
    const part = pages.slice(i, i + 20)
    const results = await Promise.all(part.map(change))
    done.push(...part.filter((_, index) => results[index]))
    if (results.includes(false)) break
  }
  return done
}

/** Tombol di bawah baris terakhir. */
export const AddRowButton = ({
  className,
  ...props
}: React.ComponentProps<"button">) => (
  <button
    type="button"
    className={cn(
      "flex h-9 w-full items-center gap-1.5 px-2 text-sm text-muted-foreground outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
      className
    )}
    {...props}
  >
    <PlusIcon className="size-4" /> New row
  </button>
)

export const rowName = (row: Row) => nameOf(row.page)

/** Nama baris yang ditampilkan, dengan ikonnya bila ada. */
export const RowTitle = ({ row }: { row: Row }) => (
  <>
    {row.page.icon && (
      <span aria-hidden>
        <IconView icon={row.page.icon} />{" "}
      </span>
    )}
    {rowName(row)}
  </>
)

/** Isi kolom yang terisi: di bawah judul kartu, atau berderet di sampingnya. */
export function CardValues({
  row,
  columns,
  inline = false,
  compact = false,
  wrap = false,
}: {
  row: Row
  columns: Column[]
  inline?: boolean
  /** Berderet di bawah judul, bukan bertumpuk. */
  compact?: boolean
  /** Isi yang panjang tidak dipotong. */
  wrap?: boolean
}) {
  const text = wrap ? "whitespace-pre-wrap wrap-anywhere" : "truncate"
  const filled = columns
    .map((column) => ({ column, value: getValue(row, column) }))
    .filter(
      ({ column, value }) =>
        value !== null &&
        value !== false &&
        // Tanpa nama dari kolom lain, judulnya sudah tertulis di atasnya.
        (column.type !== "title" || row.page.shown)
    )
  if (filled.length === 0) return null
  return (
    <dl
      className={cn(
        "flex text-xs text-muted-foreground",
        inline
          ? // Di ponsel selalu di bawah namanya, supaya barisnya seragam.
            "min-w-0 flex-wrap items-center gap-x-3 gap-y-1 max-sm:basis-full sm:justify-end"
          : compact
            ? "mt-1.5 flex-wrap items-center gap-x-2.5 gap-y-1"
            : "mt-1.5 flex-col items-start gap-1"
      )}
    >
      {filled.map(({ column, value }) => (
        <div key={column.id} data-tip={column.name} className="flex max-w-full">
          <dt className="sr-only">{column.name}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-1">
            {isChoice(valueType(column)) ? (
              selectedOptions(column, value).map((option) => (
                <OptionTag
                  key={option.id}
                  option={option}
                  className="text-xs"
                />
              ))
            ) : valueType(column) === "checkbox" ? (
              <>
                <SquareCheckIcon className="size-3.5 shrink-0" />
                <span className={text}>{column.name}</span>
              </>
            ) : (
              <span className={text}>{formatValue(column, value)}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Tombol yang berubah menjadi kotak isian; Enter menambah lalu siap lagi.
 * Tidak ada di tabel yang barisnya dikunci.
 */
export function QuickAdd({
  label,
  children,
  className,
  inputClassName,
  onAdd,
}: {
  label: string
  children: React.ReactNode
  className?: string
  inputClassName?: string
  /** Mengembalikan false bila gagal, supaya ketikannya dikembalikan. */
  onAdd: (title: string) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const lock = useTableLock()

  const submit = async () => {
    const name = title.trim()
    if (!name) return
    setTitle("")
    if (await onAdd(name)) return
    setTitle((current) => current || name)
    setOpen(true)
  }

  if (lock.rows) return null
  if (!open) {
    return (
      <button
        type="button"
        aria-label={label}
        data-tip={label}
        onClick={() => setOpen(true)}
        className={cn(
          "flex items-center gap-1 text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset",
          className
        )}
      >
        {children}
      </button>
    )
  }
  return (
    <Input
      autoFocus
      aria-label={label}
      placeholder="Name, then Enter"
      maxLength={500}
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      onBlur={() => {
        setOpen(false)
        void submit()
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") {
          event.preventDefault()
          void submit()
        } else if (event.key === "Escape") {
          event.preventDefault()
          setTitle("")
          setOpen(false)
        }
      }}
      className={inputClassName}
    />
  )
}
