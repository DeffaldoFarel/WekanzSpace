import { updateDatabase } from "@/lib/databases"
import {
  LOAD_LIMITS,
  loadLimit,
  type OpenIn,
  changeView,
  type CardSettings,
  type Column,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { Toggle } from "./menu-parts"
import { LayoutChoice } from "./view-controls"

const SIZES: [NonNullable<CardSettings["size"]>, string][] = [
  ["small", "Small"],
  ["medium", "Medium"],
  ["large", "Large"],
]

const OPEN_IN: [OpenIn, string][] = [
  ["side", "Side peek"],
  ["center", "Center peek"],
  ["full", "Full page"],
]

/** Bagaimana kartu galeri ditampilkan. */
export function GalleryPanel({
  databaseId,
  view,
  columns,
}: {
  databaseId: string
  view: View
  columns: Column[]
}) {
  const cards = view.cards ?? {}
  const update = (patch: CardSettings) =>
    updateDatabase(
      databaseId,
      changeView(view.id, (current) => ({
        cards: { ...current.cards, ...patch },
      }))
    )
  const updateView = (patch: Partial<View>) =>
    updateDatabase(
      databaseId,
      changeView(view.id, () => patch)
    )
  const files = columns.filter((c) => c.type === "file")
  const preview = previewSource(cards, columns)
  return (
    <>
      <LayoutChoice
        label="Card preview"
        value={preview}
        options={[
          ["cover", "Page cover"],
          ["content", "Page content"],
          ...files.map((c): [string, string] => [c.id, c.name || "Untitled"]),
          ["none", "None"],
        ]}
        onChange={(value) => update({ preview: value })}
      />
      <LayoutChoice
        label="Card size"
        value={cards.size ?? "medium"}
        options={SIZES}
        onChange={(size) => update({ size: size as CardSettings["size"] })}
      />
      {preview !== "none" && (
        <Toggle
          label="Fit image"
          checked={cards.fit ?? false}
          onChange={(fit) => update({ fit })}
        />
      )}
      <Toggle
        label="Show page icon"
        checked={!cards.noIcon}
        onChange={(show) => update({ noIcon: !show })}
      />
      <Toggle
        label="Wrap all text"
        checked={cards.wrap ?? false}
        onChange={(wrap) => update({ wrap })}
      />
      <LayoutChoice
        label="Open pages in"
        value={view.openIn ?? "side"}
        options={OPEN_IN}
        onChange={(value) => updateView({ openIn: value as OpenIn })}
      />
      <LayoutChoice
        label="Load limit"
        value={String(loadLimit(view))}
        options={LOAD_LIMITS.map((n) => [String(n), `${n} cards`])}
        onChange={(value) => updateView({ limit: Number(value) })}
      />
      <div role="group" aria-label="Card layout" className="mt-1">
        <p className="pb-1.5 text-muted-foreground">Card layout</p>
        <div className="grid grid-cols-2 gap-2">
          <Layout
            label="Compact"
            active={cards.compact ?? true}
            rows={["w-4 w-6 w-5", "w-7 w-4"]}
            onClick={() => update({ compact: true })}
          />
          <Layout
            label="List"
            active={cards.compact === false}
            rows={["w-10", "w-6", "w-8"]}
            onClick={() => update({ compact: false })}
          />
        </div>
      </div>
    </>
  )
}

/** Kolom yang sudah dihapus kembali ke sampul halamannya. */
export const previewSource = (
  { preview = "cover" }: CardSettings,
  columns: Column[]
) =>
  preview === "content" ||
  preview === "none" ||
  columns.some((c) => c.id === preview && c.type === "file")
    ? preview
    : "cover"

const Layout = ({
  label,
  active,
  rows,
  onClick,
}: {
  label: string
  active: boolean
  rows: string[]
  onClick: () => void
}) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={cn(
      "flex flex-col gap-1.5 border p-1.5 text-center outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring",
      active ? "border-ring bg-muted" : "text-muted-foreground"
    )}
  >
    <span aria-hidden className="flex h-14 flex-col border bg-background">
      <span className="h-5 border-b bg-muted" />
      <span className="flex flex-1 flex-col justify-center gap-1 px-1.5">
        {rows.map((row) => (
          <span key={row} className="flex gap-1">
            {row.split(" ").map((width, index) => (
              <span
                key={index}
                className={cn("h-0.5 bg-muted-foreground/60", width)}
              />
            ))}
          </span>
        ))}
      </span>
    </span>
    {label}
  </button>
)
