import { useEffect, useEffectEvent, useState } from "react"
import type { useCreateBlockNote } from "@blocknote/react"
import {
  AppWindowIcon,
  FileTextIcon,
  LinkIcon,
  PanelTopIcon,
} from "lucide-react"
import { Popover, PopoverContent } from "@/components/ui/popover"
import { linkedPage } from "@/lib/blocks"
import { knownEmbed, linkOf } from "@/lib/embeds"
import { cn } from "@/lib/utils"
import { onlyLink, showLink, type LinkKind } from "./link-actions"
import type { Editor } from "./schema"
import { blockElement } from "./use-headings"

export type PastedLink = { block: string; url: string }

type PasteHandler = NonNullable<
  NonNullable<Parameters<typeof useCreateBlockNote>[0]>["pasteHandler"]
>

/** Setelah sebuah alamat ditempel di baris kosong, tawarkan bentuk lainnya. */
export const offerAfterPaste =
  (offer: (link: PastedLink) => void): PasteHandler =>
  ({ event, editor, defaultPasteHandler }) => {
    const text = event.clipboardData?.getData("text/plain").trim() ?? ""
    const handled = defaultPasteHandler()
    if (!/^https?:/i.test(text) || !linkOf(text)) return handled
    const { block } = editor.getTextCursorPosition()
    const url = onlyLink(block)
    // Alamat yang ditempel pada tulisan yang dipilih tetap menjadi tautannya.
    const [link] = (block.content ?? []) as { content?: { text: string }[] }[]
    if (url && link.content?.[0]?.text === text) {
      offer({ block: block.id, url })
    }
    return handled
  }

type Choice = { kind: LinkKind; label: string; icon: typeof LinkIcon }

function choicesFor(url: string): Choice[] {
  const keep: Choice = { kind: "link", label: "Biarkan tautan", icon: LinkIcon }
  if (linkedPage(url)) {
    return [
      keep,
      { kind: "card", label: "Tampilkan judul halaman", icon: FileTextIcon },
    ]
  }
  const known = knownEmbed(url)?.name
  return [
    keep,
    { kind: "card", label: "Kartu pratinjau", icon: PanelTopIcon },
    {
      kind: "embed",
      label: known ? `Sematkan ${known}` : "Sematkan isinya",
      icon: AppWindowIcon,
    },
  ]
}

/** Pilihan di bawah alamat yang baru ditempel. Mengetik terus menutupnya. */
export function PastedLinkMenu({
  editor,
  pasted,
  onClose,
}: {
  editor: Editor
  pasted: PastedLink | undefined
  onClose: () => void
}) {
  return (
    <Popover
      open={pasted !== undefined}
      onOpenChange={(open) => !open && onClose()}
    >
      <PopoverContent
        align="start"
        anchor={() => (pasted && blockElement(editor, pasted.block)) ?? null}
        // Kursor tetap di editor.
        initialFocus={false}
        finalFocus={false}
        className="w-56 p-1"
      >
        {pasted && (
          <Choices
            key={pasted.block + pasted.url}
            url={pasted.url}
            onClose={onClose}
            onChoose={(kind) => {
              onClose()
              if (kind === "link") return
              void showLink(editor, pasted.block, kind, pasted.url)
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}

function Choices({
  url,
  onChoose,
  onClose,
}: {
  url: string
  onChoose: (kind: LinkKind) => void
  onClose: () => void
}) {
  const choices = choicesFor(url)
  const [selected, setSelected] = useState(0)

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const { key } = event
    if (["Shift", "Control", "Alt", "Meta"].includes(key)) return
    const by = { ArrowDown: 1, ArrowUp: -1 }[key]
    if (by) {
      setSelected((selected + by + choices.length) % choices.length)
    } else if (key === "Enter" && selected > 0) {
      onChoose(choices[selected].kind)
    } else {
      onClose()
      // Selain Escape, tombolnya tetap sampai ke editor.
      if (key !== "Escape") return
    }
    event.preventDefault()
    event.stopPropagation()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event)
    window.addEventListener("keydown", listen, { capture: true })
    return () =>
      window.removeEventListener("keydown", listen, { capture: true })
  }, [])

  return (
    <div role="listbox" aria-label="Tampilkan tautan sebagai">
      {choices.map(({ kind, label, icon: Icon }, index) => (
        <button
          key={kind}
          type="button"
          role="option"
          aria-selected={index === selected}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setSelected(index)}
          onClick={() => onChoose(kind)}
          className={cn(
            "flex w-full items-center gap-2 px-2 py-1.5 text-left",
            index === selected && "bg-accent"
          )}
        >
          <Icon className="size-4 shrink-0 text-muted-foreground" /> {label}
        </button>
      ))}
    </div>
  )
}
