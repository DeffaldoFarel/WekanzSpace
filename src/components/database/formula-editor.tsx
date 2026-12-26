import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react"
import { CircleHelpIcon, ListIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  accept,
  pairTyped,
  piecesOf,
  suggestionsFor,
  typingAt,
  type Change,
  type Piece,
  type Suggestion,
} from "@/lib/formula-typing"
import { cn } from "@/lib/utils"
import { Signature, SuggestionDetail, SuggestionIcon } from "./formula-help"
import type { FormulaDraft } from "./use-formula-draft"

const COLORS: Partial<Record<Piece["kind"], string>> = {
  // Tidak boleh mengubah lebarnya: hurufnya harus tepat di balik kursor.
  column: "bg-(--chart-blue)/20",
  function: "text-(--chart-purple)",
  text: "text-(--chart-green)",
}

/** Rumus yang berwarna, di balik kotak isian yang hurufnya tembus pandang. */
function Colored({
  text,
  pieces,
  caret,
  pair,
  known,
}: {
  text: string
  pieces: Piece[]
  caret: number
  pair?: [number, number]
  known: (reference: string) => boolean
}) {
  return (
    <div
      aria-hidden
      className="col-start-1 row-start-1 px-2.5 py-2 break-words whitespace-pre-wrap"
    >
      {pieces.map(({ kind, from, to, closed }) => {
        const part = text.slice(from, to)
        const typing = from < caret && caret < to
        const missing =
          kind === "column" && closed && !typing && !known(part.slice(1, -1))
        return (
          <span
            key={from}
            className={cn(
              COLORS[kind],
              missing && "bg-destructive/15 text-destructive",
              pair?.includes(from) && "bg-(--chart-yellow)/30"
            )}
          >
            {part}
          </span>
        )
      })}
      {/* Baris terakhir yang masih kosong tetap punya tinggi. */}
      {"\u200b"}
    </div>
  )
}

/** Cara menulis yang tidak bisa ditebak dari sarannya. */
const TIPS = [
  ["[Price] * 2", "Column names go in brackets."],
  ["sum([Orders.Total])", "Reads a column of another table."],
  ['"Done"', "Text goes in quotes."],
  ["1.5", "Decimals use a dot."],
  ["50", "Percents count from 0 to 100, durations in minutes."],
]

/** Kotak rumus dengan warna, hasil langsung, dan saran selama mengetik. */
export function FormulaEditor({
  draft,
  self,
  error,
  status,
  compact = false,
  onSubmit,
}: {
  draft: FormulaDraft
  /** Kolom rumus itu sendiri, yang tidak bisa membaca dirinya. */
  self?: string
  error?: string
  /** Jenis dan contoh hasilnya. */
  status?: string
  /** Rumus yang sudah jadi dibuka tanpa daftar sarannya. */
  compact?: boolean
  onSubmit: () => void
}) {
  const { text, setText, judged, judge } = draft
  const { labels } = draft.sources
  const id = useId()
  const input = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<[number, number]>([
    text.length,
    text.length,
  ])
  const caret = selection[1]
  /** Letak kursor sesudah ketikan terakhir; di tempat lain ia hanya melihat. */
  const [typedAt, setTypedAt] = useState(-1)
  const [dismissed, setDismissed] = useState("")
  const [picked, setPicked] = useState({ key: "", index: 0 })
  const [hovered, setHovered] = useState<Suggestion>()
  const [tips, setTips] = useState(false)
  const [listed, setListed] = useState(!compact || !text.trim())

  // Kursornya di ujung, supaya bisa langsung dilanjutkan.
  useEffect(() => {
    const element = input.current!
    element.setSelectionRange(element.value.length, element.value.length)
  }, [])

  const pieces = useMemo(() => piecesOf(text), [text])
  const typing = useMemo(() => typingAt(text, caret), [text, caret])
  const suggestions = useMemo(() => {
    const { columns, ...others } = draft.sources
    const own = columns.filter((c) => c.id !== self)
    return suggestionsFor(typing, { ...others, columns: own })
  }, [typing, draft.sources, self])

  // Panah, Tab, dan Enter memilih saran hanya di tempat sebuah nilai ditulis.
  const key = `${caret}|${text}`
  const { word, value, call } = typing
  const writing = word !== undefined && typedAt === caret
  const choosing =
    listed &&
    suggestions.length > 0 &&
    dismissed !== key &&
    (writing || (value && !word))
  const moved = picked.key === key
  const index = moved ? Math.min(picked.index, suggestions.length - 1) : 0
  const current = choosing ? suggestions[index] : undefined
  /** Sudah tertulis lengkap: Enter tidak perlu memilihnya lagi. */
  const complete =
    word !== undefined &&
    current !== undefined &&
    (current.kind === "value" || current.kind === "column") &&
    current.label.toLowerCase() === word.query.toLowerCase()

  useEffect(() => {
    list.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" })
  }, [current])

  // Selama rumusnya belum jadi, hasil sebelumnya tetap terlihat.
  const [good, setGood] = useState(status)
  if (status !== undefined && status !== good) setGood(status)
  if (!text.trim() && good !== undefined) setGood(undefined)
  // Kata yang masih punya saran belum salah.
  const wrong = judged && !(current && writing) ? error : undefined

  const apply = ({ from, to, insert, caret }: Change) => {
    const element = input.current!
    element.focus()
    if (insert || from !== to) {
      element.setSelectionRange(from, to)
      // Lewat perintah browser, supaya Ctrl+Z tetap berlaku.
      if (
        !document.execCommand(insert ? "insertText" : "delete", false, insert)
      ) {
        element.setRangeText(insert, from, to, "end")
        setText(element.value)
      }
    }
    element.setSelectionRange(caret, caret)
    setSelection([caret, caret])
    setTypedAt(caret)
  }
  const choose = (suggestion: Suggestion) =>
    apply(accept(text, selection, typing, suggestion))

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return
    const { key: pressed } = event
    const command = event.ctrlKey || event.metaKey
    if (pressed === "Enter" && !event.shiftKey) {
      event.preventDefault()
      if (!command && current && !complete && (writing || moved)) {
        choose(current)
        return
      }
      judge()
      onSubmit()
      return
    }
    if (command || event.altKey) return
    if (current && pressed === "Tab" && !event.shiftKey) {
      event.preventDefault()
      choose(current)
      return
    }
    // Di rumus beberapa baris, panah tetap berpindah baris.
    const vertical = pressed === "ArrowDown" || pressed === "ArrowUp"
    if (current && vertical && (writing || moved || !text.includes("\n"))) {
      event.preventDefault()
      const step = pressed === "ArrowDown" ? 1 : -1
      const count = suggestions.length
      setHovered(undefined)
      setPicked({ key, index: (index + step + count) % count })
      return
    }
    if (current && writing && pressed === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      setDismissed(key)
      return
    }
    const { selectionStart, selectionEnd } = event.currentTarget
    const change = pairTyped(text, [selectionStart, selectionEnd], pressed)
    if (change) {
      event.preventDefault()
      apply(change)
    }
  }

  const detail =
    hovered && suggestions.includes(hovered)
      ? hovered
      : (current ?? suggestions[0])
  return (
    <div className="flex flex-col gap-2">
      <div
        data-invalid={wrong !== undefined || undefined}
        className="grid max-h-48 overflow-y-auto border border-input font-mono text-xs leading-5 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/50 data-invalid:border-destructive dark:bg-input/30"
      >
        <Colored
          text={text}
          pieces={pieces}
          caret={caret}
          pair={typing.pair}
          known={(name) =>
            [...labels.values()].some(
              (label) =>
                label.toLowerCase() ===
                name.replace(/\\(.)/gs, "$1").trim().toLowerCase()
            )
          }
        />
        <textarea
          ref={input}
          autoFocus
          rows={1}
          aria-label="Formula"
          aria-invalid={wrong !== undefined}
          aria-describedby={`${id}-status`}
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-activedescendant={current && `${id}-${current.id}`}
          placeholder="Type a name, a number, or a function"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          maxLength={2000}
          value={text}
          onChange={({ target }) => {
            setListed(true)
            setText(target.value)
            setSelection([target.selectionStart, target.selectionEnd])
            setTypedAt(target.selectionEnd)
          }}
          onSelect={({ currentTarget: { selectionStart, selectionEnd } }) =>
            setSelection([selectionStart, selectionEnd])
          }
          onKeyDown={onKeyDown}
          className="col-start-1 row-start-1 resize-none overflow-hidden bg-transparent px-2.5 py-2 break-words whitespace-pre-wrap text-transparent caret-foreground outline-none selection:bg-(--chart-blue)/30 selection:text-transparent placeholder:text-muted-foreground"
        />
      </div>
      <p
        id={`${id}-status`}
        role="status"
        className={cn(
          "min-h-4 text-xs break-words",
          wrong
            ? "text-destructive"
            : status === undefined && "text-muted-foreground"
        )}
      >
        {wrong ?? status ?? good}
      </p>
      <div className="flex items-start gap-2 border-t pt-2 text-xs text-muted-foreground">
        <div className="min-h-4 min-w-0 flex-1">
          {call ? (
            <span className="flex flex-wrap gap-x-2">
              <span className="text-foreground">
                <Signature {...call} />
              </span>
              {call.info.help}
            </span>
          ) : (
            `${listed ? "Tab inserts a suggestion" : "Type for suggestions"}, Enter saves, Shift+Enter adds a line.`
          )}
        </div>
        {compact && (
          <Button
            variant="ghost"
            size="xs"
            aria-expanded={listed}
            className="-my-1"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setListed(!listed)}
          >
            <ListIcon /> Browse
          </Button>
        )}
        <Button
          variant="ghost"
          size="xs"
          aria-expanded={tips}
          className="-my-1"
          // Kursornya tetap di rumus.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setTips(!tips)}
        >
          <CircleHelpIcon /> Tips
        </Button>
      </div>
      {tips && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border bg-muted/30 p-2 text-xs">
          {TIPS.map(([example, help]) => (
            <Fragment key={example}>
              <dt className="font-mono">{example}</dt>
              <dd className="text-muted-foreground">{help}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {listed && (
        <div className="grid h-[clamp(11rem,34svh,17rem)] grid-cols-2 border text-xs">
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label="Suggestions"
            className="overflow-y-auto border-r"
            onMouseLeave={() => setHovered(undefined)}
          >
            {suggestions.map((suggestion) => {
              const { label } = suggestion
              const selected = suggestion === current
              return (
                <div
                  key={suggestion.id}
                  id={`${id}-${suggestion.id}`}
                  role="option"
                  aria-selected={selected}
                  className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-muted aria-selected:bg-muted"
                  // Kursornya tetap di rumus.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHovered(suggestion)}
                  onClick={() => choose(suggestion)}
                >
                  <SuggestionIcon suggestion={suggestion} />
                  <span className="truncate">
                    {suggestion.kind === "function" ? `${label}()` : label}
                  </span>
                  {selected && (
                    <kbd
                      aria-hidden
                      className="ml-auto border px-1 font-sans text-[0.625rem] text-muted-foreground"
                    >
                      Tab
                    </kbd>
                  )}
                </div>
              )
            })}
            {suggestions.length === 0 && (
              <p className="px-2 py-1 text-muted-foreground">
                {word ? `Nothing matches “${word.query}”.` : "No suggestions."}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5 overflow-y-auto p-2">
            {detail && <SuggestionDetail suggestion={detail} />}
          </div>
        </div>
      )}
    </div>
  )
}
