import { insertOrUpdateBlockForSlashMenu } from "@blocknote/core"
import { SuggestionMenu } from "@blocknote/core/extensions"
import { getDiagramSlashMenuItems } from "@blocknote/diagram-block"
import { getMathSlashMenuItems } from "@blocknote/math-block"
import {
  getDefaultReactSlashMenuItems,
  type DefaultReactSuggestionItem,
} from "@blocknote/react"
import {
  AppWindowIcon,
  ArrowUpRightIcon,
  AtSignIcon,
  CalendarIcon,
  CalendarRangeIcon,
  ClockIcon,
  Columns2Icon,
  Columns3Icon,
  Columns4Icon,
  CopyIcon,
  CornerUpRightIcon,
  FilePlusIcon,
  HashIcon,
  ListChecksIcon,
  RectangleHorizontalIcon as ProgressIcon,
  SquareCheckIcon,
  SquareChevronDownIcon as ChevronDownSquareIcon,
  StarIcon,
  TextCursorInputIcon,
  ToggleLeftIcon,
  type LucideIcon,
  FileSymlinkIcon,
  LayoutDashboardIcon,
  LayoutTemplateIcon,
  LightbulbIcon,
  LinkIcon,
  ListTreeIcon,
  MousePointerClickIcon,
  PanelsTopLeftIcon,
  PanelTopIcon,
  RefreshCwIcon,
  SigmaIcon,
  SlidersHorizontalIcon,
  SquareFunctionIcon,
  TablePropertiesIcon,
  Trash2Icon,
  WorkflowIcon,
  FileUpIcon,
} from "lucide-react"
import { viewTypes } from "@/components/database/view-types"
import {
  BOOKMARK,
  BUTTON,
  CALLOUT,
  COLUMN,
  COLUMNS,
  CONTROL,
  DASHBOARD,
  DATABASE,
  DIVIDER,
  DIVIDER_STYLES,
  EMBED,
  FORMULA,
  PAGE_LINK,
  TAB,
  TABS,
  TOC,
  type DividerStyle,
} from "@/lib/blocks"
import {
  CONTROL_KINDS,
  controlName,
  readControl,
  type ControlKind,
} from "@/lib/controls"
import { copyLink } from "@/lib/copy-link"
import { createPage } from "@/lib/pages"
import { newId, uniqueName, type ViewType } from "@/lib/table"
import {
  builtInContent,
  builtInTemplates,
  type BuiltInTemplate,
} from "@/lib/templates"
import { duplicateBlocks, isKind, turnIntoItems } from "./block-actions"
import { isInside } from "./columns"
import { DividerSample } from "./divider"
import { insertSynced } from "./new-synced"
import { importNewTable, insertNewTable } from "./new-table"
import type { Editor } from "./schema"
import { newTab } from "./tabs"
import { NEW_FORMULA, controlsOf, openNext } from "./use-controls"

type Item = DefaultReactSuggestionItem

export type SlashActions = {
  pageId: string
  open: (page: string) => void
  move: (blocks: string[]) => void
  linkPage: () => void
  newFromTemplate: () => void
}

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
  chart: { title: "Chart view", aliases: ["chart", "database"] },
  pivot: {
    title: "Pivot table view",
    aliases: ["pivot", "summary", "cross table", "database"],
  },
  form: { title: "Form view", aliases: ["form", "survey", "database"] },
}

const COLUMN_ICONS = [Columns2Icon, Columns3Icon, Columns4Icon]

// Urutan warna BlockNote.
const COLORS = [
  "default",
  "gray",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
]

/** Sisipkan tautan ke `page` di baris yang sedang ditulis. */
export function insertPageLink(editor: Editor, page: string) {
  const { id } = insertOrUpdateBlockForSlashMenu(editor, {
    type: "paragraph",
    content: [{ type: PAGE_LINK, props: { pageId: page } }, " "],
  })
  // Tulisan berikutnya menyambung setelah tautannya.
  editor.setTextCursorPosition(id, "end")
}

/** Sub-halaman kosong yang langsung dibuka, dengan tautannya di sini. */
async function insertSubpage(editor: Editor, { pageId, open }: SlashActions) {
  const page = await createPage(pageId)
  if (!page) return
  insertPageLink(editor, page.id)
  open(page.id)
}

function insertTabs(editor: Editor) {
  const { id } = insertOrUpdateBlockForSlashMenu(editor, {
    type: TABS,
    children: [newTab("Tab 1"), newTab("Tab 2")],
  } as unknown as Parameters<typeof editor.updateBlock>[1])
  const first = editor.getBlock(id)?.children[0]?.children[0]
  if (first) editor.setTextCursorPosition(first)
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

function insertFormula(editor: Editor) {
  openNext(NEW_FORMULA)
  editor.insertInlineContent([
    { type: FORMULA, props: { formula: "", format: "" } },
    " ",
  ])
}

function insertControl(editor: Editor, kind: ControlKind) {
  const names = controlsOf(editor).map((c) => ({ name: controlName(c) }))
  const id = newId()
  openNext(id)
  editor.insertInlineContent([
    {
      type: CONTROL,
      props: readControl({
        id,
        kind,
        name: uniqueName(CONTROL_KINDS[kind], names),
        ...(kind === "scale" && { max: 5 }),
      }),
    },
    " ",
  ])
}

const controlAliases: Record<ControlKind, string[]> = {
  text: ["input", "text box"],
  number: ["number"],
  select: ["select", "dropdown", "choice", "filter"],
  multi: ["multi select", "tags", "filter"],
  relation: ["row picker", "lookup", "filter"],
  slider: ["slider", "range"],
  progress: ["progress bar", "percent"],
  scale: ["rating", "stars"],
  checkbox: ["checkbox"],
  toggle: ["toggle", "switch"],
  date: ["date picker"],
  range: ["period", "last 7 days", "filter"],
  time: ["clock", "hour"],
}

const controlIcons: Record<ControlKind, LucideIcon> = {
  text: TextCursorInputIcon,
  number: HashIcon,
  select: ChevronDownSquareIcon,
  multi: ListChecksIcon,
  relation: ArrowUpRightIcon,
  slider: SlidersHorizontalIcon,
  progress: ProgressIcon,
  scale: StarIcon,
  checkbox: SquareCheckIcon,
  toggle: ToggleLeftIcon,
  date: CalendarIcon,
  range: CalendarRangeIcon,
  time: ClockIcon,
}

/** Isi template bawaan di halaman ini, menggantikan baris bila kosong. */
export function insertTemplate(editor: Editor, template: BuiltInTemplate) {
  const blocks = builtInContent(template) as typeof editor.document
  const current = editor.getTextCursorPosition().block
  const empty =
    current.type === "paragraph" &&
    Array.isArray(current.content) &&
    current.content.length === 0 &&
    current.children.length === 0
  const [first] = empty
    ? editor.replaceBlocks([current], blocks).insertedBlocks
    : editor.insertBlocks(blocks, current, "after")
  editor.setTextCursorPosition(first, "end")
}

const simple = (
  editor: Editor,
  type: string,
  item: Omit<Item, "onItemClick">
): Item => ({
  ...item,
  onItemClick: () => {
    insertOrUpdateBlockForSlashMenu(editor, {
      type,
    } as Parameters<typeof editor.updateBlock>[1])
  },
})

/** Apakah baris ini hanya berisi "/" dan kata yang dicari? */
function isBareLine(editor: Editor, query: string) {
  const { content, children } = editor.getTextCursorPosition().block
  if (!Array.isArray(content) || children.length > 0) return false
  if (content.some(({ type }) => type !== "text")) return false
  const text = content.map((part) => ("text" in part ? part.text : "")).join("")
  // Tombol "+" membuka menu ini tanpa menulis "/".
  return text === query || text.replace(`/${query}`, "").trim() === ""
}

/** "Turn into" dan warna: hanya muncul bila dicari, supaya menunya ringkas. */
function styleItems(editor: Editor, bare: boolean): Item[] {
  const { block } = editor.getTextCursorPosition()
  const turn: Item[] =
    !bare && Array.isArray(block.content)
      ? turnIntoItems(editor)
          .filter(({ type, props }) => !isKind(block, type, props))
          .map(({ name, type, props, icon: Icon }) => ({
            title: `Turn into ${name}`,
            group: "Turn into",
            icon: <Icon size={18} />,
            onItemClick: () => {
              editor.updateBlock(block.id, {
                type,
                props,
              } as Parameters<typeof editor.updateBlock>[1])
            },
          }))
      : []
  const { propSchema } = editor.schema.blockSchema[block.type]
  const colors = (
    [
      ["textColor", "text"],
      ["backgroundColor", "background"],
    ] as const
  ).flatMap(([prop, kind]) =>
    prop in propSchema
      ? COLORS.map((color): Item => ({
          title: `${color[0].toUpperCase()}${color.slice(1)} ${kind}`,
          group: "Color",
          aliases: ["color", color],
          icon: (
            <span
              aria-hidden
              className="flex size-[18px] items-center justify-center rounded-sm border text-xs font-medium"
              {...{
                [kind === "text" ? "data-text-color" : "data-background-color"]:
                  color,
              }}
            >
              A
            </span>
          ),
          onItemClick: () => {
            editor.updateBlock(block.id, {
              props: { [prop]: color },
            } as Parameters<typeof editor.updateBlock>[1])
          },
        }))
      : []
  )
  return [...turn, ...colors]
}

function actionItems(editor: Editor, { pageId, move }: SlashActions): Item[] {
  const { block } = editor.getTextCursorPosition()
  const action = (item: Item): Item => ({ ...item, group: "Actions" })
  return [
    action({
      title: "Duplicate",
      aliases: ["duplicate", "copy"],
      icon: <CopyIcon size={18} />,
      onItemClick: () => {
        const current = editor.getBlock(block.id)
        if (current) duplicateBlocks(editor, [current])
      },
    }),
    action({
      title: "Copy link to block",
      aliases: ["copy link"],
      icon: <LinkIcon size={18} />,
      onItemClick: () => void copyLink(pageId, block.id),
    }),
    action({
      title: "Move to…",
      aliases: ["move"],
      icon: <CornerUpRightIcon size={18} />,
      onItemClick: () => move([block.id]),
    }),
    action({
      title: "Delete",
      aliases: ["delete", "remove"],
      icon: <Trash2Icon size={18} />,
      onItemClick: () => editor.removeBlocks([block.id]),
    }),
  ]
}

/** Isi menu "/", sudah berurutan per grup. */
export function slashItems(
  editor: Editor,
  query: string,
  actions: SlashActions
): Item[] {
  // Item bawaan punya `key`, walau tidak tercantum di tipenya.
  const defaults = new Map(
    getDefaultReactSlashMenuItems(editor).map((item) => [
      (item as Item & { key: string }).key,
      item,
    ])
  )
  /** Ambil item bawaan; yang tersisa nanti tetap ikut tampil. */
  const take = (...keys: string[]) =>
    keys.flatMap((key) => {
      const item = defaults.get(key)
      defaults.delete(key)
      return item ? [item] : []
    })
  const group = (name: string, items: Item[]) =>
    items.map((item) => ({ ...item, group: name }))

  const [blockMath, inlineMath] = getMathSlashMenuItems(editor)
  const diagrams = getDiagramSlashMenuItems(editor).map((item) => ({
    ...item,
    icon: <WorkflowIcon size={18} />,
    title: "Mermaid diagram",
    subtext: "Flowchart, sequence, Gantt, and more from text",
  }))

  // Jenis lainnya hanya muncul bila dicari, supaya menunya ringkas.
  const dividers = query.trim()
    ? Object.entries(DIVIDER_STYLES)
        .filter(([line]) => line !== "thin")
        .map(([line, label]): Item => ({
          title: `${label} divider`,
          aliases: ["divider", "line", "separator", "hr"],
          icon: (
            <DividerSample line={line as DividerStyle} className="w-[18px]" />
          ),
          onItemClick: () => {
            insertOrUpdateBlockForSlashMenu(editor, {
              type: DIVIDER,
              props: { line: line as DividerStyle },
            })
          },
        }))
    : []
  const basic = [
    ...take("paragraph", "heading", "heading_2", "heading_3", "heading_4"),
    ...take("bullet_list", "numbered_list", "check_list", "toggle_list"),
    {
      title: "Page",
      subtext: "Create a sub-page inside this page",
      aliases: ["page", "subpage", "sub-page"],
      icon: <FilePlusIcon size={18} />,
      onItemClick: () => void insertSubpage(editor, actions),
    },
    simple(editor, CALLOUT, {
      title: "Callout",
      subtext: "A colored box with an icon",
      aliases: ["callout", "info", "note"],
      icon: <LightbulbIcon size={18} />,
    }),
    ...take("quote", "table", "divider"),
    ...dividers,
    {
      title: "Link to page",
      subtext: "A link to a page you already have",
      aliases: ["link to page", "page link"],
      icon: <FileSymlinkIcon size={18} />,
      onItemClick: actions.linkPage,
    },
  ]
  const media = [
    ...take("image", "video", "audio", "file", "code_block"),
    simple(editor, BOOKMARK, {
      title: "Bookmark",
      subtext: "A site’s title, description, and image",
      aliases: ["bookmark", "web", "link", "preview", "url"],
      icon: <PanelTopIcon size={18} />,
    }),
    simple(editor, EMBED, {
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
    }),
  ]
  const database = [
    ...(Object.keys(views) as ViewType[]).map((viewType): Item => {
      const { title, aliases } = views[viewType]
      const { icon: Icon, label } = viewTypes[viewType]
      return {
        title,
        subtext:
          viewType === "table"
            ? "A new table on this page"
            : viewType === "form"
              ? "Fill in questions to add rows to a new table"
              : `A new table shown as a ${label.toLowerCase()}`,
        aliases,
        icon: <Icon size={18} />,
        onItemClick: () =>
          void insertNewTable(editor, actions.pageId, viewType),
      }
    }),
    {
      title: "Import CSV or Excel",
      subtext: "A new table filled from a file",
      aliases: ["import", "csv", "excel", "xlsx", "spreadsheet"],
      icon: <FileUpIcon size={18} />,
      onItemClick: () => importNewTable(editor, actions.pageId),
    },
    simple(editor, DATABASE, {
      title: "Linked view",
      subtext: "Show a table from another page here",
      aliases: ["linked database", "linked table", "data source"],
      icon: <TablePropertiesIcon size={18} />,
    }),
  ]
  const columns = isInside(
    editor,
    editor.getTextCursorPosition().block.id,
    COLUMN
  )
    ? []
    : COLUMN_ICONS.map((Icon, index): Item => ({
        title: `${index + 2} columns`,
        subtext: "Side-by-side content",
        aliases: ["columns", "side by side"],
        icon: <Icon size={18} />,
        onItemClick: () => insertColumns(editor, index + 2),
      }))
  const tabs = isInside(editor, editor.getTextCursorPosition().block.id, TAB)
    ? []
    : [
        {
          title: "Tabs",
          subtext: "Switch between sections in one place",
          aliases: ["tabs", "sections"],
          icon: <PanelsTopLeftIcon size={18} />,
          onItemClick: () => insertTabs(editor),
        },
      ]
  const advanced = [
    simple(editor, TOC, {
      title: "Table of contents",
      subtext: "Links to every heading on this page",
      aliases: ["toc", "table of contents", "outline"],
      icon: <ListTreeIcon size={18} />,
    }),
    simple(editor, BUTTON, {
      title: "Button",
      subtext: "Create a page or row in one click",
      aliases: ["button", "action"],
      icon: <MousePointerClickIcon size={18} />,
    }),
    simple(editor, DASHBOARD, {
      title: "Dashboard",
      subtext: "Charts and tables side by side",
      aliases: ["dashboard", "summary"],
      icon: <LayoutDashboardIcon size={18} />,
    }),
    ...columns,
    ...tabs,
    {
      title: "Synced block",
      subtext: "Edit once, and it updates everywhere it’s shown",
      aliases: ["synced block", "sync", "transclude", "reuse"],
      icon: <RefreshCwIcon size={18} />,
      onItemClick: () => void insertSynced(editor),
    },
    {
      ...blockMath,
      title: "Block equation",
      subtext: "A LaTeX equation on its own line",
      icon: <SigmaIcon size={18} />,
    },
    ...diagrams,
    ...take("toggle_heading", "toggle_heading_2", "toggle_heading_3"),
    ...take("heading_5", "heading_6"),
  ]
  const inline = [
    {
      title: "Date or page mention",
      subtext: "A date, reminder, or another page; same as “@”",
      aliases: ["date", "reminder", "remind", "mention", "@"],
      icon: <AtSignIcon size={18} />,
      onItemClick: () =>
        editor.getExtension(SuggestionMenu)?.openSuggestionMenu("@"),
    },
    {
      ...inlineMath,
      title: "Inline equation",
      subtext: "LaTeX inside a sentence; or type $$x^2$$",
      icon: <SigmaIcon size={18} />,
    },
    {
      title: "Formula",
      subtext: "A result from tables and controls; or type ===",
      aliases: ["formula", "calculate", "sum", "="],
      icon: <SquareFunctionIcon size={18} />,
      onItemClick: () => insertFormula(editor),
    },
    {
      title: "Control",
      subtext: "A slider, checkbox, or input that formulas can read",
      aliases: ["control", "input"],
      icon: <SlidersHorizontalIcon size={18} />,
      onItemClick: () => insertControl(editor, "slider"),
    },
    ...take("emoji"),
  ]
  // Tiap jenisnya hanya muncul bila dicari, supaya menunya ringkas.
  const controls = query.trim()
    ? (Object.keys(CONTROL_KINDS) as ControlKind[]).map((kind): Item => {
        const Icon = controlIcons[kind]
        return {
          title: `${CONTROL_KINDS[kind]} control`,
          subtext: "Formulas can read it, and it can filter tables",
          aliases: controlAliases[kind],
          icon: <Icon size={18} />,
          onItemClick: () => insertControl(editor, kind),
        }
      })
    : []
  const templates = [
    // Halaman ringkasan sudah punya item "Dashboard" sendiri.
    ...builtInTemplates
      .filter(({ id }) => id !== "ringkasan")
      .map((template): Item => ({
        title: template.name,
        subtext: "Insert this template here",
        aliases: ["template"],
        icon: (
          <span
            aria-hidden
            className="flex size-[18px] items-center justify-center"
          >
            {template.icon}
          </span>
        ),
        onItemClick: () => insertTemplate(editor, template),
      })),
    {
      title: "New page from template",
      subtext: "A sub-page from your own or a built-in template",
      aliases: ["template", "templates"],
      icon: <LayoutTemplateIcon size={18} />,
      onItemClick: actions.newFromTemplate,
    },
  ]

  const bare = isBareLine(editor, query)
  const items = [
    ...group("Basic blocks", basic),
    ...group("Media", media),
    ...group("Database", database),
    // Jaga-jaga bila BlockNote menambah item baru.
    ...group("Advanced", [...advanced, ...defaults.values()]),
    ...group("Inline", inline),
    ...group("Controls", controls),
    ...group("Templates", templates),
    // Di baris kosong tidak ada yang bisa disalin, dipindah, atau diubah.
    ...(bare ? [] : actionItems(editor, actions)),
    ...(query.trim() ? styleItems(editor, bare) : []),
  ]
  // "/table" lalu Enter membuat tabel data, bukan tabel sederhana.
  if (!/^tab(?!s)/i.test(query)) return items
  return [
    ...items.filter((item) => item.group === "Database"),
    ...items.filter((item) => item.group !== "Database"),
  ]
}
