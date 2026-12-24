import { useState } from "react"
import { createReactBlockSpec } from "@blocknote/react"
import { Link, useParams } from "@tanstack/react-router"
import { PlusIcon } from "lucide-react"
import {
  DatabaseView,
  type DatabaseViewProps,
} from "@/components/database/database-view"
import { viewTypes } from "@/components/database/view-types"
import { PageIcon } from "@/components/page-icon"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { DATABASE } from "@/lib/blocks"
import {
  createDatabase,
  updateDatabase,
  useDatabases,
  type Database,
} from "@/lib/databases"
import { isInTrash } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import {
  addColumn,
  addView,
  missingColumn,
  newView,
  type ViewType,
} from "@/lib/table"
import { keepDatabase } from "./keep-database"

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="w-full border border-dashed px-3 py-2 text-sm text-muted-foreground">
    {children}
  </p>
)

/** Tabel yang sudah dipilih, dengan tampilan yang diingat di blok ini. */
function Embedded({
  databaseId,
  ...props
}: { databaseId: string } & Pick<
  DatabaseViewProps,
  "viewId" | "onSelectView" | "editable"
>) {
  const pages = usePages().data ?? []
  const databases = useDatabases().data
  const database = databases?.find((d) => d.id === databaseId)
  const page = pages.find((p) => p.id === databaseId)
  if (!databases) return null
  if (!database || !page) return <Note>Tabel ini sudah dihapus.</Note>
  const title = page.title || "Tanpa judul"
  const link = (
    <Link
      to="/p/$pageId"
      params={{ pageId: page.id }}
      draggable={false}
      title="Buka tabel sebagai halaman"
      className="flex w-fit max-w-full items-center gap-1.5 py-1 text-base font-semibold hover:underline"
    >
      <PageIcon page={page} />
      <span className="truncate">{title}</span>
    </Link>
  )
  if (isInTrash(pages, page.id)) {
    return <Note>Tabel “{title}” ada di sampah.</Note>
  }
  return (
    <section aria-label={`Tabel ${title}`} className="w-full min-w-0 text-sm">
      {link}
      <DatabaseView
        database={database}
        pages={pages}
        className="w-full"
        {...props}
      />
    </section>
  )
}

/** Tampilan berjenis `type`; dibuat bila tabelnya belum punya. */
function viewOfType(database: Database, type: ViewType): string {
  const existing = database.views.find((v) => v.type === type)
  if (existing) return existing.id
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
  const { pageId = null } = useParams({ strict: false })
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
      (page.title || "Tanpa judul").toLowerCase().includes(name.toLowerCase())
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
      <Command shouldFilter={false} loop className="bg-transparent">
        <CommandInput
          autoFocus={autoFocus}
          aria-label="Cari atau buat tabel"
          placeholder="Cari tabel, atau ketik nama tabel baru…"
          maxLength={500}
          value={input}
          onValueChange={setInput}
        />
        <CommandList className="max-h-52 p-1">
          <CommandItem
            value="buat"
            disabled={busy}
            onSelect={() => void create()}
          >
            <PlusIcon />
            {name ? `Buat tabel “${name}”` : "Buat tabel baru"}
          </CommandItem>
          {found.map(({ database, page }) => (
            <CommandItem
              key={page.id}
              value={page.id}
              disabled={busy}
              onSelect={() => onChoose(page.id, viewOfType(database, type))}
            >
              <PageIcon page={page} />
              <span className="truncate">{page.title || "Tanpa judul"}</span>
            </CommandItem>
          ))}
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
        values: ["table", "board", "calendar", "list", "gallery"],
      },
    },
    content: "none",
  },
  {
    // Ketikan dan klik di dalam tabel bukan urusan editor.
    meta: { selectable: false },
    render: ({ block, editor }) => {
      const { databaseId, viewId, viewType } = block.props
      const update = (props: { databaseId?: string; viewId?: string }) =>
        editor.updateBlock(block, { props })
      return (
        <div
          contentEditable={false}
          className="database-block w-full min-w-0 py-1"
        >
          {databaseId ? (
            <Embedded
              databaseId={databaseId}
              viewId={viewId}
              onSelectView={(next) => update({ viewId: next })}
              editable={editor.isEditable}
            />
          ) : editor.isEditable ? (
            <Chooser
              type={viewType}
              autoFocus={editor.isFocused()}
              onChoose={(databaseId, viewId) => update({ databaseId, viewId })}
            />
          ) : (
            <Note>Belum ada tabel yang dipilih.</Note>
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
  [keepDatabase]
)
