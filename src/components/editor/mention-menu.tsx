import { Fragment } from "react"
import {
  SuggestionMenuController,
  type SuggestionMenuProps,
} from "@blocknote/react"
import { BellIcon, CalendarIcon, FilePlusIcon } from "lucide-react"
import { PageIcon } from "@/components/page-icon"
import { DATE, PAGE_LINK } from "@/lib/blocks"
import { formatRange, thisMinute } from "@/lib/calendar"
import { findPages, type Page } from "@/lib/page-tree"
import { createPage, usePages } from "@/lib/pages"
import { suggestDates, type DateSuggestion } from "@/lib/text-dates"
import { cn } from "@/lib/utils"
import type { Editor } from "./schema"

type Match = { key: string; group: string; title: string; note: string } & (
  | { kind: "date"; date: DateSuggestion }
  | { kind: "page"; page: Page }
  | { kind: "new" }
)

function findMatches(pages: Page[], query: string, current: string): Match[] {
  const dates = suggestDates(query, thisMinute()).map((date): Match => ({
    kind: "date",
    key: `date:${date.title}`,
    group: "Tanggal",
    title: date.title,
    note: formatRange(date.date),
    date,
  }))
  const found = findPages(pages, query, (page) => page.id !== current).map(
    ({ page, path }): Match => ({
      kind: "page",
      key: page.id,
      group: "Tautkan halaman",
      title: page.title || "Tanpa judul",
      note: path,
      page,
    })
  )
  const title = query.trim()
  const known = found.some((m) => m.title.toLowerCase() === title.toLowerCase())
  // Kalimat yang diteruskan setelah "@" bukan judul halaman baru.
  const offerNew =
    title && !known && !query.endsWith(" ") && title.split(/\s+/).length <= 4
  return [
    ...dates,
    ...found,
    ...(offerNew
      ? [
          {
            kind: "new",
            key: "new",
            group: "Halaman baru",
            title,
            note: "Sub-halaman di halaman ini",
          } as const,
        ]
      : []),
  ]
}

/** Yang muncul setelah mengetik "@": tanggal, pengingat, dan halaman. */
export function MentionMenu({
  editor,
  pageId,
}: {
  editor: Editor
  pageId: string
}) {
  const pages = usePages().data ?? []
  const insert = (
    content: Parameters<Editor["insertInlineContent"]>[0] & unknown[]
  ) => editor.insertInlineContent([...content, " "])

  const choose = async (match: Match) => {
    if (match.kind === "date") {
      const { date, remind } = match.date
      insert([{ type: DATE, props: { date, remind } }])
      return
    }
    const page =
      match.kind === "page" ? match.page : await createPage(pageId, match.title)
    if (page) insert([{ type: PAGE_LINK, props: { pageId: page.id } }])
  }

  return (
    <SuggestionMenuController<(query: string) => Promise<Match[]>>
      triggerCharacter="@"
      // Di tengah kata, "@" adalah bagian dari alamat email.
      shouldOpen={({ selection: { $from } }) =>
        !/\S$/.test(
          $from.parent.textBetween(0, $from.parentOffset, undefined, " ")
        )
      }
      getItems={async (query) => findMatches(pages, query, pageId)}
      suggestionMenuComponent={Matches}
      onItemClick={(match) => void choose(match)}
    />
  )
}

function MatchIcon({ match }: { match: Match }) {
  if (match.kind === "page") return <PageIcon page={match.page} />
  const Icon =
    match.kind === "new"
      ? FilePlusIcon
      : match.date.remind
        ? BellIcon
        : CalendarIcon
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" />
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
      aria-label="Sebut tanggal atau halaman"
      className="max-h-80 w-72 overflow-y-auto bg-popover p-1 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10"
    >
      {items.map((item, index) => (
        <Fragment key={item.key}>
          {item.group !== items[index - 1]?.group && (
            <div
              role="presentation"
              className="px-2 pt-1.5 pb-1 text-muted-foreground"
            >
              {item.group}
            </div>
          )}
          <button
            type="button"
            id={`bn-suggestion-menu-item-${index}`}
            role="option"
            aria-selected={index === selectedIndex}
            tabIndex={-1}
            // Fokus tetap di editor.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onItemClick?.(item)}
            ref={(element) => {
              if (index === selectedIndex) {
                element?.scrollIntoView({ block: "nearest" })
              }
            }}
            className={cn(
              "flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-accent",
              index === selectedIndex && "bg-accent"
            )}
          >
            <MatchIcon match={item} />
            <span className="min-w-0">
              <span className="block truncate">{item.title}</span>
              {item.note && (
                <span className="block truncate text-muted-foreground">
                  {item.note}
                </span>
              )}
            </span>
          </button>
        </Fragment>
      ))}
      {items.length === 0 && (
        <p className="px-2 py-1.5 text-muted-foreground">
          Tidak ada yang cocok.
        </p>
      )}
    </div>
  )
}
