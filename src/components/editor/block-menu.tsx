import { createContext, useContext, useState } from "react"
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
  CheckIcon,
  Columns2Icon,
  Columns3Icon,
  CopyIcon,
  CornerUpRightIcon,
  LinkIcon,
  PaletteIcon,
  PanelTopIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { PageIcon } from "@/components/page-icon"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { errorMessage } from "@/lib/baseforge"
import { COLUMN, COLUMNS } from "@/lib/blocks"
import { copyLink } from "@/lib/copy-link"
import { useDatabaseIds } from "@/lib/databases"
import type { Blocks } from "@/lib/documents"
import { moveTables, sendBlocks } from "@/lib/move-blocks"
import { findPages, type Page } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import { useCurrentPage, useOpenedRow } from "@/lib/row-panel"
import { isInColumn } from "./columns"
import { onlyLink, showLink } from "./link-actions"
import { turnIntoItems } from "./menus"
import type { Editor } from "./schema"

type Block = Editor["document"][number]
type NewBlock = Omit<Block, "id" | "children"> & { children: NewBlock[] }

/** Tanpa ID, supaya tiap salinannya mendapat ID sendiri. */
const withoutId = ({ type, props, content, children }: Block): NewBlock =>
  ({
    type,
    props,
    content,
    children: (children as Block[]).map(withoutId),
  }) as NewBlock

const MoveContext = createContext<(blocks: string[]) => void>(() => {})

/** Gagang di kiri tiap blok, dengan menu yang lengkap. */
export function BlockMenu({ editor }: { editor: Editor }) {
  const [moving, setMoving] = useState<string[]>([])
  return (
    <MoveContext value={setMoving}>
      <SideMenuController sideMenu={BlockSideMenu} />
      <MoveDialog
        editor={editor}
        blocks={moving}
        onClose={() => setMoving([])}
      />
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

  /** Semua blok yang dipilih, bila blok ini salah satunya. */
  const targets = () => {
    const selected = editor.getSelection()?.blocks ?? []
    return selected.some(({ id }) => id === block.id) ? selected : [block]
  }
  const duplicate = () => {
    const blocks = targets()
    editor.insertBlocks(
      blocks.map(withoutId) as Block[],
      blocks.at(-1)!,
      "after"
    )
  }

  return (
    <DragHandleMenu>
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
        <LinkIcon /> Salin tautan ke blok
      </Item>
      <Item className="bn-menu-item" onClick={duplicate}>
        <CopyIcon /> Duplikat
      </Item>
      <Item
        className="bn-menu-item"
        onClick={() => move(targets().map(({ id }) => id))}
      >
        <CornerUpRightIcon /> Pindahkan ke…
      </Item>
      <RemoveBlockItem>
        <Trash2Icon /> {labels.delete_menuitem}
      </RemoveBlockItem>
    </DragHandleMenu>
  )
}

const isKind = (block: Block, type: string, props: object = {}) =>
  block.type === type &&
  Object.entries(props).every(
    ([key, value]) => (block.props as Record<string, unknown>)[key] === value
  )

/** Mengubah jenis blok, atau menaruhnya di kolom pertama dari beberapa. */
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
  const canSplit = block.type !== COLUMNS && !isInColumn(editor, block.id)
  if (!hasText && !canSplit) return null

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
          <RefreshCwIcon /> Ubah menjadi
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
              Kartu tautan
            </Item>
            <Item
              className="bn-menu-item"
              icon={<AppWindowIcon size={16} />}
              onClick={() => void showLink(editor, block.id, "embed", link)}
            >
              Sematan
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
              2 kolom
            </Item>
            <Item
              className="bn-menu-item"
              icon={<Columns3Icon size={16} />}
              onClick={() => splitInto(3)}
            >
              3 kolom
            </Item>
          </>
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

  const send = async (target: Page) => {
    onClose()
    const id = toast.loading("Memindahkan…")
    const title = target.title || "Tanpa judul"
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
      toast.success(`Dipindahkan ke “${title}”.`, {
        id,
        action: {
          label: "Buka",
          onClick: () =>
            void navigate({ to: "/p/$pageId", params: { pageId: target.id } }),
        },
      })
    } catch (error) {
      toast.error(errorMessage(error), { id })
    }
  }

  return (
    <Dialog
      open={blocks.length > 0}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent
        showCloseButton={false}
        className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-md"
      >
        <DialogTitle className="sr-only">Pindahkan ke halaman</DialogTitle>
        <Destinations onSelect={(page) => void send(page)} />
      </DialogContent>
    </Dialog>
  )
}

function Destinations({ onSelect }: { onSelect: (page: Page) => void }) {
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const { pageId } = useParams({ strict: false })
  // Halaman yang sedang tampil punya editornya sendiri, yang akan menimpanya.
  const shown = [useCurrentPage(), useOpenedRow(), pageId]
  const [query, setQuery] = useState("")
  const found = findPages(
    pages,
    query,
    (page) =>
      !shown.includes(page.id) && !databases.has(page.id) && !page.locked
  )
  return (
    <Command shouldFilter={false} loop>
      <CommandInput
        aria-label="Cari halaman tujuan"
        placeholder="Pindahkan ke halaman…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="max-h-80 p-1">
        {found.map(({ page, path }) => (
          <CommandItem
            key={page.id}
            value={page.id}
            onSelect={() => onSelect(page)}
          >
            <PageIcon page={page} />
            <span className="min-w-0">
              <span className="block truncate">
                {page.title || "Tanpa judul"}
              </span>
              {path && (
                <span className="block truncate text-muted-foreground">
                  {path}
                </span>
              )}
            </span>
          </CommandItem>
        ))}
        {found.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Tidak ada halaman yang cocok.
          </p>
        )}
      </CommandList>
    </Command>
  )
}
