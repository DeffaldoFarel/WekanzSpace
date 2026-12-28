import { ChevronRightIcon, EllipsisIcon, PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { groupName, type RowGroup } from "@/lib/groups"
import { settleFold } from "@/lib/settle"
import type { Column, Row, View } from "@/lib/table"
import { cn, plural } from "@/lib/utils"
import { optionColors } from "./cell-class"
import { useGroupHead, useGroupMenu } from "./group-order"
import { OptionTag } from "./option-tag"
import { columnTotal } from "./table-footer"

/** Isi judul kelompok: pilihannya atau tulisannya, lalu jumlah barisnya. */
function GroupText({ group, plain }: { group: RowGroup; plain?: boolean }) {
  const { label, options, rows } = group
  return (
    <>
      {options.length > 0 && !plain ? (
        options.map((option) => <OptionTag key={option.id} option={option} />)
      ) : (
        <span className="truncate">{label}</span>
      )}
      <span
        className={cn(
          "text-xs font-normal tabular-nums",
          plain ? "opacity-70" : "text-muted-foreground"
        )}
      >
        {rows.length}
      </span>
    </>
  )
}

/** Judul yang melipat dan membuka kelompoknya. */
export function GroupToggle({
  group,
  open,
  plain,
  onFold,
  className,
}: {
  group: RowGroup
  open: boolean
  /** Warnanya sudah dipakai seluruh judulnya. */
  plain?: boolean
  onFold: () => void
  className?: string
}) {
  const { head, isDragging } = useGroupHead(group)
  return (
    <button
      type="button"
      {...head}
      aria-expanded={open}
      aria-label={`${groupName(group)}, ${plural(group.rows.length, "row")}`}
      onClick={({ currentTarget }) => {
        settleFold(currentTarget)
        onFold()
      }}
      className={cn(
        "flex h-full min-w-0 flex-1 items-center gap-1.5 px-1 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        !plain && "hover:bg-muted",
        isDragging && "opacity-40",
        className
      )}
    >
      <ChevronRightIcon
        className={cn(
          "size-4 shrink-0 transition-transform",
          plain ? "opacity-70" : "text-muted-foreground",
          open && "rotate-90"
        )}
      />
      <GroupText group={group} plain={plain} />
    </button>
  )
}

/** Baris baru di kelompok ini, dan menu kelompoknya. */
export function GroupButtons({
  group,
  onAdd,
  floating = false,
  className,
}: {
  group: RowGroup
  /** Kosong bila isi kolom kelompoknya tidak bisa ditentukan. */
  onAdd?: () => void
  /** Di atas ujung judulnya, supaya namanya tidak kehilangan tempat. */
  floating?: boolean
  className?: string
}) {
  const { openMenu } = useGroupMenu(group)
  const hidden =
    "opacity-0 group-hover/group:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1",
        floating &&
          "absolute right-0 bg-background opacity-0 group-hover/group:opacity-100 focus-within:opacity-100 pointer-coarse:static pointer-coarse:opacity-100"
      )}
    >
      {onAdd && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Add row to ${groupName(group)}`}
          title="Add row"
          className={cn(hidden, className)}
          onClick={onAdd}
        >
          <PlusIcon />
        </Button>
      )}
      {openMenu && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Group menu, ${groupName(group)}`}
          title="Move or sort groups"
          aria-haspopup="menu"
          // Di layar sentuh judulnya ditahan lalu digeser.
          className={cn(hidden, floating && "pointer-coarse:hidden", className)}
          onClick={({ currentTarget }) => openMenu(currentTarget)}
        >
          <EllipsisIcon />
        </Button>
      )}
    </div>
  )
}

/** Semua hitungan tampilannya, di tempat yang tidak punya kolom. */
export function GroupTotals({
  view,
  columns,
  rows,
  className,
}: {
  view: View
  columns: Column[]
  rows: Row[]
  className?: string
}) {
  const totals = columns.flatMap((column) => {
    const total = columnTotal(view, column, rows)
    return total ? [{ column, ...total }] : []
  })
  if (totals.length === 0) return null
  return (
    <dl
      className={cn(
        "flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground",
        className
      )}
    >
      {totals.map(({ column, label, text }) => (
        <div key={column.id} className="flex min-w-0 gap-1.5">
          <dt className="truncate">
            {column.name}: {label}
          </dt>
          <dd className="text-foreground tabular-nums">{text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Judul yang tidak bisa dilipat, tetapi tetap bisa digeser. */
function FixedTitle({ group, plain }: { group: RowGroup; plain: boolean }) {
  const { head, isDragging } = useGroupHead(group)
  return (
    <div
      {...head}
      className={cn(
        "flex h-full min-w-0 flex-1 items-center gap-1.5 px-2 text-sm font-medium",
        isDragging && "opacity-40"
      )}
    >
      <GroupText group={group} plain={plain} />
    </div>
  )
}

/** Judul di atas tabel sebuah kelompok, berwarna seperti pilihannya. */
export function GroupBar({
  group,
  open,
  onFold,
  onAdd,
}: {
  group: RowGroup
  open: boolean
  /** Kosong bila kelompoknya memuat beberapa bagian, jadi tidak bisa dilipat. */
  onFold?: () => void
  onAdd?: () => void
}) {
  const [option, ...others] = group.options
  const plain = option !== undefined && others.length === 0
  return (
    <div
      data-settle=""
      className={cn(
        "group/group flex h-8 min-w-0 items-center gap-1 pr-1",
        plain ? optionColors[option.color] : "bg-muted"
      )}
    >
      {onFold ? (
        <GroupToggle
          group={group}
          open={open}
          plain={plain}
          onFold={onFold}
          className="pl-2"
        />
      ) : (
        <FixedTitle group={group} plain={plain} />
      )}
      <GroupButtons
        group={group}
        onAdd={onAdd}
        className={cn(plain && "hover:bg-foreground/10")}
      />
    </div>
  )
}
