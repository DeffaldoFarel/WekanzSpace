import { useEffect, useRef, useState } from "react"
import { createReactBlockSpec } from "@blocknote/react"
import { useQuery } from "@tanstack/react-query"
import {
  AppWindowIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LinkIcon,
  PanelTopIcon,
  PencilIcon,
  RefreshCwIcon,
  TypeIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { BOOKMARK, EMBED } from "@/lib/blocks"
import { copyUrl } from "@/lib/copy-link"
import { embedOf, hostOf, linkOf, type Embed } from "@/lib/embeds"
import { linkPreview } from "@/lib/link-preview"
import { queryClient } from "@/lib/pages"
import { cn } from "@/lib/utils"
import { showLink, type LinkKind } from "./link-actions"
import type { Editor } from "./schema"
import { island } from "./island"
import { useEditable } from "./use-editable"

const MIN_HEIGHT = 100
const MAX_HEIGHT = 1600
const STEP = 40

const forms = {
  [BOOKMARK]: {
    kind: "card",
    icon: PanelTopIcon,
    label: "Bookmark URL",
    placeholder: "Paste a web address…",
    submit: "Create bookmark",
  },
  [EMBED]: {
    kind: "embed",
    icon: AppWindowIcon,
    label: "Embed URL",
    placeholder: "Paste a YouTube, Google Maps, Spotify, or Figma link…",
    submit: "Embed",
  },
} as const

/** Meminta alamat, untuk blok baru atau saat alamatnya diganti. */
function AddressForm({
  type,
  url,
  autoFocus,
  onSubmit,
  onCancel,
}: {
  type: keyof typeof forms
  url: string
  autoFocus: boolean
  onSubmit: (url: string) => Promise<void>
  onCancel: () => void
}) {
  const { icon: Icon, label, placeholder, submit } = forms[type]
  const [input, setInput] = useState(url)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2 border bg-background p-2 text-xs"
      onSubmit={async (event) => {
        event.preventDefault()
        const link = linkOf(input)
        if (!link) return setError(true)
        setBusy(true)
        await onSubmit(link)
        setBusy(false)
      }}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <Input
        autoFocus={autoFocus}
        aria-label={label}
        aria-invalid={error}
        placeholder={placeholder}
        value={input}
        onChange={(event) => {
          setInput(event.target.value)
          setError(false)
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel()
        }}
        className="min-w-40 flex-1"
      />
      <Button type="submit" size="sm" disabled={busy || !input.trim()}>
        {submit}
      </Button>
      {error && (
        <p role="alert" className="w-full text-destructive">
          This address isn’t valid. Example: https://example.com/page
        </p>
      )}
    </form>
  )
}

type LinkProps = {
  url: string
  title: string
  description: string
  image: string
  icon: string
}

/** Gambar dari situs lain; dihilangkan bila tidak bisa dimuat. */
function RemoteImage({
  src,
  fallback = null,
  ...props
}: { src: string; fallback?: React.ReactNode } & React.ComponentProps<"img">) {
  const [failed, setFailed] = useState("")
  if (!src || failed === src) return fallback
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      // Situsnya tidak perlu tahu dari mana gambarnya dibuka.
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
      {...props}
    />
  )
}

function Card({
  link: { url, title, description, image, icon },
  loading,
}: {
  link: LinkProps
  loading: boolean
}) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      draggable={false}
      className="flex min-h-24 w-full items-stretch border bg-background text-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-1 focus-visible:ring-ring"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <span className="truncate text-sm font-medium">
          {title || hostOf(url)}
        </span>
        <span className="line-clamp-2 text-muted-foreground">
          {loading ? "Loading preview…" : description}
        </span>
        <span className="mt-auto flex items-center gap-1.5 pt-1">
          <RemoteImage
            src={icon}
            className="size-4 shrink-0 object-contain"
            fallback={
              <GlobeIcon className="size-3.5 shrink-0 text-muted-foreground" />
            }
          />
          <span className="truncate text-muted-foreground">{url}</span>
        </span>
      </span>
      <RemoteImage
        src={image}
        className="hidden w-48 shrink-0 border-l object-cover @min-[28rem]:block"
        style={{ height: "7rem" }}
      />
    </a>
  )
}

function Frame({
  embed,
  height,
  editable,
  onResize,
}: {
  embed: Embed
  height: number
  editable: boolean
  onResize: (height: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [dragged, setDragged] = useState<number>()
  const start = useRef({ y: 0, height: 0 })
  const fit = (value: number) =>
    Math.round(Math.min(Math.max(value, MIN_HEIGHT), MAX_HEIGHT))
  const shown = dragged ?? (height || embed.height)
  return (
    <div className="relative w-full" style={{ maxWidth: embed.width }}>
      <div
        ref={box}
        className="w-full overflow-hidden border bg-muted"
        style={shown ? { height: shown } : { aspectRatio: embed.ratio }}
      >
        <iframe
          title={`${embed.name} embed`}
          src={embed.src}
          loading="lazy"
          allow="fullscreen; encrypted-media; picture-in-picture; clipboard-write"
          // Tidak boleh memindahkan halaman ini ke alamat lain.
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
          referrerPolicy="strict-origin-when-cross-origin"
          className={cn(
            "size-full",
            dragged !== undefined && "pointer-events-none"
          )}
        />
      </div>
      {editable && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize embed"
          aria-valuenow={shown}
          tabIndex={0}
          data-tip="Drag to resize, double-click to reset"
          className="group/resize absolute inset-x-0 -bottom-2 flex h-4 cursor-row-resize touch-none items-center justify-center outline-none"
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            const { offsetHeight } = box.current!
            start.current = { y: event.clientY, height: offsetHeight }
            setDragged(offsetHeight)
          }}
          onPointerMove={(event) => {
            if (dragged === undefined) return
            const { y, height } = start.current
            setDragged(fit(height + event.clientY - y))
          }}
          onPointerUp={() => {
            if (dragged === undefined) return
            setDragged(undefined)
            if (dragged !== start.current.height) onResize(dragged)
          }}
          onPointerCancel={() => setDragged(undefined)}
          onDoubleClick={() => onResize(0)}
          onKeyDown={(event) => {
            const by = { ArrowUp: -STEP, ArrowDown: STEP }[event.key]
            if (!by) return
            event.preventDefault()
            onResize(fit(box.current!.offsetHeight + by))
          }}
        >
          <span className="h-1 w-10 bg-foreground/40 opacity-0 transition-opacity group-hover/link:opacity-100 group-hover/resize:bg-foreground group-focus-visible/resize:bg-ring group-focus-visible/resize:opacity-100 pointer-coarse:opacity-100" />
        </div>
      )}
    </div>
  )
}

function LinkMenu({
  type,
  url,
  onShow,
  onEdit,
  onReload,
}: {
  type: keyof typeof forms
  url: string
  onShow: (kind: LinkKind) => void
  onEdit: () => void
  onReload: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Link options"
            title="Link options"
            className="absolute top-2 right-2 bg-background opacity-0 group-hover/link:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 dark:bg-background pointer-coarse:opacity-100"
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          render={<a href={url} target="_blank" rel="noopener noreferrer" />}
        >
          <ExternalLinkIcon /> Open in new tab
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copyUrl(url)}>
          <LinkIcon /> Copy URL
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {type === BOOKMARK ? (
          <DropdownMenuItem onClick={() => onShow("embed")}>
            <AppWindowIcon /> Show as embed
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => onShow("card")}>
            <PanelTopIcon /> Show as bookmark
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => onShow("link")}>
          <TypeIcon /> Turn into plain link
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon /> Replace URL
        </DropdownMenuItem>
        {type === BOOKMARK && (
          <DropdownMenuItem onClick={onReload}>
            <RefreshCwIcon /> Reload preview
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type LinkBlockProps = {
  type: keyof typeof forms
  id: string
  url: string
  title?: string
  editor: Editor
  editable: boolean
  onReload?: () => void
  children: React.ReactNode
}

/** Bingkai yang sama untuk kartu dan sematan: formulir alamat dan menunya. */
function LinkBlock({
  type,
  id,
  url,
  title,
  editor,
  editable,
  onReload = () => {},
  children,
}: LinkBlockProps) {
  const [editing, setEditing] = useState(false)
  const show = (kind: LinkKind, link = url, name = title) =>
    showLink(editor, id, kind, link, name)
  if (editable && (editing || !url)) {
    return (
      <AddressForm
        type={type}
        url={url}
        autoFocus={editing || editor.isFocused()}
        onSubmit={async (link) => {
          if (link !== url) await show(forms[type].kind, link, "")
          setEditing(false)
        }}
        onCancel={() => setEditing(false)}
      />
    )
  }
  if (!url) {
    return (
      <p className="w-full border border-dashed px-3 py-2 text-sm text-muted-foreground">
        No URL yet.
      </p>
    )
  }
  return (
    <>
      {children}
      {editable && (
        <LinkMenu
          type={type}
          url={url}
          onShow={(kind) => void show(kind)}
          onEdit={() => setEditing(true)}
          onReload={onReload}
        />
      )}
    </>
  )
}

const frameClass =
  "link-block group/link @container relative w-full min-w-0 py-1 outline-none"

const plainLink = (url: string, title = "") =>
  url ? (
    <p>
      <a href={url}>{title || url}</a>
    </p>
  ) : null

const NO_PREVIEW = { title: "", description: "", image: "", icon: "" }

export const bookmarkBlock = createReactBlockSpec(
  {
    type: BOOKMARK,
    propSchema: {
      url: { default: "" },
      title: { default: "" },
      description: { default: "" },
      image: { default: "" },
      icon: { default: "" },
      // Pratinjaunya sudah dicari, meskipun situsnya tidak bisa dibaca.
      loaded: { default: false },
    },
    content: "none",
  },
  {
    meta: { selectable: false },
    render: function BookmarkBlock({ block, editor }) {
      const editable = useEditable(editor)
      const { loaded, ...props } = block.props
      const { id } = block
      const given = props.title
      // Isi yang ditempel dari luar bisa membawa alamat apa saja.
      const url = linkOf(props.url) ?? ""
      const { data, isFetching } = useQuery({
        ...linkPreview(url),
        enabled: editable && !loaded && url !== "",
      })
      useEffect(() => {
        if (loaded || data === undefined || !editable) return
        // Judul yang sudah ada tidak hilang hanya karena situsnya tidak terbaca.
        const { title, description, image, icon } = data ?? {
          ...NO_PREVIEW,
          title: given,
        }
        editor.transact((transaction) => {
          // Mengurungkan tidak berhenti di kartu yang belum terisi.
          transaction.setMeta("addToHistory", false)
          editor.updateBlock(id, {
            type: BOOKMARK,
            props: { title, description, image, icon, loaded: true },
          })
        })
      }, [data, loaded, editable, editor, id, given])

      return (
        <div {...island} className={frameClass}>
          <LinkBlock
            type={BOOKMARK}
            id={id}
            url={url}
            title={props.title}
            editor={editor as unknown as Editor}
            editable={editable}
            onReload={() => {
              queryClient.removeQueries(linkPreview(url))
              editor.updateBlock(id, {
                type: BOOKMARK,
                props: { loaded: false },
              })
            }}
          >
            <Card
              link={{
                ...props,
                url,
                image: linkOf(props.image) ?? "",
                icon: linkOf(props.icon) ?? "",
              }}
              loading={isFetching}
            />
          </LinkBlock>
        </div>
      )
    },
    toExternalHTML: ({ block }) =>
      plainLink(linkOf(block.props.url) ?? "", block.props.title),
  }
)

export const embedBlock = createReactBlockSpec(
  {
    type: EMBED,
    propSchema: {
      url: { default: "" },
      // Nol berarti mengikuti ukuran bawaan layanannya.
      height: { default: 0 },
    },
    content: "none",
  },
  {
    meta: { selectable: false },
    render: function EmbedBlock({ block, editor }) {
      const editable = useEditable(editor)
      const { id, props } = block
      const url = linkOf(props.url) ?? ""
      const embed = embedOf(url, location.origin)
      return (
        <div {...island} className={frameClass}>
          <LinkBlock
            type={EMBED}
            id={id}
            url={url}
            editor={editor as unknown as Editor}
            editable={editable}
          >
            {embed ? (
              <Frame
                embed={embed}
                height={props.height}
                editable={editable}
                onResize={(height) =>
                  editor.updateBlock(id, { type: EMBED, props: { height } })
                }
              />
            ) : (
              <Card link={{ ...NO_PREVIEW, url }} loading={false} />
            )}
          </LinkBlock>
        </div>
      )
    },
    toExternalHTML: ({ block }) => plainLink(linkOf(block.props.url) ?? ""),
  }
)
