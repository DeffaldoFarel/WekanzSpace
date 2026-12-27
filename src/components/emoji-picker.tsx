import {
  memo,
  useDeferredValue,
  useRef,
  useState,
  type ReactElement,
} from "react"
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CarIcon,
  ClockIcon,
  FlagIcon,
  HandIcon,
  HashIcon,
  LeafIcon,
  LightbulbIcon,
  ShuffleIcon,
  SmileIcon,
  TrophyIcon,
  UtensilsIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { loadEmojis, searchEmojis, type Emoji } from "@/lib/emoji"
import { cn } from "@/lib/utils"

const emojisQuery = queryOptions({
  queryKey: ["emojis"],
  queryFn: loadEmojis,
  staleTime: Infinity,
})

const CATEGORIES: Record<string, typeof ClockIcon> = {
  "Frequently used": ClockIcon,
  "Smileys & emotion": SmileIcon,
  People: HandIcon,
  "Animals & nature": LeafIcon,
  "Food & drink": UtensilsIcon,
  "Travel & places": CarIcon,
  Activities: TrophyIcon,
  Objects: LightbulbIcon,
  Symbols: HashIcon,
  Flags: FlagIcon,
}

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
          onSelect={(emoji, stay) => {
            if (!stay) setOpen(false)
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

export function Emojis({
  onSelect,
  onRemove,
}: {
  /** `stay`: pilihannya tetap terbuka. */
  onSelect: (emoji: string, stay?: boolean) => void
  onRemove?: () => void
}) {
  const [input, setInput] = useState("")
  const query = useDeferredValue(input.trim())
  const { data: groups, isError } = useQuery(emojisQuery)
  const found = groups && query ? searchEmojis(groups, query) : null

  const list = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const sections = () => [...(list.current?.children ?? [])] as HTMLElement[]
  const pickRandom = () => {
    // Simbol dan bendera jarang cocok sebagai ikon.
    const all = groups!
      .filter(({ label }) => label !== "Symbols" && label !== "Flags")
      .flatMap((group) => group.emojis)
    onSelect(all[Math.floor(Math.random() * all.length)].emoji, true)
  }

  const client = useQueryClient()
  /** Pilih yang teratas; bila daftarnya belum dimuat, tunggu dulu. */
  const pickFirst = async (box: HTMLInputElement) => {
    const text = box.value
    if (!text.trim()) return
    const all = await client.ensureQueryData(emojisQuery).catch(() => [])
    // Sementara menunggu, pilihannya bisa sudah ditutup atau diganti.
    if (!box.isConnected || box.value !== text) return
    const first = searchEmojis(all, text.trim())[0]
    if (first) onSelect(first.emoji)
  }
  return (
    <>
      <div className="flex gap-1.5 border-b p-2">
        <Input
          autoFocus
          data-autofocus
          aria-label="Search emoji"
          placeholder="Search, e.g. “house”"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            void pickFirst(event.currentTarget)
          }}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Random emoji"
          title="Random emoji"
          disabled={!groups}
          onClick={pickRandom}
        >
          <ShuffleIcon />
        </Button>
        {onRemove && (
          <Button variant="outline" onClick={onRemove}>
            Remove icon
          </Button>
        )}
      </div>
      <div
        ref={list}
        onScroll={({ currentTarget: { scrollTop } }) =>
          !found &&
          setActive(
            Math.max(
              0,
              sections().findLastIndex((s) => s.offsetTop <= scrollTop + 12)
            )
          )
        }
        className="relative h-64 overflow-y-auto p-2"
      >
        {isError ? (
          <Message>Couldn’t load emoji. Try again later.</Message>
        ) : !groups ? (
          <Message>Loading…</Message>
        ) : found ? (
          found.length > 0 ? (
            <Grid emojis={found.slice(0, 200)} onSelect={onSelect} />
          ) : (
            <Message>No emoji found.</Message>
          )
        ) : (
          groups.map((group) => (
            <section
              key={group.label}
              aria-label={group.label}
              // Kelompok di luar layar tidak perlu digambar.
              className="pb-2 [content-visibility:auto]"
              style={{
                containIntrinsicSize: `auto ${Math.ceil(group.emojis.length / 9) * 2.1 + 2.5}rem`,
              }}
            >
              <p className="px-1 py-1.5 text-xs text-muted-foreground">
                {group.label}
              </p>
              <Grid emojis={group.emojis} onSelect={onSelect} />
            </section>
          ))
        )}
      </div>
      {groups && !found && (
        <div className="flex justify-between border-t p-1">
          {groups.map(({ label }, index) => {
            const Icon = CATEGORIES[label] ?? HashIcon
            return (
              <Button
                key={label}
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                title={label}
                aria-current={index === active || undefined}
                className={cn(
                  "w-auto min-w-0 flex-1 px-0 text-muted-foreground",
                  index === active && "bg-accent text-foreground"
                )}
                onClick={() =>
                  list.current?.scrollTo({ top: sections()[index].offsetTop })
                }
              >
                <Icon />
              </Button>
            )
          })}
        </div>
      )}
    </>
  )
}

export const Message = ({ children }: { children: string }) => (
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
          data-tip={words}
          onClick={() => onSelect(emoji)}
          className="flex aspect-square items-center justify-center text-xl leading-none outline-none hover:bg-accent focus-visible:bg-accent"
        >
          {emoji}
        </button>
      ))}
    </div>
  )
})
