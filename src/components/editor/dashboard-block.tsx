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
import { cardAction } from "@/components/database/cell-class"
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
import { Option, Select } from "@/components/select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { DASHBOARD } from "@/lib/blocks"
import type { Control } from "@/lib/controls"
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
import { island } from "./island"
import { useControls } from "./use-controls"
import { useEditable, useUsable } from "./use-editable"

function Dashboard({
  cards,
  editable,
  usable,
  controls,
  onChange,
}: {
  cards: Card[]
  editable: boolean
  /** Isi tabelnya bisa diubah, walau susunan kartunya tidak. */
  usable: boolean
  controls: Control[]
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
                "group/card flex min-w-0 flex-col border",
                card.wide && "@xl:col-span-2"
              )}
            >
              <CardBody card={card} editable={usable} controls={controls}>
                {editable && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className={cardAction}
                          aria-label={`Card ${index + 1} menu`}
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
                        {card.wide ? "Half width" : "Full width"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === 0}
                        onClick={() => onChange(moveCard(cards, card.id, -1))}
                      >
                        <ArrowLeftIcon /> Move earlier
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === cards.length - 1}
                        onClick={() => onChange(moveCard(cards, card.id, 1))}
                      >
                        <ArrowRightIcon /> Move later
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          onChange(cards.filter((c) => c.id !== card.id))
                        }
                      >
                        <Trash2Icon /> Remove card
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
        cards.length === 0 && <Note>This dashboard is empty.</Note>
      )}
    </div>
  )
}

function CardBody({
  card,
  editable,
  controls,
  children,
}: {
  card: Card
  editable: boolean
  controls: Control[]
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
      ? "This table has been deleted."
      : isInTrash(pages, page.id)
        ? `The “${page.title || "Untitled"}” table is in the Trash.`
        : !view
          ? "This view was deleted from its table."
          : null
  return (
    <>
      <div className="flex items-center gap-1 px-3 pt-2">
        {page && (
          <Link
            to="/p/$pageId"
            params={{ pageId: page.id }}
            draggable={false}
            data-tip="Open table"
            aria-description="Open table"
            className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            <PageIcon page={page} />
            <span className="truncate">
              {page.title || "Untitled"}
              {view?.name && isNamed(view) && ` · ${view.name}`}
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
          controls={controls}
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
  bar: "Bar chart",
  line: "Line chart",
  area: "Area chart",
  pie: "Pie chart",
  scatter: "Scatter chart",
  number: "Number",
}
const NEW = "baru:"

/** Grafik sudah menuliskan yang dihitungnya, jadi nama bawaannya tidak perlu. */
const isNamed = ({ type, name }: View) =>
  type !== "chart" ||
  ![viewTypes.chart.label, ...Object.values(NEW_CHARTS)].includes(
    name.replace(/ \d+$/, "")
  )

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
  const [picked, setChoice] = useState(`${NEW}bar`)
  const table = available.includes(chosen) ? chosen : (available[0] ?? "")
  const database = databases.find((d) => d.id === table)
  // Tabel yang dikunci tidak mendapat tampilan baru.
  const locked = database?.automations?.lock !== undefined
  const choice =
    locked && picked.startsWith(NEW) ? database.views[0].id : picked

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
        <PlusIcon /> Add card
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2.5">
        {available.length === 0 ? (
          <p className="text-muted-foreground">
            No tables yet. Create one by typing “/table” on any page.
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Source table</span>
              <Select
                size="sm"
                className="w-full"
                value={table}
                onChange={(next) => {
                  setChosen(next)
                  setChoice(`${NEW}bar`)
                }}
              >
                {available.map((id) => (
                  <Option key={id} value={id}>
                    {tables.title(id)}
                  </Option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">What to show</span>
              <Select
                size="sm"
                className="w-full"
                value={choice}
                onChange={setChoice}
              >
                {!locked &&
                  Object.entries(NEW_CHARTS).map(([kind, label]) => (
                    <Option key={kind} value={NEW + kind}>
                      New {label.toLowerCase()}
                    </Option>
                  ))}
                {database?.views.map((view) => (
                  <Option key={view.id} value={view.id}>
                    View “{view.name || viewTypes[view.type].label}”
                  </Option>
                ))}
              </Select>
            </label>
            <Button size="sm" className="w-fit" onClick={add}>
              Add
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
          {...island}
          className="dashboard-block w-full min-w-0 py-1 outline-none"
        >
          <Dashboard
            cards={parseCards(block.props.cards)}
            editable={useEditable(editor)}
            usable={useUsable(editor)}
            controls={useControls(editor)}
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
