import { syntaxHighlighter } from "@/components/editor/code-colors"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useCreateBlockNote } from "@blocknote/react"
import { BlockNoteView } from "@blocknote/shadcn"
import { toast } from "sonner"
import { initialContent, schema } from "@/components/editor/schema"
import { tellTrashed } from "@/components/editor/use-table-homes"
import { useResolvedTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/baseforge"
import { useArrival } from "@/lib/use-arrival"
import { shownRefs } from "@/lib/blocks"
import {
  loadContent,
  resolveFileUrl,
  restoreVersion,
  type Blocks,
  type OpenedDocument,
} from "@/lib/documents"
import { dictionary } from "@/lib/editor-dictionary"
import { listVersions, loadVersion } from "@/lib/history"
import type { PageLayout } from "@/lib/page-layout"
import { followTables } from "@/lib/table-homes"
import { cn } from "@/lib/utils"

type Props = {
  pageId: string
  font: PageLayout["font"]
  /** Halaman yang dikunci hanya bisa dilihat riwayatnya. */
  editable: boolean
  saver: OpenedDocument["saver"]
  onRestored: () => void
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
})

export function VersionHistory({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85svh] flex-col gap-0 p-0 has-data-short:h-auto sm:max-w-4xl sm:has-data-short:max-w-md">
        <div className="border-b p-4 pr-12">
          <DialogTitle>Page history</DialogTitle>
          <DialogDescription>
            Earlier content is saved automatically while you write, at most
            every 10 minutes.
          </DialogDescription>
        </div>
        <Versions {...props} />
      </DialogContent>
    </Dialog>
  )
}

function Versions({ pageId, font, editable, saver, onRestored }: Props) {
  const [selectedId, setSelectedId] = useState<string>()
  const [busy, setBusy] = useState(false)
  const versions = useQuery({
    queryKey: ["versions", pageId],
    queryFn: () => listVersions(pageId),
    // Selalu tampilkan catatan terbaru setiap kali riwayat dibuka.
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const selected =
    versions.data?.find((v) => v.id === selectedId) ?? versions.data?.[0]
  const content = useQuery({
    queryKey: ["version", selected?.id],
    enabled: selected !== undefined,
    staleTime: Infinity,
    queryFn: () => loadVersion(selected!),
  })

  const listArrival = useArrival(versions.isPending)
  const arrival = useArrival(!content.data)

  const error = versions.error ?? content.error
  if (error) {
    return (
      <div
        data-short
        className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-sm"
      >
        <p>Couldn’t load the history. {errorMessage(error)}</p>
        <Button
          variant="outline"
          onClick={() =>
            void (versions.error ? versions.refetch() : content.refetch())
          }
        >
          Try again
        </Button>
      </div>
    )
  }
  if (versions.isPending) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-4 w-2/5" />
      </div>
    )
  }
  if (!versions.data || !selected) {
    return (
      <p data-short className="p-6 text-center text-sm text-muted-foreground">
        No earlier versions of this page yet.
      </p>
    )
  }

  const restore = async () => {
    if (!content.data) return
    setBusy(true)
    try {
      await saver.flush()
      const { value: previous } = await loadContent(pageId)
      // Bila belum tersimpan, status di atas halaman yang menjelaskannya.
      if (await restoreVersion(pageId, saver, content.data)) {
        followTables({
          page: pageId,
          before: shownRefs(previous),
          after: shownRefs(content.data),
          onTrashed: (tables) => tellTrashed(tables),
        })
        toast.success(
          "Version restored. The previous content is in the history."
        )
      }
      onRestored()
    } catch (reason) {
      toast.error(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col-reverse sm:flex-row",
        listArrival
      )}
    >
      <div
        data-font={font}
        className="page-font page-editor min-h-0 min-w-0 flex-1 overflow-y-auto py-6"
      >
        {content.data ? (
          <div key={selected.id} className={arrival}>
            <Preview blocks={content.data} />
          </div>
        ) : (
          <Skeleton className="mx-14 h-4 w-1/2" />
        )}
      </div>
      <div className="flex max-h-2/5 shrink-0 flex-col border-b sm:max-h-none sm:w-56 sm:border-b-0 sm:border-l">
        <ul aria-label="Version" className="min-h-0 flex-1 overflow-y-auto p-2">
          {versions.data.map((version) => (
            <li key={version.id}>
              <button
                type="button"
                aria-current={version === selected}
                onClick={() => setSelectedId(version.id)}
                className={cn(
                  "h-8 w-full px-2 text-left text-sm hover:bg-muted",
                  version === selected && "bg-muted font-medium"
                )}
              >
                {dateFormat.format(new Date(version.savedAt))}
              </button>
            </li>
          ))}
        </ul>
        <div
          className="border-t p-2"
          // Tombol yang mati tidak menerima kursor; bungkusnya ya.
          data-tip={editable ? undefined : "Unlock the page first"}
        >
          <Button
            className="w-full"
            disabled={busy || !content.data || !editable}
            aria-description={editable ? undefined : "Unlock the page first"}
            onClick={() => void restore()}
          >
            Restore this version
          </Button>
        </div>
      </div>
    </div>
  )
}

function Preview({ blocks }: { blocks: Blocks }) {
  const editor = useCreateBlockNote({
    schema,
    initialContent: initialContent(blocks),
    dictionary,
    resolveFileUrl,
    extensions: [syntaxHighlighter],
  })
  return (
    <BlockNoteView
      editor={editor}
      editable={false}
      theme={useResolvedTheme()}
    />
  )
}
