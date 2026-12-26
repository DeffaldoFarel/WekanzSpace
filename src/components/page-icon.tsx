import { createElement } from "react"
import { useQuery } from "@tanstack/react-query"
import { FileTextIcon, ImageOffIcon, TableIcon } from "lucide-react"
import { useDatabaseIds } from "@/lib/databases"
import { resolveFileUrl } from "@/lib/documents"
import { ICON_COLORS, iconSetQuery, parseIcon } from "@/lib/icons"
import type { Page } from "@/lib/page-tree"
import { cn } from "@/lib/utils"

/** Emoji, ikon garis, atau gambar; besarnya mengikuti ukuran hurufnya. */
export function IconView({ icon }: { icon: string }) {
  const parsed = parseIcon(icon)
  if (parsed.kind === "emoji") return parsed.emoji
  return parsed.kind === "icon" ? (
    <LineIcon name={parsed.name} className={ICON_COLORS[parsed.color]} />
  ) : (
    <ImageIcon url={parsed.url} />
  )
}

const box = "inline-block size-[1.15em] shrink-0 align-[-0.2em]"

function LineIcon({ name, className }: { name: string; className: string }) {
  const { data } = useQuery(iconSetQuery)
  const Icon = data?.ICONS.get(name)
  // Tempatnya sudah ada selama ikonnya dimuat, supaya judulnya tidak bergeser.
  return Icon ? (
    createElement(Icon, { className: cn(box, className) })
  ) : (
    <span className={box} />
  )
}

function ImageIcon({ url }: { url: string }) {
  const { data, isError } = useQuery({
    queryKey: ["icon-image", url],
    queryFn: () => resolveFileUrl(url),
    staleTime: Infinity,
  })
  if (isError) {
    return <ImageOffIcon className={cn(box, "text-muted-foreground")} />
  }
  return data ? (
    <img
      src={data}
      alt=""
      draggable={false}
      className={cn(box, "object-contain")}
    />
  ) : (
    <span className={box} />
  )
}

export function PageIcon({ page }: { page: Pick<Page, "id" | "icon"> }) {
  const isTable = useDatabaseIds().has(page.id)
  if (page.icon) return <PageEmoji page={page} />
  const Icon = isTable ? TableIcon : FileTextIcon
  return <Icon className="page-icon size-3.5 shrink-0 text-muted-foreground" />
}

/** Hanya ikon yang dipilih sendiri; tanpa ikon bawaan. */
export const PageEmoji = ({ page }: { page: Pick<Page, "icon"> }) =>
  page.icon ? (
    <span
      aria-hidden
      className="page-icon inline-flex w-3.5 shrink-0 justify-center text-[0.8125rem] leading-none"
    >
      <IconView icon={page.icon} />
    </span>
  ) : null
