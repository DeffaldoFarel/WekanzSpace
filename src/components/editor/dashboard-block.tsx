import { useState } from "react"
import { createReactBlockSpec } from "@blocknote/react"
import { Link } from "@tanstack/react-router"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  EllipsisIcon,
  Maximize2Icon,
  Minimize2Icon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import { DatabaseView } from "@/components/database/database-view"
import { viewTypes } from "@/components/database/view-types"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { DASHBOARD } from "@/lib/blocks"
import { moveCard, parseCards, type Card } from "@/lib/dashboard"
import {
  updateDatabase,
  useDatabases,
  useTables,
  type Database,
} from "@/lib/databases"
import { isInTrash } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import {
  addView,
  newId,
  newView,
  type ChartSettings,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { Note } from "./database-block"
import { useEditable } from "./use-editable"

function Dashboard({
  cards,
  editable,
  onChange,
}: {
  cards: Card[]
  editable: boolean
  onChange: (cards: Card[]) => void
}) {
  return (
    <div className="@container w-full min-w-0 text-sm">
      {cards.length > 0 && (
        <ul className="grid gap-3 @xl:grid-cols-2">
          {cards.map((card, index) => (
            <li
              key={card.id}
              className={cn(
                "flex min-w-0 flex-col border",
                card.wide && "@xl:col-span-2"
              )}
            >
              <CardBody card={card} editable={editable}>
                {editable && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Menu kartu ${index + 1}`}
                        />
                      }
                    >
                      <EllipsisIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem
                        onClick={() =>
                          onChange(
                            cards.map((c) =>
                              c.id === card.id ? { ...c, wide: !c.wide } : c
                            )
                          )
                        }
                      >
                        {card.wide ? <Minimize2Icon /> : <Maximize2Icon />}
                        {card.wide ? "Setengah lebar" : "Lebar penuh"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === 0}
                        onClick={() => onChange(moveCard(cards, card.id, -1))}
                      >
                        <ArrowLeftIcon /> Geser ke depan
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === cards.length - 1}
                        onClick={() => onChange(moveCard(cards, card.id, 1))}
                      >
                        <ArrowRightIcon /> Geser ke belakang
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          onChange(cards.filter((c) => c.id !== card.id))
                        }
                      >
                        <Trash2Icon /> Hapus kartu
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </CardBody>
            </li>
          ))}
        </ul>
      )}
      {editable ? (
        <AddCard
          first={cards.length === 0}
          onAdd={(card) => onChange([...cards, card])}
        />
      ) : (
        cards.length === 0 && <Note>Ringkasan ini masih kosong.</Note>
      )}
    </div>
  )
}

function CardBody({
  card,
  editable,
  children,
}: {
  card: Card
  editable: boolean
  children: React.ReactNode
}) {
  const pages = usePages().data ?? []
  const databases = useDatabases().data
  if (!databases) return null
  const database = databases.find((d) => d.id === card.table)
  const page = pages.find((p) => p.id === card.table)
  const view = database?.views.find((v) => v.id === card.view)
  const problem =
    !database || !page
      ? "Tabel ini sudah dihapus."
      : isInTrash(pages, page.id)
        ? `Tabel “${page.title || "Tanpa judul"}” ada di sampah.`
        : !view
          ? "Tampilan ini sudah dihapus dari tabelnya."
          : null
  return (
    <>
      <div className="flex items-center gap-1 px-3 pt-2">
        {page && (
          <Link
            to="/p/$pageId"
            params={{ pageId: page.id }}
            draggable={false}
            title="Buka tabelnya"
            className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            <PageIcon page={page} />
            <span className="truncate">
              {page.title || "Tanpa judul"}
              {/* Grafik sudah menuliskan judulnya sendiri. */}
              {view && view.type !== "chart" && ` · ${view.name}`}
            </span>
          </Link>
        )}
        <span className="ml-auto">{children}</span>
      </div>
      {problem ? (
        <p className="px-3 pt-1 pb-3 text-muted-foreground">{problem}</p>
      ) : (
        <DatabaseView
          bare
          database={database!}
          pages={pages}
          editable={editable}
          viewId={card.view}
          onSelectView={() => {}}
          // Ruang di kiri untuk gagang baris, yang berada di luar tabelnya.
          className={cn(
            "max-h-112 min-w-0 overflow-auto px-3 pb-2",
            view!.type !== "chart" && "pt-2 pl-6"
          )}
        />
      )}
    </>
  )
}

const NEW_CHARTS: Record<ChartSettings["kind"], string> = {
  bar: "Grafik batang",
  line: "Grafik garis",
  pie: "Grafik lingkaran",
  number: "Angka",
}
const NEW = "baru:"

/** Buat tampilan grafik di tabelnya, supaya juga bisa dibuka dari sana. */
function createChart(database: Database, kind: ChartSettings["kind"]): View {
  const view: View = {
    ...newView("chart", database, NEW_CHARTS[kind]),
    chart: { kind, interval: "month", calculation: "count" },
  }
  updateDatabase(database.id, addView(view))
  return view
}

function AddCard({
  first,
  onAdd,
}: {
  first: boolean
  onAdd: (card: Card) => void
}) {
  const tables = useTables()
  const databases = useDatabases().data ?? []
  const available = tables.available()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState("")
  const [choice, setChoice] = useState(`${NEW}bar`)
  const table = available.includes(chosen) ? chosen : (available[0] ?? "")
  const database = databases.find((d) => d.id === table)

  const add = () => {
    if (!database) return
    const kind = choice.startsWith(NEW)
      ? (choice.slice(NEW.length) as ChartSettings["kind"])
      : null
    const view = kind ? createChart(database, kind).id : choice
    onAdd({
      id: newId(),
      table,
      view,
      // Tabel dan linimasa sempit sulit dibaca.
      ...(!kind &&
        database.views.find((v) => v.id === view)?.type !== "chart" && {
          wide: true,
        }),
    })
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant={first ? "outline" : "ghost"}
            size="sm"
            className={cn(
              first
                ? "h-16 w-full border-dashed text-muted-foreground"
                : "mt-1 font-normal text-muted-foreground"
            )}
          />
        }
      >
        <PlusIcon /> Tambah kartu
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2.5">
        {available.length === 0 ? (
          <p className="text-muted-foreground">
            Belum ada tabel. Buat dulu dengan mengetik “/tabel” di sebuah
            halaman.
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Dari tabel</span>
              <NativeSelect
                size="sm"
                className="w-full"
                value={table}
                onChange={(event) => {
                  setChosen(event.target.value)
                  setChoice(`${NEW}bar`)
                }}
              >
                {available.map((id) => (
                  <NativeSelectOption key={id} value={id}>
                    {tables.title(id)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Yang ditampilkan</span>
              <NativeSelect
                size="sm"
                className="w-full"
                value={choice}
                onChange={(event) => setChoice(event.target.value)}
              >
                {Object.entries(NEW_CHARTS).map(([kind, label]) => (
                  <NativeSelectOption key={kind} value={NEW + kind}>
                    {label} baru
                  </NativeSelectOption>
                ))}
                {database?.views.map((view) => (
                  <NativeSelectOption key={view.id} value={view.id}>
                    Tampilan “{view.name || viewTypes[view.type].label}”
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <Button size="sm" className="w-fit" onClick={add}>
              Tambahkan
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

export const dashboardBlock = createReactBlockSpec(
  {
    type: DASHBOARD,
    propSchema: { cards: { default: "" } },
    content: "none",
  },
  {
    // Ketikan dan klik di dalam kartu bukan urusan editor.
    meta: { selectable: false },
    render: function DashboardBlock({ block, editor }) {
      return (
        <div
          contentEditable={false}
          className="dashboard-block w-full min-w-0 py-1"
        >
          <Dashboard
            cards={parseCards(block.props.cards)}
            editable={useEditable(editor)}
            onChange={(cards) =>
              editor.updateBlock(block, {
                props: { cards: JSON.stringify(cards) },
              })
            }
          />
        </div>
      )
    },
    toExternalHTML: () => null,
  }
)
