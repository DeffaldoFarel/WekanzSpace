import { useEffect, useId, useRef, useState } from "react"
import { createBlockSpec } from "@blocknote/core"
import {
  createReactBlockSpec,
  useEditorChange,
  useEditorSelectionChange,
} from "@blocknote/react"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { TAB, TABS } from "@/lib/blocks"
import { uniqueName } from "@/lib/table"
import type { Block } from "./block-actions"
import type { Editor } from "./schema"
import { island } from "./island"
import { tabLine } from "./tab-line"
import { useEditable } from "./use-editable"
import { REVEAL } from "./use-headings"

/** Tab yang terakhir dibuka di tiap blok, selama aplikasi belum ditutup. */
const lastOpened = new Map<string, string>()

type Tab = { id: string; title: string }

export const newTab = (title: string) =>
  ({
    type: TAB,
    props: { title },
    children: [{ type: "paragraph" }],
  }) as unknown as Block

const tabsIn = (block: Block | undefined): Tab[] =>
  ((block?.children ?? []) as Block[]).map((tab) => ({
    id: tab.id,
    title: String((tab.props as { title?: string }).title ?? ""),
  }))

/** Tab milik blok `id` tempat kursor berada. */
function tabAtCursor(editor: Editor, id: string): string | undefined {
  let current: Block | undefined = editor.getTextCursorPosition().block
  while (current) {
    const parent: Block | undefined = editor.getParentBlock(current)
    if (parent?.id === id) return current.id
    current = parent
  }
  return undefined
}

function TabsFrame({
  block,
  editor,
  slotRef,
}: {
  block: Block
  editor: Editor
  slotRef: (node: HTMLElement | null) => void
}) {
  const { id } = block
  const editable = useEditable(editor)
  const scope = useId()
  const frame = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [tabs, setTabs] = useState(() => tabsIn(block))
  const [opened, setOpened] = useState(() => lastOpened.get(id))
  const active = tabs.find((tab) => tab.id === opened) ?? tabs[0]

  const show = (tab: string) => {
    lastOpened.set(id, tab)
    setOpened(tab)
  }
  useEditorChange(() => {
    const next = tabsIn(editor.getBlock(id))
    setTabs((current) =>
      JSON.stringify(current) === JSON.stringify(next) ? current : next
    )
  }, editor)
  /** Perpindahan kursor terakhir berasal dari klik di antara blok. */
  const clicked = useRef(false)
  useEffect(() => {
    const onPointerDown = ({ target }: Event) => {
      clicked.current =
        target instanceof Element &&
        editor.domElement?.contains(target) === true &&
        !target.closest("[contenteditable=false]")
    }
    const onKeyDown = () => {
      clicked.current = false
    }
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown, true)
    }
  }, [editor])
  // Mengurungkan atau memilih teks bisa membawa kursor ke tab yang tertutup.
  useEditorSelectionChange(() => {
    // Saat menyisipkan blok di bawahnya, kursor hanya singgah sebentar.
    setTimeout(() => {
      const at = tabAtCursor(editor, id)
      if (!at) return
      // Klik di dekat tabel jatuh ke tulisan terdekat, yang bisa ada di tab
      // yang tidak terlihat. Itu tidak pernah yang dimaksud.
      if (clicked.current && at !== active?.id) editor.blur()
      else show(at)
    })
  }, editor)
  // Tautan ke blok dan kerangka judul membuka tab yang memuatnya.
  useEffect(() => {
    const element = frame.current
    const reveal = ({ target }: Event) => {
      const tab = tabsIn(editor.getBlock(id)).find((tab) =>
        element
          ?.querySelector(`.tab-panel[data-id="${tab.id}"]`)
          ?.contains(target as Node)
      )
      if (!tab) return
      lastOpened.set(id, tab.id)
      setOpened(tab.id)
    }
    element?.addEventListener(REVEAL, reveal)
    return () => element?.removeEventListener(REVEAL, reveal)
  }, [editor, id])

  const open = (tab: string) => {
    show(tab)
    // Kursor tidak boleh tertinggal di tab yang tertutup.
    const first = editor.getBlock(tab)?.children[0]
    if (first && tabAtCursor(editor, id)) editor.setTextCursorPosition(first)
  }
  const add = () => {
    const names = tabs.map(({ title }) => ({ name: title }))
    const [added] = editor.insertBlocks(
      [newTab(uniqueName(`Tab ${tabs.length + 1}`, names))],
      tabs.at(-1)!.id,
      "after"
    )
    show(added.id)
    editor.setTextCursorPosition(added.children[0], "start")
    editor.focus()
  }
  const move = (tab: string, by: 1 | -1) => {
    const block = editor.getBlock(tab)
    const beside = tabs[tabs.findIndex((t) => t.id === tab) + by]
    if (!block || !beside) return
    editor.transact(() => {
      editor.removeBlocks([block])
      editor.insertBlocks([block], beside.id, by < 0 ? "before" : "after")
    })
    show(tab)
  }
  const remove = (tab: string) => {
    const index = tabs.findIndex((t) => t.id === tab)
    open((tabs[index + 1] ?? tabs[index - 1]).id)
    editor.removeBlocks([tab])
  }
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    const next = by && tabs[(index + by + tabs.length) % tabs.length]
    if (!next) return
    event.preventDefault()
    show(next.id)
    list.current?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus()
  }

  const hidden = tabs
    .filter((tab) => tab.id !== active?.id)
    .map((tab) => `[data-tabs="${scope}"] .tab-panel[data-id="${tab.id}"]`)
  return (
    <div ref={frame} className="tabs" data-tabs={scope}>
      {/* Elemen milik editor tidak boleh diubah langsung. */}
      {hidden.length > 0 && (
        <style>{`${hidden.join(",")} { display: none }`}</style>
      )}
      <div
        {...island}
        className="tab-bar flex items-end border-b text-sm outline-none select-none"
      >
        <div
          ref={list}
          role="tablist"
          aria-label="Tabs"
          className="flex min-w-0 flex-wrap"
        >
          {tabs.map((tab, index) => {
            const selected = tab.id === active?.id
            const props = {
              role: "tab",
              "aria-selected": selected,
              "data-tab": tab.id,
              tabIndex: selected ? 0 : -1,
              onKeyDown: (event: React.KeyboardEvent) =>
                onKeyDown(event, index),
              className: `-mb-px flex h-8 max-w-48 items-center gap-1 border-b-2 px-2.5 outline-none hover:bg-muted focus-visible:bg-muted ${
                selected
                  ? "border-foreground font-medium"
                  : "border-transparent text-muted-foreground"
              }`,
            } as const
            const name = (
              <span className="truncate">{tab.title || "Untitled"}</span>
            )
            return selected && editable ? (
              <TabSettings
                key={tab.id}
                trigger={
                  <button
                    type="button"
                    data-tip="Tab settings"
                    aria-description="Tab settings"
                    {...props}
                  >
                    {name}
                    <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                }
                title={tab.title}
                onRename={(title) =>
                  editor.updateBlock(tab.id, {
                    props: { title },
                  } as unknown as Block)
                }
                onMove={(by) => move(tab.id, by)}
                canMove={{ "-1": index > 0, "1": index < tabs.length - 1 }}
                onRemove={tabs.length > 1 ? () => remove(tab.id) : undefined}
              />
            ) : (
              <button
                key={tab.id}
                type="button"
                {...props}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => open(tab.id)}
              >
                {name}
              </button>
            )
          })}
        </div>
        {editable && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Add tab"
            title="Add tab"
            className="ml-0.5 self-center"
            onClick={add}
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      <div ref={slotRef} className="tabs-body" />
    </div>
  )
}

/** Tab yang sedang dibuka. Menekannya membuka nama dan urutannya. */
function TabSettings({
  trigger,
  title,
  onRename,
  onMove,
  canMove,
  onRemove,
}: {
  trigger: React.ReactElement
  title: string
  onRename: (title: string) => void
  onMove: (by: 1 | -1) => void
  canMove: Record<"-1" | "1", boolean>
  onRemove?: () => void
}) {
  const [open, setOpen] = useState(false)
  const item = "w-full justify-start gap-2 font-normal"
  const run = (action: () => void) => () => {
    setOpen(false)
    action()
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align="start" className="w-52 gap-1 p-2">
        <LiveInput
          aria-label="Tab name"
          placeholder="Untitled"
          maxLength={100}
          value={title}
          onType={onRename}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              setOpen(false)
            }
          }}
          className="mb-1"
        />
        <Button
          variant="ghost"
          size="sm"
          className={item}
          disabled={!canMove["-1"]}
          onClick={run(() => onMove(-1))}
        >
          <ArrowLeftIcon /> Move left
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={item}
          disabled={!canMove["1"]}
          onClick={run(() => onMove(1))}
        >
          <ArrowRightIcon /> Move right
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={`${item} text-destructive`}
          disabled={!onRemove}
          onClick={run(() => onRemove?.())}
        >
          <Trash2Icon /> Delete tab
        </Button>
      </PopoverContent>
    </Popover>
  )
}

/** Isi satu tab. Judulnya digambar oleh deretnya. */
export const tab = createBlockSpec(
  {
    type: TAB,
    propSchema: { title: { default: "" } },
    content: "none",
    layoutOnly: true,
    placeable: "namedOnly",
    children: { allow: "blocks", exclude: [TABS] },
  },
  {
    renderFrame: () => {
      const dom = document.createElement("div")
      dom.className = "tab-panel"
      const slot = document.createElement("div")
      dom.append(slot)
      return { dom, slot, update: () => {} }
    },
    toExternalHTML: (block) => {
      const dom = document.createElement("div")
      const title = document.createElement("h3")
      title.textContent = block.props.title || "Untitled"
      const childrenDOM = document.createElement("div")
      dom.append(title, childrenDOM)
      return { dom, childrenDOM }
    },
  },
  [tabLine()]
)

/** Deret tab. Tab yang isinya dikosongkan tetap ada. */
export const tabs = createReactBlockSpec(
  {
    type: TABS,
    propSchema: {},
    content: "none",
    layoutOnly: true,
    children: { allow: [TAB], min: 1, dissolve: false },
  },
  {
    renderFrame: ({ block, editor, slotRef }) => (
      <TabsFrame
        block={block as unknown as Block}
        editor={editor as unknown as Editor}
        slotRef={slotRef}
      />
    ),
    toExternalHTML: ({ childrenRef }) => <div ref={childrenRef} />,
  }
)
