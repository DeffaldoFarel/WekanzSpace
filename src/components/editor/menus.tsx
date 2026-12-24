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
  table: { title: "Tabel data", aliases: ["database", "table view"] },
  board: { title: "Kanban", aliases: ["board", "papan", "database"] },
  calendar: { title: "Kalender", aliases: ["calendar", "database"] },
  list: { title: "Daftar baris", aliases: ["list view", "database"] },
  gallery: { title: "Galeri", aliases: ["gallery", "database"] },
  timeline: { title: "Linimasa", aliases: ["timeline", "gantt", "database"] },
  chart: { title: "Grafik", aliases: ["chart", "diagram", "database"] },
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
  insert("Blok dasar", [
    {
      title: "Halaman",
      subtext: "Sub-halaman baru di dalam halaman ini",
      aliases: ["page", "subpage", "sub-halaman"],
      icon: <FilePlusIcon size={18} />,
      onItemClick: () => void insertSubpage(editor, pageId, open),
    },
    {
      title: "Tanggal atau tautan",
      subtext: "Tanggal, pengingat, atau halaman lain; sama dengan “@”",
      aliases: ["date", "reminder", "pengingat", "ingatkan", "mention", "@"],
      icon: <AtSignIcon size={18} />,
      onItemClick: () =>
        editor.getExtension(SuggestionMenu)?.openSuggestionMenu("@"),
    },
    {
      title: "Sorotan",
      subtext: "Kotak berwarna dengan ikon",
      aliases: ["callout", "info", "catatan penting"],
      icon: <LightbulbIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: CALLOUT })
      },
    },
    {
      title: "Daftar isi",
      subtext: "Tautan ke semua judul di halaman ini",
      aliases: ["toc", "table of contents", "outline"],
      icon: <ListTreeIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: TOC })
      },
    },
    {
      title: "Tombol",
      subtext: "Buat halaman atau baris baru sekali tekan",
      aliases: ["button", "aksi"],
      icon: <MousePointerClickIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: BUTTON })
      },
    },
  ])
  insert("Media", [
    {
      title: "Kartu tautan",
      subtext: "Judul, keterangan, dan gambar sebuah situs",
      aliases: ["bookmark", "web", "link", "pratinjau", "url"],
      icon: <PanelTopIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: BOOKMARK })
      },
    },
    {
      title: "Sematan",
      subtext: "YouTube, Google Maps, Spotify, Figma, dan lainnya",
      aliases: [
        "embed",
        "iframe",
        "youtube",
        "vimeo",
        "peta",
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
      "Lanjutan",
      COLUMN_ICONS.map((Icon, index) => ({
        title: `${index + 2} kolom`,
        subtext: "Tulisan berdampingan",
        aliases: ["kolom", "columns", "berdampingan"],
        icon: <Icon size={18} />,
        onItemClick: () => insertColumns(editor, index + 2),
      }))
    )
  }
  insert("Lanjutan", [
    {
      title: "Ringkasan",
      subtext: "Beberapa grafik dan tabel berdampingan",
      aliases: ["dashboard", "dasbor", "summary"],
      icon: <LayoutDashboardIcon size={18} />,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: DASHBOARD })
      },
    },
  ])
  insert(
    "Lanjutan",
    (Object.keys(views) as ViewType[]).map((viewType) => {
      const { title, aliases } = views[viewType]
      const { icon: Icon, label } = viewTypes[viewType]
      return {
        title,
        subtext:
          viewType === "table"
            ? "Tabel baru di halaman ini"
            : `Tabel baru yang tampil sebagai ${label.toLowerCase()}`,
        aliases,
        icon: <Icon size={18} />,
        onItemClick: () => void insertNewTable(editor, pageId, viewType),
      }
    }),
    // "/tabel" lalu Enter membuat tabel data, bukan tabel sederhana.
    true
  )
  insert("Lanjutan", [
    {
      title: "Tabel yang sudah ada",
      subtext: "Tampilkan tabel dari halaman lain di sini",
      aliases: ["linked database", "tautan tabel", "sumber data"],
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
  name: "Sorotan",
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
