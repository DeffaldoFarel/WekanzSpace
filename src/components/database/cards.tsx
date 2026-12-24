import { useState } from "react"
import { SquareCheckIcon } from "lucide-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { restorePage, trashPage } from "@/lib/pages"
import type { Page } from "@/lib/page-tree"
import { formatValue, getValue, type Column, type Row } from "@/lib/table"
import { cn } from "@/lib/utils"
import { OptionTag } from "./cells"

export async function trashRow(page: Page) {
  if (!(await trashPage(page.id))) return
  toast("Baris dipindahkan ke sampah.", {
    action: { label: "Urungkan", onClick: () => void restorePage(page) },
  })
}

export const rowName = (row: Row) => row.page.title || "Tanpa judul"

/** Nama baris yang ditampilkan, dengan ikonnya bila ada. */
export const RowTitle = ({ row }: { row: Row }) => (
  <>
    {row.page.icon && <span aria-hidden>{row.page.icon} </span>}
    {rowName(row)}
  </>
)

/** Isi kolom yang terisi, di bawah judul kartu. */
export function CardValues({ row, columns }: { row: Row; columns: Column[] }) {
  const filled = columns
    .map((column) => ({ column, value: getValue(row, column) }))
    .filter(({ value }) => value !== null && value !== false)
  if (filled.length === 0) return null
  return (
    <dl className="mt-1.5 flex flex-col items-start gap-1 text-xs text-muted-foreground">
      {filled.map(({ column, value }) => (
        <div key={column.id} title={column.name} className="flex max-w-full">
          <dt className="sr-only">{column.name}</dt>
          <dd className="flex min-w-0 items-center gap-1">
            {column.type === "select" ? (
              <OptionTag
                option={column.options!.find((o) => o.id === value)!}
              />
            ) : column.type === "checkbox" ? (
              <>
                <SquareCheckIcon className="size-3.5 shrink-0" />
                <span className="truncate">{column.name}</span>
              </>
            ) : (
              <span className="truncate">{formatValue(column, value)}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Tombol yang berubah menjadi kotak isian; Enter menambah lalu siap lagi. */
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

  const submit = async () => {
    const name = title.trim()
    if (!name) return
    setTitle("")
    if (await onAdd(name)) return
    setTitle((current) => current || name)
    setOpen(true)
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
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
      placeholder="Nama, lalu Enter"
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
