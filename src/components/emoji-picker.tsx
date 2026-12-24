import { memo, useDeferredValue, useState, type ReactElement } from "react"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { loadEmojis, searchEmojis, type Emoji } from "@/lib/emoji"

/** Tombol `trigger` yang membuka pilihan emoji. */
export function EmojiPicker({
  trigger,
  children,
  onSelect,
  onRemove,
}: {
  trigger: ReactElement
  children: React.ReactNode
  onSelect: (emoji: string) => void
  onRemove?: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-0 p-0">
        <Emojis
          onSelect={(emoji) => {
            setOpen(false)
            onSelect(emoji)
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

function Emojis({
  onSelect,
  onRemove,
}: {
  onSelect: (emoji: string) => void
  onRemove?: () => void
}) {
  const [input, setInput] = useState("")
  const query = useDeferredValue(input.trim())
  const { data: groups, isError } = useQuery({
    queryKey: ["emojis"],
    queryFn: loadEmojis,
    staleTime: Infinity,
  })
  const found = groups && query ? searchEmojis(groups, query) : null
  return (
    <>
      <div className="flex gap-1.5 border-b p-2">
        <Input
          autoFocus
          aria-label="Cari emoji"
          placeholder="Cari, misalnya “rumah”"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !found?.[0]) return
            event.preventDefault()
            onSelect(found[0].emoji)
          }}
        />
        {onRemove && (
          <Button variant="outline" onClick={onRemove}>
            Hapus ikon
          </Button>
        )}
      </div>
      <div className="h-64 overflow-y-auto p-2">
        {isError ? (
          <Message>Emoji gagal dimuat. Coba lagi nanti.</Message>
        ) : !groups ? (
          <Message>Memuat…</Message>
        ) : found ? (
          found.length > 0 ? (
            <Grid emojis={found.slice(0, 200)} onSelect={onSelect} />
          ) : (
            <Message>Emoji tidak ditemukan.</Message>
          )
        ) : (
          groups.map((group) => (
            <section
              key={group.label}
              aria-label={group.label}
              // Kelompok di luar layar tidak perlu digambar.
              className="pb-2 [contain-intrinsic-size:auto_16rem] [content-visibility:auto]"
            >
              <p className="px-1 py-1.5 text-xs text-muted-foreground">
                {group.label}
              </p>
              <Grid emojis={group.emojis} onSelect={onSelect} />
            </section>
          ))
        )}
      </div>
    </>
  )
}

const Message = ({ children }: { children: string }) => (
  <p className="p-4 text-center text-xs text-muted-foreground">{children}</p>
)

const Grid = memo(function Grid({
  emojis,
  onSelect,
}: {
  emojis: Emoji[]
  onSelect: (emoji: string) => void
}) {
  return (
    <div className="grid grid-cols-9">
      {emojis.map(({ emoji, words }) => (
        <button
          key={emoji}
          type="button"
          aria-label={emoji}
          title={words}
          onClick={() => onSelect(emoji)}
          className="flex aspect-square items-center justify-center text-xl leading-none outline-none hover:bg-accent focus-visible:bg-accent"
        >
          {emoji}
        </button>
      ))}
    </div>
  )
})
