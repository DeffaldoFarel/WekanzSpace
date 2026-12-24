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
import {
  LayoutDashboardIcon,
  LightbulbIcon,
  ListTreeIcon,
  MousePointerClickIcon,
  TablePropertiesIcon,
} from "lucide-react"
import { viewTypes } from "@/components/database/view-types"
import { BUTTON, CALLOUT, DASHBOARD, DATABASE, TOC } from "@/lib/blocks"
import type { ViewType } from "@/lib/table"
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

function slashItems(
  editor: Editor,
  pageId: string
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
export const SlashMenu = ({
  editor,
  pageId,
}: {
  editor: Editor
  pageId: string
}) => (
  <SuggestionMenuController
    triggerCharacter="/"
    getItems={async (query) =>
      filterSuggestionItems(slashItems(editor, pageId), query)
    }
  />
)

const calloutItem: BlockTypeSelectItem = {
  name: "Sorotan",
  type: CALLOUT,
  icon: LightbulbIcon as BlockTypeSelectItem["icon"],
}

/** Bilah yang muncul saat teks dipilih; bisa mengubah teks menjadi sorotan. */
export const TextToolbar = ({ editor }: { editor: Editor }) => (
  <FormattingToolbarController
    formattingToolbar={() => (
      <FormattingToolbar
        blockTypeSelectItems={[...blockTypeSelectItems(editor), calloutItem]}
      />
    )}
  />
)
