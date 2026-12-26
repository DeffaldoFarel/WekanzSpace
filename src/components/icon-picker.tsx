import {
  memo,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { UploadIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { Emojis, Message } from "@/components/emoji-picker"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { errorMessage } from "@/lib/baseforge"
import { uploadFile } from "@/lib/documents"
import { ICON_TYPES, iconImage } from "@/lib/icon-image"
import {
  ICON_COLORS,
  iconKey,
  iconSetQuery,
  parseIcon,
  searchIcons,
  type IconColor,
} from "@/lib/icons"
import { cn } from "@/lib/utils"

type Props = {
  /** Halaman pemilik gambar yang diunggah. */
  pageId: string
  icon?: string | null
  /** `stay`: pilihannya tetap terbuka. */
  onSelect: (icon: string, stay?: boolean) => void
}

/** Tombol `trigger` yang membuka pilihan emoji, ikon garis, atau unggahan. */
export function IconPicker({
  trigger,
  children,
  onSelect,
  onRemove,
  ...props
}: Props & {
  trigger: ReactElement
  children: React.ReactNode
  onRemove?: () => void
}) {
  const [open, setOpen] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent
        ref={content}
        align="start"
        className="w-84 max-w-[calc(100vw-1rem)] gap-0 p-0"
        // Kotak pencariannya, bukan tab pertama.
        initialFocus={() =>
          content.current?.querySelector<HTMLElement>("[data-autofocus]") ??
          true
        }
      >
        <Panels
          {...props}
          onSelect={(icon, stay) => {
            if (!stay) setOpen(false)
            onSelect(icon)
          }}
          onRemove={
            onRemove &&
            (() => {
              setOpen(false)
              onRemove()
            })
          }
        />
      </PopoverContent>
    </Popover>
  )
}

function Panels({
  pageId,
  icon,
  onSelect,
  onRemove,
}: Props & { onRemove?: () => void }) {
  const current = icon ? parseIcon(icon) : null
  const [tab, setTab] = useState<string>(current?.kind ?? "emoji")
  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-0">
      <div className="flex h-10 items-center justify-between border-b px-2">
        <TabsList variant="line" className="group-data-horizontal/tabs:h-10">
          {[
            ["emoji", "Emoji"],
            ["icon", "Icons"],
            ["image", "Upload"],
          ].map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value}
              className="px-2 group-data-horizontal/tabs:after:bottom-[-3px]"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {onRemove && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Remove icon"
            className="font-normal text-muted-foreground"
            onClick={onRemove}
          >
            Remove
          </Button>
        )}
      </div>
      <TabsContent value="emoji">
        <Emojis onSelect={onSelect} />
      </TabsContent>
      <TabsContent value="icon">
        <LineIcons
          current={current?.kind === "icon" ? current : null}
          onSelect={onSelect}
        />
      </TabsContent>
      <TabsContent value="image">
        <Upload pageId={pageId} onSelect={onSelect} />
      </TabsContent>
    </Tabs>
  )
}

function LineIcons({
  current,
  onSelect,
}: {
  current: { name: string; color: IconColor } | null
  onSelect: Props["onSelect"]
}) {
  const [input, setInput] = useState("")
  const [color, setColor] = useState<IconColor>(current?.color ?? "default")
  const query = useDeferredValue(input.trim())
  const { data, isError } = useQuery(iconSetQuery)
  const client = useQueryClient()
  const groups = data?.ICON_GROUPS
  const found = groups && query ? searchIcons(groups, query) : null
  const pick = (name: string) => onSelect(iconKey(name, color))
  const pickFirst = async (box: HTMLInputElement) => {
    const text = box.value
    if (!text.trim()) return
    const set = await client.ensureQueryData(iconSetQuery).catch(() => null)
    // Sementara menunggu, pilihannya bisa sudah ditutup atau diganti.
    if (!set || !box.isConnected || box.value !== text) return
    const first = searchIcons(set.ICON_GROUPS, text)[0]
    if (first) pick(first[0])
  }
  return (
    <>
      <div className="flex flex-col gap-2 border-b p-2">
        <Input
          autoFocus
          data-autofocus
          aria-label="Search icons"
          placeholder="Search, e.g. “money”"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            void pickFirst(event.currentTarget)
          }}
        />
        <div role="group" aria-label="Icon color" className="flex gap-1">
          {(Object.keys(ICON_COLORS) as IconColor[]).map((name) => (
            <button
              key={name}
              type="button"
              aria-label={`${name[0].toUpperCase()}${name.slice(1)} color`}
              data-tip={name[0].toUpperCase() + name.slice(1)}
              aria-pressed={color === name}
              onClick={() => {
                setColor(name)
                if (current) onSelect(iconKey(current.name, name), true)
              }}
              className={cn(
                "flex size-6 items-center justify-center outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring aria-pressed:ring-1 aria-pressed:ring-foreground/60",
                ICON_COLORS[name]
              )}
            >
              <span className="size-3.5 bg-current" />
            </button>
          ))}
        </div>
      </div>
      <div className={cn("h-64 overflow-y-auto p-2", ICON_COLORS[color])}>
        {isError ? (
          <Message>Couldn’t load icons. Try again later.</Message>
        ) : !groups ? (
          <Message>Loading…</Message>
        ) : found ? (
          found.length > 0 ? (
            <IconGrid icons={found} onPick={pick} current={current?.name} />
          ) : (
            <Message>No icons found.</Message>
          )
        ) : (
          groups.map(({ label, icons }) => (
            <section
              key={label}
              aria-label={label}
              className="pb-2 [content-visibility:auto]"
              style={{
                containIntrinsicSize: `auto ${Math.ceil(icons.length / 9) * 2.2 + 2.5}rem`,
              }}
            >
              <p className="px-1 py-1.5 text-xs text-muted-foreground">
                {label}
              </p>
              <IconGrid icons={icons} onPick={pick} current={current?.name} />
            </section>
          ))
        )}
      </div>
    </>
  )
}

const IconGrid = memo(function IconGrid({
  icons,
  current,
  onPick,
}: {
  icons: (readonly [string, LucideIcon, string])[]
  current?: string
  onPick: (name: string) => void
}) {
  return (
    <div className="grid grid-cols-9">
      {icons.map(([name, Icon]) => {
        const label = name.replaceAll("-", " ")
        return (
          <button
            key={name}
            type="button"
            aria-label={label}
            data-tip={label}
            aria-pressed={current === name}
            onClick={() => onPick(name)}
            className="flex aspect-square items-center justify-center outline-none hover:bg-accent focus-visible:bg-accent aria-pressed:bg-accent"
          >
            <Icon className="size-5" />
          </button>
        )
      })}
    </div>
  )
})

const imageIn = (data: DataTransfer | null) =>
  [...(data?.files ?? [])].find((file) => file.type.startsWith("image/"))

function Upload({
  pageId,
  onSelect,
}: {
  pageId: string
  onSelect: Props["onSelect"]
}) {
  const [uploading, setUploading] = useState(false)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const zone = useRef<HTMLButtonElement>(null)
  const upload = async (file: File) => {
    if (uploading) return
    setUploading(true)
    try {
      const url = await uploadFile(pageId, await iconImage(file))
      // Pilihannya sudah ditutup: berarti batal.
      if (zone.current?.isConnected) onSelect(url)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setUploading(false)
    }
  }
  const latest = useRef(upload)
  useEffect(() => {
    latest.current = upload
  })
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = imageIn(event.clipboardData)
      if (!file) return
      event.preventDefault()
      event.stopPropagation()
      void latest.current(file)
    }
    // Di fase capture, supaya gambarnya tidak masuk ke tulisan di belakangnya.
    window.addEventListener("paste", paste, true)
    return () => window.removeEventListener("paste", paste, true)
  }, [])
  return (
    <div className="p-2">
      <input
        ref={input}
        type="file"
        aria-label="Icon image"
        accept={ICON_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void upload(file)
        }}
      />
      <button
        ref={zone}
        type="button"
        data-autofocus
        disabled={uploading}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setOver(false)
          const file = event.dataTransfer.files[0]
          if (file) void upload(file)
        }}
        className={cn(
          "flex h-40 w-full flex-col items-center justify-center gap-2 border border-dashed text-muted-foreground outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring",
          over && "border-ring bg-accent"
        )}
      >
        <UploadIcon className="size-5" />
        <span className="text-foreground">
          {uploading ? "Uploading…" : "Upload an image"}
        </span>
        {!uploading && <span>or drop or paste one here</span>}
      </button>
      <p className="px-1 pt-2 text-muted-foreground">
        Square images look best. PNG, JPG, WebP, GIF, AVIF, or SVG.
      </p>
    </div>
  )
}
