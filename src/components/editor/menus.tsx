import {
  filterSuggestionItems,
  insertOrUpdateBlockForSlashMenu,
} from "@blocknote/core"
import {
  FormattingToolbar,
  FormattingToolbarController,
  SuggestionMenuController,
  blockTypeSelectItems,
  getDefaultReactSlashMenuItems,
  type BlockTypeSelectItem,
  type DefaultReactSuggestionItem,
} from "@blocknote/react"
import { SuggestionMenu } from "@blocknote/core/extensions"
import { useNavigate } from "@tanstack/react-router"
import {
  AppWindowIcon,
  AtSignIcon,
  Columns2Icon,
  Columns3Icon,
  Columns4Icon,
  FilePlusIcon,
  LayoutDashboardIcon,
  LightbulbIcon,
  ListTreeIcon,
  MousePointerClickIcon,
  PanelTopIcon,
  TablePropertiesIcon,
} from "lucide-react"
import { viewTypes } from "@/components/database/view-types"
import {
  BOOKMARK,
  BUTTON,
  CALLOUT,
  COLUMN,
  COLUMNS,
  DASHBOARD,
  DATABASE,
  EMBED,
  PAGE_LINK,
  TOC,
} from "@/lib/blocks"
import { createPage } from "@/lib/pages"
import type { ViewType } from "@/lib/table"
import { isInColumn } from "./columns"
import { insertNewTable } from "./new-table"
import type { Editor } from "./schema"

const views: Record<ViewType, { title: string; aliases: string[] }> = {
  table: { title: "Table view", aliases: ["database", "database table"] },
  board: { title: "Board view", aliases: ["board", "kanban", "database"] },
  calendar: { title: "Calendar view", aliases: ["calendar", "database"] },
  list: { title: "List view", aliases: ["list view", "database"] },
  gallery: { title: "Gallery view", aliases: ["gallery", "database"] },
  timeline: {
    title: "Timeline view",
    aliases: ["timeline", "gantt", "database"],
  },
  chart: { title: "Chart view", aliases: ["chart", "diagram", "database"] },
}

const COLUMN_ICONS = [Columns2Icon, Columns3Icon, Columns4Icon]

/** Sub-halaman kosong yang langsung dibuka, dengan tautannya di sini. */
async function insertSubpage(
  editor: Editor,
  pageId: string,
  open: (page: string) => void
) {
  const page = await createPage(pageId)
  if (!page) return
  insertOrUpdateBlockForSlashMenu(editor, {
    type: "paragraph",
    content: [{ type: PAGE_LINK, props: { pageId: page.id } }],
  })
  open(page.id)
}

function insertColumns(editor: Editor, count: number) {
  const { id } = insertOrUpdateBlockForSlashMenu(editor, {
    type: COLUMNS,
    children: Array.from({ length: count }, () => ({
      type: COLUMN,
      children: [{ type: "paragraph" }],
    })),
  } as Parameters<typeof editor.updateBlock>[1])
  const first = editor.getBlock(id)?.children[0]?.children[0]
  if (first) editor.setTextCursorPosition(first)
}

function slashItems(
  editor: Editor,
  pageId: string,
  open: (page: string) => void
): DefaultReactSuggestionItem[] {
  const defaults = getDefaultReactSlashMenuItems(editor)
  // Menu mengelompokkan item yang berurutan, jadi sisipkan di tepi grupnya.
  const insert = (
    group: string,
    items: DefaultReactSuggestionItem[],
    first = false
  ) => {
    const last = defaults.findLastIndex((item) => item.group === group)
    defaults.splice(
      first
        ? defaults.findIndex((item) => item.group === group)
        : last < 0
          ? defaults.length
          : last + 1,
      0,
      ...items.map((item) => ({ ...item, group }))
    )
  }
  insert("Basic blocks", [
    {
      title: "Page",
      subtext: "Create a sub-page inside this page",
      aliases: ["page", "subpage", "sub-page"],
      icon: <FilePlusIcon size={18} />,
      onItemClick: () => void insertSubpage(editor, pageId, open),
    },
    {
      title: "Date or page mention",
      subtext: "A date, reminder, or another page; same as “@”",
      aliases: ["date", "reminder", "remind", "mention", "@"],
      icon: <AtSignIcon size={18} />,
      onItemClick: () =>
        editor.getExtension(SuggestionMenu)?.openSuggestionMenu("@"),
    },
    {
      title: "Callout",
      subtext: "A colored box with an icon",
      aliases: ["callout", "info", "note"],
      icon: <LightbulbIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: CALLOUT })
      },
    },
    {
      title: "Button",
      subtext: "Create a page or row in one click",
      aliases: ["button", "action"],
      icon: <MousePointerClickIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: BUTTON })
      },
    },
  ])
  insert("Media", [
    {
      title: "Bookmark",
      subtext: "A site’s title, description, and image",
      aliases: ["bookmark", "web", "link", "preview", "url"],
      icon: <PanelTopIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: BOOKMARK })
      },
    },
    {
      title: "Embed",
      subtext: "YouTube, Google Maps, Spotify, Figma, and more",
      aliases: [
        "embed",
        "iframe",
        "youtube",
        "vimeo",
        "maps",
        "google",
        "spotify",
        "figma",
        "instagram",
        "tiktok",
        "twitter",
      ],
      icon: <AppWindowIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: EMBED })
      },
    },
  ])
  if (!isInColumn(editor, editor.getTextCursorPosition().block.id)) {
    insert(
      "Advanced",
      COLUMN_ICONS.map((Icon, index) => ({
        title: `${index + 2} columns`,
        subtext: "Side-by-side content",
        aliases: ["columns", "side by side"],
        icon: <Icon size={18} />,
        onItemClick: () => insertColumns(editor, index + 2),
      }))
    )
  }
  insert("Advanced", [
    {
      title: "Table of contents",
      subtext: "Links to every heading on this page",
      aliases: ["toc", "table of contents", "outline"],
      icon: <ListTreeIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: TOC })
      },
    },
    {
      title: "Dashboard",
      subtext: "Charts and tables side by side",
      aliases: ["dashboard", "summary"],
      icon: <LayoutDashboardIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: DASHBOARD })
      },
    },
  ])
  insert(
    "Advanced",
    (Object.keys(views) as ViewType[]).map((viewType) => {
      const { title, aliases } = views[viewType]
      const { icon: Icon, label } = viewTypes[viewType]
      return {
        title,
        subtext:
          viewType === "table"
            ? "A new table on this page"
            : `A new table shown as a ${label.toLowerCase()}`,
        aliases,
        icon: <Icon size={18} />,
        onItemClick: () => void insertNewTable(editor, pageId, viewType),
      }
    }),
    // "/table" lalu Enter membuat tabel data, bukan tabel sederhana.
    true
  )
  insert("Advanced", [
    {
      title: "Linked view",
      subtext: "Show a table from another page here",
      aliases: ["linked database", "linked table", "data source"],
      icon: <TablePropertiesIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: DATABASE })
      },
    },
  ])
  return defaults
}

/** Menu "/" dengan blok bawaan dan blok buatan sendiri. */
export function SlashMenu({
  editor,
  pageId,
}: {
  editor: Editor
  pageId: string
}) {
  const navigate = useNavigate()
  const open = (page: string) =>
    void navigate({ to: "/p/$pageId", params: { pageId: page } })
  return (
    <SuggestionMenuController
      triggerCharacter="/"
      getItems={async (query) =>
        filterSuggestionItems(slashItems(editor, pageId, open), query)
      }
    />
  )
}

const calloutItem: BlockTypeSelectItem = {
  name: "Callout",
  type: CALLOUT,
  icon: LightbulbIcon as BlockTypeSelectItem["icon"],
}

/** Jenis blok bertulisan yang bisa saling ditukar. */
export const turnIntoItems = (editor: Editor) => [
  ...blockTypeSelectItems(editor),
  calloutItem,
]

/** Bilah yang muncul saat teks dipilih; bisa mengubah teks menjadi sorotan. */
export const TextToolbar = ({ editor }: { editor: Editor }) => (
  <FormattingToolbarController
    formattingToolbar={() => (
      <FormattingToolbar blockTypeSelectItems={turnIntoItems(editor)} />
    )}
  />
)
