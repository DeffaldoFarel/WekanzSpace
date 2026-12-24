import { BlockNoteSchema, defaultInlineContentSpecs } from "@blocknote/core"
import {
  SuggestionMenuController,
  createReactInlineContentSpec,
  type SuggestionMenuProps,
} from "@blocknote/react"
import { Link } from "@tanstack/react-router"
import { PageIcon } from "@/components/page-icon"
import { PAGE_LINK } from "@/lib/blocks"
import type { Blocks } from "@/lib/documents"
import { ancestors, isInTrash, type Page } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import { cn } from "@/lib/utils"

function PageLink({ pageId }: { pageId: string }) {
  const pages = usePages().data ?? []
  const page = pages.find((p) => p.id === pageId)
  if (!page) {
    return <span className="text-muted-foreground">Halaman yang dihapus</span>
  }
  return (
    <Link
      to="/p/$pageId"
      params={{ pageId }}
      draggable={false}
      className={cn(
        "page-link",
        isInTrash(pages, pageId) && "text-muted-foreground line-through"
      )}
    >
      <PageIcon pageId={pageId} />
      <span>{page.title || "Tanpa judul"}</span>
    </Link>
  )
}

const pageLink = createReactInlineContentSpec(
  {
    type: PAGE_LINK,
    propSchema: { pageId: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent }) => (
      <PageLink pageId={inlineContent.props.pageId} />
    ),
  }
)

/** Dipakai semua editor: isi dengan tautan halaman tidak terbaca tanpanya. */
export const schema = BlockNoteSchema.create({
  inlineContentSpecs: { ...defaultInlineContentSpecs, [PAGE_LINK]: pageLink },
})

export type Editor = typeof schema.BlockNoteEditor

/** Isi tersimpan untuk membuka editor; halaman kosong berarti undefined. */
export const initialContent = (blocks: Blocks) =>
  blocks.length > 0 ? (blocks as (typeof schema.PartialBlock)[]) : undefined

/** Halaman yang cocok; yang judulnya diawali ketikan tampil lebih dulu. */
function findPages(pages: Page[], query: string, current: string) {
  const needle = query.trim().toLowerCase()
  const rank = (page: Page) =>
    (page.title ?? "").toLowerCase().startsWith(needle) ? 0 : 1
  return pages
    .filter(
      (page) =>
        page.id !== current &&
        !isInTrash(pages, page.id) &&
        (page.title ?? "").toLowerCase().includes(needle)
    )
    .sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated))
    .slice(0, 8)
    .map((page) => ({
      page,
      path: ancestors(pages, page.id)
        .slice(1)
        .reverse()
        .map((p) => p.title || "Tanpa judul")
        .join(" / "),
    }))
}
type Match = ReturnType<typeof findPages>[number]

/** Daftar halaman yang muncul setelah mengetik "@". */
export function PageLinkMenu({
  editor,
  pageId,
}: {
  editor: Editor
  pageId: string
}) {
  const pages = usePages().data ?? []
  return (
    <SuggestionMenuController<(query: string) => Promise<Match[]>>
      triggerCharacter="@"
      // Di tengah kata, "@" adalah bagian dari alamat email.
      shouldOpen={({ selection: { $from } }) =>
        !/\S$/.test(
          $from.parent.textBetween(0, $from.parentOffset, undefined, " ")
        )
      }
      getItems={async (query) => findPages(pages, query, pageId)}
      suggestionMenuComponent={Matches}
      onItemClick={({ page }) =>
        editor.insertInlineContent([
          { type: PAGE_LINK, props: { pageId: page.id } },
          " ",
        ])
      }
    />
  )
}

function Matches({
  items,
  selectedIndex,
  onItemClick,
}: SuggestionMenuProps<Match>) {
  return (
    <div
      id="bn-suggestion-menu"
      role="listbox"
      aria-label="Tautkan halaman"
      className="w-72 bg-popover p-1 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10"
    >
      {items.map((item, index) => (
        <button
          key={item.page.id}
          type="button"
          id={`bn-suggestion-menu-item-${index}`}
          role="option"
          aria-selected={index === selectedIndex}
          tabIndex={-1}
          // Fokus tetap di editor.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onItemClick?.(item)}
          className={cn(
            "flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-accent",
            index === selectedIndex && "bg-accent"
          )}
        >
          <PageIcon pageId={item.page.id} />
          <span className="min-w-0">
            <span className="block truncate">
              {item.page.title || "Tanpa judul"}
            </span>
            {item.path && (
              <span className="block truncate text-muted-foreground">
                {item.path}
              </span>
            )}
          </span>
        </button>
      ))}
      {items.length === 0 && (
        <p className="px-2 py-1.5 text-muted-foreground">
          Tidak ada halaman yang cocok.
        </p>
      )}
    </div>
  )
}
