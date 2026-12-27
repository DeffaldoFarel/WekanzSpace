import { createContext, useContext } from "react"
import { SideMenuExtension } from "@blocknote/core/extensions"
import {
  BlockColorsItem,
  DragHandleMenu,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useExtensionState,
  usePortalElement,
} from "@blocknote/react"
import { useNavigate, useParams } from "@tanstack/react-router"
import {
  AppWindowIcon,
  ArrowUpIcon,
  CheckIcon,
  Columns2Icon,
  Columns3Icon,
  CopyIcon,
  CornerUpRightIcon,
  EyeOffIcon,
  LinkIcon,
  MinusIcon,
  PaletteIcon,
  PanelTopIcon,
  RefreshCwIcon,
  ReplaceIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { errorMessage } from "@/lib/baseforge"
import {
  COLUMN,
  COLUMNS,
  DIVIDER,
  DIVIDER_STYLES,
  SYNCED,
  type DividerStyle,
} from "@/lib/blocks"
import { copyLink } from "@/lib/copy-link"
import { useDatabaseIds } from "@/lib/databases"
import type { Blocks } from "@/lib/documents"
import { moveTables, sendBlocks } from "@/lib/move-blocks"
import { nameOf, type Page } from "@/lib/page-tree"
import { useCurrentPage, useOpenedRow } from "@/lib/row-panel"
import { isInside } from "./columns"
import {
  duplicateBlocks,
  isKind,
  turnIntoItems,
  type Block,
} from "./block-actions"
import { DividerSample, setDividerStyle } from "./divider"
import { addBlock } from "./insert-line"
import { onlyLink, showLink } from "./link-actions"
import { turnIntoSynced } from "./new-synced"
import { PagePickerDialog } from "./page-picker"
import type { Editor } from "./schema"
import { hideTable, hideableTable } from "./use-table-homes"

const MoveContext = createContext<(blocks: string[]) => void>(() => {})

/** Gagang di kiri tiap blok, dengan menu yang lengkap. */
export function BlockMenu({
  editor,
  moving,
  onMove,
}: {
  editor: Editor
  /** Blok yang menunggu halaman tujuan; menu "/" juga mengisinya. */
  moving: string[]
  onMove: (blocks: string[]) => void
}) {
  return (
    <MoveContext value={onMove}>
      <SideMenuController sideMenu={BlockSideMenu} />
      <MoveDialog editor={editor} blocks={moving} onClose={() => onMove([])} />
    </MoveContext>
  )
}

const BlockSideMenu = () => <SideMenu dragHandleMenu={BlockMenuItems} />

function BlockMenuItems() {
  const { Item } = useComponentsContext()!.Generic.Menu
  const { drag_handle: labels } = useDictionary()
  const editor = useBlockNoteEditor() as unknown as Editor
  const pageId = useCurrentPage()
  const move = useContext(MoveContext)
  const block = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => (state ? editor.getBlock(state.blockId) : undefined),
  })
  if (!block) return null
  const table = hideableTable(editor, block, pageId)

  /** Semua blok yang dipilih, bila blok ini salah satunya. */
  const targets = () => {
    const selected = editor.getSelection()?.blocks ?? []
    return selected.some(({ id }) => id === block.id) ? selected : [block]
  }

  return (
    <DragHandleMenu>
      {/* Tombol + di sebelahnya selalu menambah di bawah. */}
      <Item
        className="bn-menu-item"
        onClick={() => addBlock(editor, targets()[0].id, "before")}
      >
        <ArrowUpIcon /> Add block above
      </Item>
      {block.type === DIVIDER && (
        <DividerStyles editor={editor} block={block} targets={targets} />
      )}
      <TurnInto editor={editor} block={block} targets={targets} />
      <BlockColorsItem>
        <PaletteIcon /> {labels.colors_menuitem}
      </BlockColorsItem>
      <TableRowHeaderItem>{labels.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>
        {labels.header_column_menuitem}
      </TableColumnHeaderItem>
      <Item
        className="bn-menu-item"
        onClick={() => void copyLink(pageId, block.id)}
      >
        <LinkIcon /> Copy link to block
      </Item>
      <Item
        className="bn-menu-item"
        onClick={() => duplicateBlocks(editor, targets())}
      >
        <CopyIcon /> Duplicate
      </Item>
      <Item
        className="bn-menu-item"
        onClick={() => move(targets().map(({ id }) => id))}
      >
        <CornerUpRightIcon /> Move to…
      </Item>
      {table && (
        <Item
          className="bn-menu-item"
          onClick={() => hideTable(editor, block, table)}
        >
          <EyeOffIcon /> Hide from page
        </Item>
      )}
      <RemoveBlockItem>
        <Trash2Icon /> {labels.delete_menuitem}
      </RemoveBlockItem>
    </DragHandleMenu>
  )
}

/** Jenis garis pemisah ini, dan yang lain bila ikut dipilih. */
function DividerStyles({
  editor,
  block,
  targets,
}: {
  editor: Editor
  block: Block & { type: typeof DIVIDER }
  targets: () => Block[]
}) {
  const { Root, Trigger, Dropdown, Item } = useComponentsContext()!.Generic.Menu
  const portalElement = usePortalElement()
  return (
    <Root sub position="right" portalElement={portalElement}>
      <Trigger sub>
        <Item className="bn-menu-item" subTrigger>
          <MinusIcon /> Divider style
        </Item>
      </Trigger>
      <Dropdown sub className="bn-menu-dropdown">
        {Object.entries(DIVIDER_STYLES).map(([line, label]) => (
          <Item
            key={line}
            className="bn-menu-item"
            icon={<DividerSample line={line as DividerStyle} className="w-4" />}
            onClick={() =>
              editor.transact(() => {
                for (const { id, type } of targets()) {
                  if (type === DIVIDER) {
                    setDividerStyle(editor, id, line as DividerStyle)
                  }
                }
              })
            }
          >
            {label}
            {block.props.line === line && <CheckIcon className="ml-auto" />}
          </Item>
        ))}
      </Dropdown>
    </Root>
  )
}

/** Mengubah jenis blok, atau menaruhnya di dalam kolom atau synced block. */
function TurnInto({
  editor,
  block,
  targets,
}: {
  editor: Editor
  block: Block
  targets: () => Block[]
}) {
  const { Root, Trigger, Dropdown, Item } = useComponentsContext()!.Generic.Menu
  const portalElement = usePortalElement()
  const hasText = Array.isArray(block.content)
  const link = onlyLink(block)
  const canSplit = block.type !== COLUMNS && !isInside(editor, block.id, COLUMN)
  const canSync = block.type !== SYNCED
  if (!hasText && !canSplit && !canSync) return null

  const splitInto = (count: number) => {
    const blocks = targets()
    if (blocks.some(({ type }) => type === COLUMNS)) return
    const rest = Array.from({ length: count - 1 }, () => ({
      type: COLUMN,
      children: [{ type: "paragraph" }],
    }))
    editor.replaceBlocks(blocks, [
      {
        type: COLUMNS,
        children: [{ type: COLUMN, children: blocks }, ...rest],
      } as Block,
    ])
  }

  return (
    <Root sub position="right" portalElement={portalElement}>
      <Trigger sub>
        <Item className="bn-menu-item" subTrigger>
          <ReplaceIcon /> Turn into
        </Item>
      </Trigger>
      <Dropdown sub className="bn-menu-dropdown">
        {hasText &&
          turnIntoItems(editor).map(({ name, type, props, icon: Icon }) => (
            <Item
              key={name}
              className="bn-menu-item"
              icon={<Icon size={16} />}
              onClick={() =>
                editor.transact(() => {
                  for (const target of targets()) {
                    if (!Array.isArray(target.content)) continue
                    editor.updateBlock(target, { type, props } as Block)
                  }
                })
              }
            >
              {name}
              {/* Bukan `checked`, yang membuat menunya tetap terbuka. */}
              {isKind(block, type, props) && <CheckIcon className="ml-auto" />}
            </Item>
          ))}
        {link && (
          <>
            <Item
              className="bn-menu-item"
              icon={<PanelTopIcon size={16} />}
              onClick={() => void showLink(editor, block.id, "card", link)}
            >
              Bookmark
            </Item>
            <Item
              className="bn-menu-item"
              icon={<AppWindowIcon size={16} />}
              onClick={() => void showLink(editor, block.id, "embed", link)}
            >
              Embed
            </Item>
          </>
        )}
        {canSplit && (
          <>
            <Item
              className="bn-menu-item"
              icon={<Columns2Icon size={16} />}
              onClick={() => splitInto(2)}
            >
              2 columns
            </Item>
            <Item
              className="bn-menu-item"
              icon={<Columns3Icon size={16} />}
              onClick={() => splitInto(3)}
            >
              3 columns
            </Item>
          </>
        )}
        {canSync && (
          <Item
            className="bn-menu-item"
            icon={<RefreshCwIcon size={16} />}
            onClick={() => void turnIntoSynced(editor, targets())}
          >
            Synced block
          </Item>
        )}
      </Dropdown>
    </Root>
  )
}

/** Memilih halaman tujuan untuk blok yang dipindahkan. */
function MoveDialog({
  editor,
  blocks,
  onClose,
}: {
  editor: Editor
  blocks: string[]
  onClose: () => void
}) {
  const source = useCurrentPage()
  const navigate = useNavigate()
  const databases = useDatabaseIds()
  const { pageId } = useParams({ strict: false })
  // Halaman yang sedang tampil punya editornya sendiri, yang akan menimpanya.
  const shown = [source, useOpenedRow(), pageId]

  const send = async (target: Page) => {
    onClose()
    const id = toast.loading("Moving…")
    const title = nameOf(target)
    try {
      const moved = blocks.flatMap((block) => editor.getBlock(block) ?? [])
      // Dihapus dari sini hanya setelah tersimpan di sana.
      await sendBlocks(moved as Blocks, target.id)
      editor.removeBlocks(moved.filter((block) => editor.getBlock(block)))
      await moveTables(
        moved as Blocks,
        editor.document as Blocks,
        source,
        target.id
      )
      toast.success(`Moved to “${title}”.`, {
        id,
        action: {
          label: "Open",
          onClick: () =>
            void navigate({ to: "/p/$pageId", params: { pageId: target.id } }),
        },
      })
    } catch (error) {
      toast.error(errorMessage(error), { id })
    }
  }

  return (
    <PagePickerDialog
      open={blocks.length > 0}
      onClose={onClose}
      title="Move to page"
      label="Search for a destination page"
      placeholder="Move to page…"
      allowed={(page) =>
        !shown.includes(page.id) && !databases.has(page.id) && !page.locked
      }
      onSelect={(page) => void send(page)}
    />
  )
}
