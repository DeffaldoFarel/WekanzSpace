import { useEffect, useRef, useState } from "react"
import { createReactBlockSpec } from "@blocknote/react"
import { PlusIcon } from "lucide-react"
import {
  DatabaseView,
  type DatabaseViewProps,
} from "@/components/database/database-view"
import { useTableLock } from "@/components/database/table-lock"
import { viewTypes } from "@/components/database/view-types"
import { LiveInput } from "@/components/live-input"
import { PageIcon } from "@/components/page-icon"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Skeleton } from "@/components/ui/skeleton"
import { DATABASE } from "@/lib/blocks"
import {
  createDatabase,
  updateDatabase,
  useDatabases,
  type Database,
} from "@/lib/databases"
import { isInTrash, type Page } from "@/lib/page-tree"
import { renamePage, usePages } from "@/lib/pages"
import { useCurrentPage } from "@/lib/row-panel"
import {
  addColumn,
  addView,
  missingColumn,
  newView,
  VIEW_TYPES,
  type ViewType,
} from "@/lib/table"
import { blockKeys } from "./block-keys"
import { dropOver } from "./drop-over"
import { isCreating, takeUnnamed } from "./new-table"
import { island } from "./island"
import { useControls } from "./use-controls"
import { useEditable, useUsable } from "./use-editable"
import { useHeadingAbove } from "./use-headings"

export const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="w-full border border-dashed px-3 py-2 text-sm text-muted-foreground">
    {children}
  </p>
)

/** Nama tabel, langsung bisa diketik. Tabel baru menunggu namanya di sini. */
function TableTitle({
  page,
  onNaming,
}: {
  page: Page
  onNaming: (naming: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const lock = useTableLock()
  useEffect(() => {
    if (takeUnnamed(page.id)) input.current?.focus()
  }, [page.id])
  return (
    <div className="flex items-center gap-1.5">
      <PageIcon page={page} />
      <LiveInput
        ref={input}
        aria-label="Table name"
        placeholder="Untitled table"
        maxLength={500}
        readOnly={lock.setup || Boolean(page.locked)}
        value={page.title ?? ""}
        onType={(title) => renamePage(page.id, title, true)}
        onFocus={() => onNaming(true)}
        onBlur={() => onNaming(false)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key !== "Enter" && event.key !== "Escape") return
          event.preventDefault()
          event.currentTarget.blur()
        }}
        className="h-7 min-w-0 flex-1 truncate border-0 px-0 text-base font-semibold placeholder:text-muted-foreground/50 focus-visible:ring-0 md:text-base dark:bg-transparent"
      />
    </div>
  )
}

/** Tabel yang sudah dipilih, dengan tampilan yang diingat di blok ini. */
function Embedded({
  databaseId,
  above,
  ...props
}: {
  databaseId: string
  /** Judul bagian tepat di atasnya. */
  above: string | null
} & Pick<
  DatabaseViewProps,
  "viewId" | "onSelectView" | "editable" | "controls"
>) {
  const pages = usePages().data ?? []
  const databases = useDatabases().data
  const database = databases?.find((d) => d.id === databaseId)
  const page = pages.find((p) => p.id === databaseId)
  const [naming, setNaming] = useState(false)
  if (!databases) return null
  if (!database || !page) return <Note>This table has been deleted.</Note>
  const title = page.title || "Untitled"
  if (isInTrash(pages, page.id)) {
    return <Note>The table “{title}” is in the Trash.</Note>
  }
  // Nama yang sama tidak ditulis dua kali, kecuali selama sedang diketik.
  const repeated =
    !naming && above?.trim().toLowerCase() === title.trim().toLowerCase()
  return (
    <section aria-label={`Table ${title}`} className="w-full min-w-0 text-sm">
      <DatabaseView
        heading={
          repeated ? null : <TableTitle page={page} onNaming={setNaming} />
        }
        database={database}
        pages={pages}
        className="w-full"
        {...props}
      />
    </section>
  )
}

/**
 * Tampilan berjenis `type`; dibuat bila tabelnya belum punya. Tabel yang
 * dikunci tidak mendapat tampilan baru.
 */
function viewOfType(database: Database, type: ViewType): string {
  const existing = database.views.find((v) => v.type === type)
  if (existing) return existing.id
  if (database.automations?.lock) return database.views[0].id
  const view = newView(type, database)
  const column = missingColumn(view, database.columns)
  if (column) updateDatabase(database.id, addColumn(column))
  updateDatabase(database.id, addView(view))
  return view.id
}

/** Memilih tabel yang ada, atau membuat yang baru di dalam halaman ini. */
function Chooser({
  type,
  autoFocus,
  onChoose,
}: {
  type: ViewType
  autoFocus: boolean
  onChoose: (databaseId: string, viewId: string) => void
}) {
  const pageId = useCurrentPage()
  const pages = usePages().data ?? []
  const databases = useDatabases().data ?? []
  const [input, setInput] = useState("")
  const [busy, setBusy] = useState(false)
  const name = input.trim()
  const { label, icon: Icon } = viewTypes[type]
  const found = databases.flatMap((database) => {
    const page = pages.find((p) => p.id === database.id)
    const matches =
      page &&
      !isInTrash(pages, page.id) &&
      (page.title || "Untitled").toLowerCase().includes(name.toLowerCase())
    return matches ? [{ database, page }] : []
  })

  const create = async () => {
    setBusy(true)
    const created = await createDatabase(pageId, { title: name, type })
    setBusy(false)
    if (created) onChoose(created.id, "")
  }

  return (
    <div className="w-full border text-sm">
      <p className="flex items-center gap-1.5 px-3 pt-2.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" /> {label}
      </p>
      <Command
        label="Search or create a table"
        shouldFilter={false}
        loop
        className="bg-transparent"
      >
        <CommandInput
          autoFocus={autoFocus}
          placeholder="Search tables, or type a new table name…"
          maxLength={500}
          value={input}
          onValueChange={setInput}
        />
        <CommandList className="max-h-52 p-1">
          {found.map(({ database, page }) => (
            <CommandItem
              key={page.id}
              value={page.id}
              disabled={busy}
              onSelect={() => onChoose(page.id, viewOfType(database, type))}
            >
              <PageIcon page={page} />
              <span className="truncate">{page.title || "Untitled"}</span>
            </CommandItem>
          ))}
          <CommandItem
            value="create"
            disabled={busy}
            onSelect={() => void create()}
          >
            <PlusIcon />
            {name ? `Create table “${name}”` : "Create a new table"}
          </CommandItem>
        </CommandList>
      </Command>
    </div>
  )
}

export const databaseBlock = createReactBlockSpec(
  {
    type: DATABASE,
    propSchema: {
      databaseId: { default: "" },
      viewId: { default: "" },
      // Jenis tampilan yang diminta, dipakai sampai tabelnya dipilih.
      viewType: {
        default: "table",
        values: VIEW_TYPES,
      },
    },
    content: "none",
  },
  {
    // Ketikan dan klik di dalam tabel bukan urusan editor.
    meta: { selectable: false },
    render: function DatabaseBlock({ block, editor }) {
      const editable = useEditable(editor)
      const usable = useUsable(editor)
      const above = useHeadingAbove(editor, block.id)
      const controls = useControls(editor)
      const { databaseId, viewId, viewType } = block.props
      const update = (props: { databaseId?: string; viewId?: string }) =>
        editor.updateBlock(block, { props })
      return (
        <div
          {...island}
          className="database-block w-full min-w-0 py-1 outline-none"
        >
          {databaseId ? (
            <Embedded
              databaseId={databaseId}
              above={above}
              viewId={viewId}
              onSelectView={(next) => update({ viewId: next })}
              editable={usable}
              controls={controls}
            />
          ) : isCreating(block.id) ? (
            <Skeleton className="h-24 w-full" />
          ) : editable ? (
            <Chooser
              type={viewType}
              autoFocus={editor.isFocused()}
              onChoose={(databaseId, viewId) => update({ databaseId, viewId })}
            />
          ) : (
            <Note>No table selected yet.</Note>
          )}
        </div>
      )
    },
    toExternalHTML: ({ block }) => {
      const { databaseId } = block.props
      if (!databaseId) return null
      const url = `${location.origin}/p/${databaseId}`
      return (
        <p>
          <a href={url}>{url}</a>
        </p>
      )
    },
  },
  [blockKeys, dropOver()]
)
