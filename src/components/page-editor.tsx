import {
  useEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react"
import { useCreateBlockNote } from "@blocknote/react"
import { BlockNoteView } from "@blocknote/shadcn"
import { syntaxHighlighter } from "@/components/editor/code-colors"
import { useNavigate } from "@tanstack/react-router"
import { BlockMenu } from "@/components/editor/block-menu"
import { InsertLine } from "@/components/editor/insert-line"
import { LinkedBlock } from "@/components/editor/linked-block"
import { MentionMenu } from "@/components/editor/mention-menu"
import { EmptyPage } from "@/components/editor/empty-page"
import { SlashMenu } from "@/components/editor/menus"
import { TextToolbar } from "@/components/editor/text-toolbar"
import { Outline } from "@/components/editor/outline"
import {
  offerAfterPaste,
  PastedLinkMenu,
  type PastedLink,
} from "@/components/editor/paste-link"
import { initialContent, schema } from "@/components/editor/schema"
import { useProvideUsable } from "@/components/editor/use-editable"
import { DividerMenu } from "@/components/editor/divider"
import { HiddenTables } from "@/components/editor/hidden-tables"
import { useTableHomes } from "@/components/editor/use-table-homes"
import { useTextUndo } from "@/components/editor/use-text-undo"
import { useResolvedTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { VersionHistory } from "@/components/version-history"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/baseforge"
import { useArrival } from "@/lib/use-arrival"
import { blocksToText, countText, type TextCount } from "@/lib/block-text"
import { isBlank } from "@/lib/blocks"
import {
  discardDocument,
  hasNewerVersion,
  onOutsideChange,
  openDocument,
  overwriteDocument,
  resolveFileUrl,
  uploadFile,
  type Blocks,
  type OpenedDocument,
} from "@/lib/documents"
import { dictionary } from "@/lib/editor-dictionary"
import { createCopy } from "@/lib/copy-pages"
import { layoutOf } from "@/lib/page-layout"
import type { Page } from "@/lib/page-tree"
import type { SaveStatus } from "@/lib/auto-saver"

export type EditorHandle = {
  focus: () => void
  /** Lanjut menulis di baris kosong terakhir, bila `y` ada di bawah tulisan. */
  focusBelow: (y: number) => boolean
  /** Seluruh halaman, dan bagian yang sedang dipilih bila ada. */
  count: () => TextCount & { selected?: TextCount }
}

type Props = {
  page: Page
  editable: boolean
  /** Kontrol, tombol, dan tabelnya bisa dipakai, walau tulisannya dikunci. */
  usable: boolean
  /** Di panel samping, alamatnya milik halaman lain. */
  isPanel: boolean
  editorRef: RefObject<EditorHandle | null>
  onStatus: (status: SaveStatus) => void
  historyOpen: boolean
  onHistoryOpenChange: (open: boolean) => void
}

export default function PageEditor(props: Props) {
  const pageId = props.page.id
  // Bertambah setiap kali isi harus dimuat ulang dari server.
  const [generation, setGeneration] = useState(0)
  const [state, setState] = useState<{
    generation: number
    opened?: OpenedDocument
    error?: unknown
  }>()

  useEffect(() => {
    let cancelled = false
    openDocument(pageId).then(
      (opened) => !cancelled && setState({ generation, opened }),
      (error) => !cancelled && setState({ generation, error })
    )
    return () => {
      cancelled = true
    }
  }, [pageId, generation])

  const arrival = useArrival(!state?.opened)

  if (state?.error) {
    return (
      <div className="flex flex-col items-start gap-3 px-5 text-sm sm:px-14">
        <p>Couldn’t load the page content. {errorMessage(state.error)}</p>
        <Button
          variant="outline"
          onClick={() => {
            setState(undefined)
            setGeneration((n) => n + 1)
          }}
        >
          Try again
        </Button>
      </div>
    )
  }
  if (!state?.opened) {
    return (
      <div className="flex flex-col gap-3 px-5 sm:px-14">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    )
  }
  return (
    <div className={arrival}>
      <LoadedEditor
        key={state.generation}
        {...props}
        opened={state.opened}
        onReload={() => setGeneration((n) => n + 1)}
      />
    </div>
  )
}

function LoadedEditor({
  page,
  editable,
  usable,
  isPanel,
  editorRef,
  onStatus,
  historyOpen,
  onHistoryOpenChange,
  opened: { saver, blocks },
  onReload,
}: Props & { opened: OpenedDocument; onReload: () => void }) {
  const theme = useResolvedTheme()
  const { width, font, hideOutline } = layoutOf(page)
  const status = useSyncExternalStore(saver.subscribe, saver.getStatus)
  const [pasted, setPasted] = useState<PastedLink>()
  const [moving, setMoving] = useState<string[]>([])
  const [blank, setBlank] = useState(() => isBlank(blocks))
  const editor = useCreateBlockNote({
    schema,
    initialContent: initialContent(blocks),
    dictionary,
    uploadFile: (file) => uploadFile(page.id, file),
    resolveFileUrl,
    pasteHandler: offerAfterPaste(setPasted),
    extensions: [syntaxHighlighter],
  })

  useTextUndo(editor)
  useTableHomes(editor, page.id)
  useProvideUsable(editor, usable)
  useEffect(() => onStatus(status), [status, onStatus])

  useEffect(() => {
    editorRef.current = {
      focus: () => {
        editor.setTextCursorPosition(editor.document[0], "start")
        editor.focus()
      },
      focusBelow: (y) => {
        const bottom = editor.domElement?.getBoundingClientRect().bottom
        if (bottom === undefined || y < bottom) return false
        const last = editor.document[editor.document.length - 1]
        const line = isBlank([last] as Blocks)
          ? last
          : editor.insertBlocks([{ type: "paragraph" }], last, "after")[0]
        editor.setTextCursorPosition(line, "start")
        editor.focus()
        return true
      },
      count: () => {
        const selected = editor.getSelectedText()
        return {
          ...countText(blocksToText(editor.document)),
          ...(selected.trim() && { selected: countText(selected) }),
        }
      },
    }
    return () => {
      editorRef.current = null
    }
  }, [editor, editorRef])

  // Kirim sisa perubahan saat berpindah halaman.
  useEffect(() => () => void saver.flush(), [saver])

  // Diubah di tempat lain: tampilkan versi terbarunya.
  useEffect(
    () =>
      onOutsideChange((id = page.id) => {
        if (id !== page.id) return
        hasNewerVersion(id, saver).then(
          (newer) => newer && onReload(),
          () => {}
        )
      }),
    [page.id, saver, onReload]
  )

  return (
    <div className="page-editor">
      {status === "conflict" && (
        <ConflictNotice page={page} saver={saver} onReload={onReload} />
      )}
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme={theme}
        slashMenu={false}
        formattingToolbar={false}
        sideMenu={false}
        onChange={() => {
          saver.change(editor.document as Blocks)
          setBlank(isBlank(editor.document as Blocks))
        }}
      >
        <SlashMenu editor={editor} pageId={page.id} onMove={setMoving} />
        <TextToolbar />
        <MentionMenu editor={editor} pageId={page.id} />
        <BlockMenu editor={editor} moving={moving} onMove={setMoving} />
        <InsertLine editor={editor} />
        <DividerMenu editor={editor} />
        <PastedLinkMenu
          editor={editor}
          pasted={pasted}
          onClose={() => setPasted(undefined)}
        />
      </BlockNoteView>
      {blank && editable && !isPanel && (
        <EmptyPage editor={editor} page={page} />
      )}
      <HiddenTables editor={editor} pageId={page.id} editable={editable} />
      {!isPanel && <LinkedBlock editor={editor} />}
      {!hideOutline && (
        <Outline
          editor={editor}
          wide={width !== undefined}
          belowCover={Boolean(page.cover)}
        />
      )}
      <VersionHistory
        open={historyOpen}
        onOpenChange={onHistoryOpenChange}
        pageId={page.id}
        font={font}
        editable={editable}
        saver={saver}
        onRestored={() => {
          onHistoryOpenChange(false)
          onReload()
        }}
      />
    </div>
  )
}

function ConflictNotice({
  page,
  saver,
  onReload,
}: {
  page: Page
  saver: OpenedDocument["saver"]
  onReload: () => void
}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const run = (action: () => Promise<void>) => async () => {
    setBusy(true)
    setError("")
    try {
      await action()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="alert"
      className="mx-5 mb-4 flex flex-col gap-2 border border-destructive/40 bg-destructive/5 p-3 text-sm sm:mx-14"
    >
      <p>
        This page was also changed in another tab or device, so your changes
        here haven’t been saved.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={run(async () => {
            const copy = await createCopy(page, saver.draft ?? [])
            if (!copy) return
            discardDocument(page.id, saver)
            await navigate({ to: "/p/$pageId", params: { pageId: copy.id } })
          })}
        >
          Save mine as a copy
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={run(async () => {
            await overwriteDocument(page.id, saver)
          })}
        >
          Overwrite with mine
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            discardDocument(page.id, saver)
            onReload()
          }}
        >
          Discard mine
        </Button>
      </div>
      {error && <p className="text-destructive">{error}</p>}
    </div>
  )
}
