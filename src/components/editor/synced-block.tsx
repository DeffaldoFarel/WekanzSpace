import { createContext, lazy, Suspense, useContext, useEffect } from "react"
import { createExtension } from "@blocknote/core"
import { createReactBlockSpec } from "@blocknote/react"
import { Link } from "@tanstack/react-router"
import { CopyIcon, RefreshCwIcon, UnlinkIcon } from "lucide-react"
import { toast } from "sonner"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { useSyncedHosts } from "@/lib/backlinks"
import { errorMessage } from "@/lib/baseforge"
import { useArrival } from "@/lib/use-arrival"
import { blocksToText } from "@/lib/block-text"
import { SYNCED } from "@/lib/blocks"
import { copyFiles } from "@/lib/copy-files"
import type { Blocks } from "@/lib/documents"
import { usePages } from "@/lib/pages"
import { useCurrentPage } from "@/lib/row-panel"
import { holdSynced, synced, useSynced } from "@/lib/synced"
import { cn, plural } from "@/lib/utils"
import { withoutId, type Block } from "./block-actions"
import { Note as DashedNote } from "./database-block"
import { dragBetweenEditors } from "./drag-between"
import { isCreating } from "./new-table"
import type { Editor } from "./schema"
import { enterSynced, type Direction } from "./synced-keys"
import { island } from "./island"
import { useEditable, useUsable } from "./use-editable"

// Editor di dalamnya memakai skema yang memuat blok ini sendiri.
const SyncedEditor = lazy(() => import("./synced-editor"))

/** Synced block yang sedang memuat blok ini, dari luar ke dalam. */
const OuterSynced = createContext<string[]>([])

const ATTRIBUTE = "data-synced-block"

const Note = ({ children }: { children: React.ReactNode }) => (
  <div className="synced-ui">
    <DashedNote>{children}</DashedNote>
  </div>
)

/** Taruh di papan klip; ditempel di mana pun menjadi blok yang sama. */
async function copySynced(id: string) {
  const { current } = synced(id) ?? {}
  const text = current?.state === "ready" ? blocksToText(current.blocks) : ""
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([`<div ${ATTRIBUTE}="${id}"></div>`], {
          type: "text/html",
        }),
        "text/plain": new Blob([text || " "], { type: "text/plain" }),
      }),
    ])
    toast.success("Copied. Paste it on any page to keep both in sync.")
  } catch {
    toast.error("Couldn’t copy. Allow clipboard access and try again.")
  }
}

/** Ganti blok ini dengan salinan biasa dari isinya. */
async function unsync(editor: Editor, block: string, id: string, page: string) {
  const { current } = synced(id) ?? {}
  if (current?.state !== "ready") return
  try {
    const blocks = await copyFiles(current.blocks, page)
    if (!editor.getBlock(block)) return
    editor.replaceBlocks([block], (blocks as Block[]).map(withoutId) as Block[])
  } catch (error) {
    toast.error(errorMessage(error))
  }
}

function Places({ id }: { id: string }) {
  const { data } = useSyncedHosts([id])
  const pages = usePages().data ?? []
  const hosts = (data?.get(id) ?? []).flatMap(
    (host) => pages.find((page) => page.id === host) ?? []
  )
  if (!data) return <Skeleton className="h-4 w-32" />
  return (
    <>
      <p className="px-1 text-muted-foreground">
        Shown on {plural(hosts.length, "page")}. Edits appear everywhere.
      </p>
      <ul>
        {hosts.map((page) => (
          <li key={page.id}>
            <Link
              to="/p/$pageId"
              params={{ pageId: page.id }}
              className="flex h-7 items-center gap-1.5 px-1 outline-none hover:bg-muted focus-visible:bg-muted"
            >
              <PageIcon page={page} />
              <span className="truncate">{page.title || "Untitled"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

function Conflict({ id }: { id: string }) {
  const resolve = (keep: "mine" | "theirs") => () =>
    void synced(id)
      ?.resolve(keep)
      .catch((error) => toast.error(errorMessage(error)))
  return (
    <div
      role="alert"
      className="synced-ui mb-2 flex flex-wrap items-center gap-2 border border-destructive/40 bg-destructive/5 p-2 text-sm"
    >
      <span className="flex-1">
        This synced block was also changed in another tab or device.
      </span>
      <Button size="xs" variant="outline" onClick={resolve("theirs")}>
        Use the other version
      </Button>
      <Button size="xs" variant="outline" onClick={resolve("mine")}>
        Keep mine
      </Button>
    </div>
  )
}

function SyncedContent({
  id,
  block,
  editor,
}: {
  id: string
  block: string
  editor: Editor
}) {
  const editable = useEditable(editor)
  const usable = useUsable(editor)
  const outer = useContext(OuterSynced)
  /** Pemilik file di tempat blok ini berada. */
  const page = useCurrentPage()
  const owner = outer.at(-1) ?? page
  const content = useSynced(id)
  useEffect(() => holdSynced(id), [id])
  const arrival = useArrival(content.state === "loading")

  if (outer.includes(id)) {
    return <Note>A synced block can’t be shown inside itself.</Note>
  }
  if (content.state === "loading") return <Skeleton className="h-12 w-full" />
  if (content.state === "missing") {
    return <Note>This synced block has been deleted.</Note>
  }
  if (content.state === "error") {
    return (
      <Note>
        Couldn’t load this synced block. {errorMessage(content.error)}{" "}
        <button
          type="button"
          className="underline underline-offset-4"
          onClick={() => void synced(id)?.load()}
        >
          Try again
        </button>
      </Note>
    )
  }

  /** Kursor melanjutkan ke blok di luar. */
  const leave = (direction: Direction) => {
    const current = editor.getBlock(block)
    if (!current) return
    const next =
      direction === "down"
        ? (editor.getNextBlock(block) ??
          editor.insertBlocks([{ type: "paragraph" }], current, "after")[0])
        : editor.getPrevBlock(block)
    if (!next) return
    if (next.type === SYNCED) return enterSynced(editor, next.id, direction)
    editor.setTextCursorPosition(next, direction === "down" ? "start" : "end")
    editor.focus()
  }

  return (
    <section
      aria-label="Synced block"
      className={cn("synced-block w-full min-w-0", arrival)}
    >
      <div className="synced-ui flex h-6 items-center gap-0.5 text-xs text-muted-foreground">
        <Popover>
          <PopoverTrigger
            data-tip="Where this is shown"
            aria-description="Where this is shown"
            className="mr-auto flex items-center gap-1 outline-none hover:text-foreground focus-visible:text-foreground"
          >
            <RefreshCwIcon className="size-3" /> Synced
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 gap-1 p-2 text-sm">
            <Places id={id} />
          </PopoverContent>
        </Popover>
        {editable && (
          <div className="synced-tools flex">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Copy synced block"
              title="Copy, to paste on another page"
              onClick={() => void copySynced(id)}
            >
              <CopyIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Unsync"
              title="Unsync: turn this into regular blocks"
              onClick={() => void unsync(editor, block, id, owner)}
            >
              <UnlinkIcon />
            </Button>
          </div>
        )}
      </div>
      {content.status === "conflict" && <Conflict id={id} />}
      <OuterSynced value={[...outer, id]}>
        <Suspense fallback={<Skeleton className="h-12 w-full" />}>
          <SyncedEditor
            id={id}
            blocks={content.blocks as Blocks}
            editable={editable}
            usable={usable}
            onLeave={leave}
          />
        </Suspense>
      </OuterSynced>
    </section>
  )
}

/** Panah masuk ke synced block di sebelahnya, seperti ke blok biasa. */
const enterWithArrows = createExtension(({ editor }) => {
  const enter = (direction: Direction) => () => {
    const view = editor.prosemirrorView
    if (!view?.state.selection.empty || !view.endOfTextblock(direction)) {
      return false
    }
    const { block, nextBlock, prevBlock } = editor.getTextCursorPosition()
    if (direction === "down" && block.children.length > 0) return false
    const target = direction === "down" ? nextBlock : prevBlock
    if (target?.type !== SYNCED) return false
    enterSynced(editor as unknown as Editor, target.id, direction)
    return true
  }
  return {
    key: "enterSynced",
    keyboardShortcuts: { ArrowDown: enter("down"), ArrowUp: enter("up") },
  }
})

export const syncedBlock = createReactBlockSpec(
  {
    type: SYNCED,
    propSchema: { syncedId: { default: "" } },
    content: "none",
  },
  {
    // Isinya punya editor sendiri.
    meta: { selectable: false },
    render: function SyncedBlock({ block, editor }) {
      const { syncedId } = block.props
      return (
        <div {...island} className="w-full min-w-0 outline-none">
          {syncedId ? (
            <SyncedContent
              key={syncedId}
              id={syncedId}
              block={block.id}
              editor={editor as unknown as Editor}
            />
          ) : isCreating(block.id) ? (
            <Skeleton className="h-12 w-full" />
          ) : (
            <Note>This synced block is empty.</Note>
          )}
        </div>
      )
    },
    parse: (element) => {
      const syncedId = element.getAttribute(ATTRIBUTE)
      return syncedId && /^[\w-]+$/.test(syncedId) ? { syncedId } : undefined
    },
    toExternalHTML: ({ block }) => (
      <div {...{ [ATTRIBUTE]: block.props.syncedId }} />
    ),
  },
  [enterWithArrows(), dragBetweenEditors()]
)
