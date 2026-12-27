import { useEffect, useEffectEvent, useRef, useState } from "react"
import { syntaxHighlighter } from "@/components/editor/code-colors"
import { createExtension } from "@blocknote/core"
import { useCreateBlockNote } from "@blocknote/react"
import { BlockNoteView } from "@blocknote/shadcn"
import { useResolvedTheme } from "@/components/theme-provider"
import { resolveFileUrl, uploadFile, type Blocks } from "@/lib/documents"
import { dictionary } from "@/lib/editor-dictionary"
import { useCurrentPage } from "@/lib/row-panel"
import { synced } from "@/lib/synced"
import type { Block } from "./block-actions"
import { BlockMenu } from "./block-menu"
import { DividerMenu } from "./divider"
import { InsertLine } from "./insert-line"
import { MentionMenu } from "./mention-menu"
import { SlashMenu } from "./menus"
import { TextToolbar } from "./text-toolbar"
import { takeUnfocused } from "./new-synced"
import { offerAfterPaste, PastedLinkMenu, type PastedLink } from "./paste-link"
import { initialContent, schema, type Editor } from "./schema"
import { ENTER_SYNCED, LEAVE_SYNCED, type Direction } from "./synced-keys"
import { useProvideUsable } from "./use-editable"
import { useTableHomes } from "./use-table-homes"
import { useTextUndo } from "./use-text-undo"

const lastInside = (block: Block): Block => {
  const child = (block.children as Block[]).at(-1)
  return child ? lastInside(child) : block
}

/** Panah di tepi isinya keluar ke blok di luar. */
const leaveWithArrows = createExtension(({ editor }) => {
  const leave = (direction: Direction) => () => {
    const view = editor.prosemirrorView
    if (!view?.state.selection.empty || !view.endOfTextblock(direction)) {
      return false
    }
    const blocks = editor.document as unknown as Block[]
    const edge = direction === "down" ? lastInside(blocks.at(-1)!) : blocks[0]
    if (editor.getTextCursorPosition().block.id !== edge.id) return false
    view.dom
      .closest(".synced-body")
      ?.dispatchEvent(new CustomEvent(LEAVE_SYNCED, { detail: direction }))
    return true
  }
  return {
    key: "leaveSynced",
    keyboardShortcuts: { ArrowDown: leave("down"), ArrowUp: leave("up") },
  }
})

/** Jadikan isi `editor` sama dengan `next`, hanya di blok yang berbeda. */
function applyBlocks(editor: Editor, next: Block[]) {
  const current = editor.document
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b)
  let start = 0
  const shortest = Math.min(current.length, next.length)
  while (start < shortest && same(current[start], next[start])) start++
  if (start === current.length && start === next.length) return
  let end = 0
  while (
    end < shortest - start &&
    same(current.at(-1 - end), next.at(-1 - end))
  ) {
    end++
  }
  // Penggantinya butuh paling sedikit satu blok sebagai patokan tempat.
  if (start + end === current.length) {
    if (start > 0) start--
    else end--
  }
  editor.transact((tr) => {
    // Ctrl+Z di sini tidak mengurungkan yang diketik di tempat lain.
    tr.setMeta("addToHistory", false)
    editor.replaceBlocks(
      current.slice(start, current.length - end),
      next.slice(start, next.length - end)
    )
  })
}

/** Editor di dalam synced block. Perubahannya sampai ke tempat lain seketika. */
export default function SyncedEditor({
  id,
  blocks,
  editable,
  usable,
  onLeave,
}: {
  id: string
  blocks: Blocks
  editable: boolean
  /** Kontrol dan tombolnya bisa dipakai, walau tulisannya dikunci. */
  usable: boolean
  onLeave: (direction: Direction) => void
}) {
  const theme = useResolvedTheme()
  // Tabel dan sub-halaman yang dibuat di sini menjadi milik halamannya.
  const pageId = useCurrentPage()
  const [pasted, setPasted] = useState<PastedLink>()
  const [moving, setMoving] = useState<string[]>([])
  const body = useRef<HTMLDivElement>(null)
  const applying = useRef(false)
  const editor = useCreateBlockNote({
    schema,
    initialContent: initialContent(blocks),
    dictionary,
    uploadFile: (file) => uploadFile(id, file),
    resolveFileUrl,
    pasteHandler: offerAfterPaste(setPasted),
    extensions: [syntaxHighlighter, leaveWithArrows()],
    // Baris kosong di akhirnya akan ikut tampil di semua tempat.
    trailingBlock: false,
  })
  useTextUndo(editor)
  useTableHomes(editor, pageId)
  useProvideUsable(editor, usable)

  useEffect(
    () =>
      synced(id)?.onBlocks((next, from) => {
        if (from === editor) return
        applying.current = true
        try {
          applyBlocks(editor, next as Block[])
        } finally {
          applying.current = false
        }
      }),
    [id, editor]
  )

  const enter = useEffectEvent((direction: Direction) => {
    const target =
      direction === "down" ? editor.document[0] : editor.document.at(-1)!
    editor.setTextCursorPosition(target, direction === "down" ? "start" : "end")
    editor.focus()
  })
  const leave = useEffectEvent(onLeave)
  useEffect(() => {
    const element = body.current
    const listen = (event: Event) => {
      const { detail } = event as CustomEvent<Direction>
      if (event.type === ENTER_SYNCED) enter(detail)
      else leave(detail)
    }
    const events = [ENTER_SYNCED, LEAVE_SYNCED]
    events.forEach((name) => element?.addEventListener(name, listen))
    return () =>
      events.forEach((name) => element?.removeEventListener(name, listen))
  }, [])
  useEffect(() => {
    // Setelah editornya benar-benar terpasang; sebelum itu fokusnya terlepas.
    const frame = requestAnimationFrame(() => {
      if (takeUnfocused(id)) enter("down")
    })
    return () => cancelAnimationFrame(frame)
  }, [id])

  return (
    <div ref={body} className="synced-body">
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme={theme}
        slashMenu={false}
        formattingToolbar={false}
        sideMenu={false}
        onChange={() => {
          if (applying.current) return
          synced(id)?.change(editor.document as Blocks, editor)
        }}
      >
        <SlashMenu editor={editor} pageId={pageId} onMove={setMoving} />
        <TextToolbar />
        <MentionMenu editor={editor} pageId={pageId} />
        <BlockMenu editor={editor} moving={moving} onMove={setMoving} />
        <InsertLine editor={editor} />
        <DividerMenu editor={editor} />
        <PastedLinkMenu
          editor={editor}
          pasted={pasted}
          onClose={() => setPasted(undefined)}
        />
      </BlockNoteView>
    </div>
  )
}
