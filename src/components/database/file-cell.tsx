import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  DownloadIcon,
  LoaderCircleIcon,
  PaperclipIcon,
  UploadIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import { downloadFile, resolveFileUrl, uploadFile } from "@/lib/documents"
import { FILE_SCHEME, fileName, isImage, withName } from "@/lib/file-ref"
import { inNativeApp, sendFile } from "@/lib/native-app"
import { pageCreated } from "@/lib/pages"
import { cn, plural } from "@/lib/utils"
import { cellClass, tagLines } from "./cell-class"
import type { CellProps } from "./cells"
import { useTableLock } from "./table-lock"

const MAX_SIZE = 20 * 1024 * 1024

async function open(url: string, download: boolean) {
  try {
    if (inNativeApp && url.startsWith(FILE_SCHEME)) {
      await sendFile(fileName(url), await downloadFile(url), !download)
      return
    }
    const link = document.createElement("a")
    link.href = await resolveFileUrl(url)
    if (download) link.download = fileName(url)
    else {
      link.target = "_blank"
      link.rel = "noopener"
    }
    link.click()
  } catch (error) {
    toast.error(errorMessage(error))
  }
}

/** Gambarnya sendiri, atau penjepit kertas untuk file lain. */
function Thumbnail({ url, className }: { url: string; className: string }) {
  const image = useQuery({
    queryKey: ["file", url],
    queryFn: () => resolveFileUrl(url),
    enabled: isImage(url),
    staleTime: Infinity,
  })
  return image.data ? (
    <img
      src={image.data}
      alt=""
      draggable={false}
      className={cn("shrink-0 object-cover", className)}
    />
  ) : (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center bg-muted",
        className
      )}
    >
      <PaperclipIcon className="size-3.5 text-muted-foreground" />
    </span>
  )
}

/** Gambar dan file lain milik sebuah baris. */
export function FileCell({
  column,
  value,
  rowName,
  rowId,
  lines = 1,
  onChange,
}: CellProps) {
  const [shown, setShown] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const files = (value ?? []) as string[]
  const locked = useTableLock().rows
  const { appearance } = column
  const imageSize =
    appearance === "large"
      ? "size-24"
      : appearance === "medium" || lines !== 1
        ? "size-12"
        : "size-6"
  /** Isi terbaru saat unggahannya selesai, bukan saat dimulai. */
  const latest = useRef(files)
  useEffect(() => {
    latest.current = files
  })

  const upload = async (list: File[]) => {
    if (!rowId || list.length === 0) return
    const fitting = list.filter((file) => file.size <= MAX_SIZE)
    if (fitting.length < list.length) {
      toast.error("Files can be at most 20 MB.")
    }
    const added: string[] = []
    setUploading((count) => count + fitting.length)
    try {
      await pageCreated(rowId)
      for (const file of fitting) {
        added.push(withName(await uploadFile(rowId, file), file.name))
      }
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setUploading((count) => count - fitting.length)
      if (added.length > 0) onChange([...latest.current, ...added])
    }
  }

  const receive = useEffectEvent((event: Event) => {
    const data =
      event instanceof DragEvent
        ? event.dataTransfer
        : (event as ClipboardEvent).clipboardData
    if (event.type === "dragleave") return setOver(false)
    if (!data?.types.includes("Files")) return
    // Editor di sekeliling tabel tidak boleh ikut mengambil filenya.
    event.preventDefault()
    event.stopPropagation()
    if (locked) return
    if (event.type === "dragover") return setOver(true)
    setOver(false)
    void upload([...data.files])
  })
  useEffect(() => {
    const element = trigger.current!
    const listen = (event: Event) => receive(event)
    const types = ["dragover", "dragleave", "drop"]
    types.forEach((type) => element.addEventListener(type, listen))
    return () =>
      types.forEach((type) => element.removeEventListener(type, listen))
  }, [])
  // Tangkapan layar bisa langsung ditempel selama daftarnya terbuka.
  useEffect(() => {
    if (!shown) return
    const listen = (event: Event) => receive(event)
    document.addEventListener("paste", listen, true)
    return () => document.removeEventListener("paste", listen, true)
  }, [shown])

  return (
    <Popover open={shown} onOpenChange={setShown}>
      <PopoverTrigger
        ref={trigger}
        data-cell
        disabled={locked && files.length === 0}
        aria-label={`${column.name}, ${rowName}: ${files.map(fileName).join(", ") || "empty"}`}
        className={cn(
          cellClass,
          "gap-1",
          tagLines(lines),
          // Gambar yang lebih besar meninggikan barisnya.
          appearance && "h-auto max-h-none min-h-9 py-1.5",
          over && "ring-2 ring-ring ring-inset"
        )}
      >
        {files.map((url) =>
          isImage(url) ? (
            <Thumbnail key={url} url={url} className={imageSize} />
          ) : (
            <span
              key={url}
              className="flex max-w-40 min-w-0 shrink-0 items-center gap-1 bg-muted px-1.5 py-0.5 text-sm"
            >
              <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{fileName(url)}</span>
            </span>
          )
        )}
        {uploading > 0 && (
          <LoaderCircleIcon
            aria-label="Uploading"
            className="size-4 shrink-0 animate-spin text-muted-foreground"
          />
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-1.5 p-2">
        {files.length > 0 && (
          <ul aria-label="Files" className="max-h-64 overflow-y-auto">
            {files.map((url) => {
              const name = fileName(url)
              return (
                <li key={url} className="flex items-center gap-1">
                  <button
                    type="button"
                    data-tip={name}
                    onClick={() => void open(url, false)}
                    className="flex min-w-0 flex-1 items-center gap-2 p-1 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                  >
                    <Thumbnail url={url} className="size-8" />
                    <span className="truncate">{name}</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Download ${name}`}
                    title="Download"
                    onClick={() => void open(url, true)}
                  >
                    <DownloadIcon />
                  </Button>
                  {!locked && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${name}`}
                      title="Remove"
                      onClick={() => {
                        const next = files.filter((other) => other !== url)
                        onChange(next.length > 0 ? next : null)
                      }}
                    >
                      <XIcon />
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void upload([...(event.target.files ?? [])])
            event.target.value = ""
          }}
        />
        {!locked && (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={uploading > 0}
              onClick={() => input.current!.click()}
            >
              <UploadIcon />
              {uploading > 0
                ? `Uploading ${plural(uploading, "file")}…`
                : "Upload files"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Or drop files on the cell, or paste an image here.
            </p>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
