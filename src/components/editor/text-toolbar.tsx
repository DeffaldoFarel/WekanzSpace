import { useEffect, useMemo } from "react"
import { SuggestionMenu } from "@blocknote/core/extensions"
import {
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  useBlockNoteEditor,
  useComponentsContext,
  useSelectedBlocks,
  useUIMode,
} from "@blocknote/react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  Redo2Icon,
  Undo2Icon,
} from "lucide-react"
import { redoLast, undoLast } from "@/components/undo-keys"
import { BOOKMARK, EMBED } from "@/lib/blocks"
import { turnIntoItems } from "./block-actions"
import { addBlock } from "./insert-line"
import type { Editor } from "./schema"

/**
 * Bilah yang muncul saat teks dipilih; bisa mengubah teks menjadi sorotan. Di
 * layar sentuh bilahnya menempel di atas papan ketik selama mengetik.
 */
export const TextToolbar = () => (
  <FormattingToolbarController formattingToolbar={Bar} />
)

function Bar() {
  const editor = useBlockNoteEditor() as unknown as Editor
  const typing = useUIMode() === "mobile"
  const types = useMemo(() => turnIntoItems(editor), [editor])
  const [selected] = useSelectedBlocks(editor)
  useEffect(() => {
    if (!typing) return
    // Papan ketik dan bilahnya baru saja mempersempit layar.
    const frame = requestAnimationFrame(() => {
      const view = editor.prosemirrorView
      view.dispatch(view.state.tr.scrollIntoView())
    })
    return () => cancelAnimationFrame(frame)
  }, [editor, typing])
  // Bawaannya mengira tautannya gambar yang bisa diganti dan diunduh.
  if ([EMBED, BOOKMARK].includes(selected?.type)) return null
  if (!typing) return <FormattingToolbar blockTypeSelectItems={types} />

  // Yang paling sering dipakai didahulukan, sisanya terlihat setelah digeser.
  const items = getFormattingToolbarItems(types)
  const take = (...keys: string[]) =>
    keys.flatMap((key) => {
      const at = items.findIndex((item) => item.key === key)
      return at < 0 ? [] : items.splice(at, 1)
    })
  const first = take("blockTypeSelect", "boldStyleButton", "italicStyleButton")
  const nesting = take("nestBlockButton", "unnestBlockButton")
  return (
    <FormattingToolbar>
      <Tool
        label="Add a block"
        onUse={insert}
        icon={<PlusIcon className="size-4" />}
      />
      <Tool
        label="Undo"
        onUse={undoLast}
        icon={<Undo2Icon className="size-4" />}
      />
      <Tool
        label="Redo"
        onUse={redoLast}
        icon={<Redo2Icon className="size-4" />}
      />
      {first}
      {nesting}
      {/* Gagang blok tidak bisa ditarik dengan jari. */}
      <Tool
        label="Move up"
        onUse={(e) => e.moveBlocksUp()}
        icon={<ArrowUpIcon className="size-4" />}
      />
      <Tool
        label="Move down"
        onUse={(e) => e.moveBlocksDown()}
        icon={<ArrowDownIcon className="size-4" />}
      />
      {items}
    </FormattingToolbar>
  )
}

/** Menu "/" di baris ini bila kosong, atau di baris baru di bawahnya. */
function insert(editor: Editor) {
  const { block } = editor.getTextCursorPosition()
  if (Array.isArray(block.content) && block.content.length === 0) {
    editor.getExtension(SuggestionMenu)?.openSuggestionMenu("/")
  } else addBlock(editor, block.id, "after")
}

function Tool({
  label,
  icon,
  onUse,
}: {
  label: string
  icon: React.ReactElement
  onUse: (editor: Editor) => void
}) {
  const { Button } = useComponentsContext()!.FormattingToolbar
  const editor = useBlockNoteEditor() as unknown as Editor
  return (
    <Button
      className="bn-button"
      label={label}
      mainTooltip={label}
      icon={icon}
      onClick={() => {
        // Papan ketiknya tetap terbuka.
        editor.focus()
        onUse(editor)
      }}
    />
  )
}
