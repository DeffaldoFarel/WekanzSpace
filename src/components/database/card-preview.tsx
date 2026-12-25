import { useQuery } from "@tanstack/react-query"
import { SquareCheckIcon, SquareIcon } from "lucide-react"
import { CoverImage } from "@/components/page-look"
import { isCoverFile } from "@/lib/covers"
import { resolveThumb } from "@/lib/documents"
import type { PreviewItem } from "@/lib/preview"
import { usePreview } from "@/lib/use-preview"
import { cn } from "@/lib/utils"

/** Gambar di kartu, dalam ukuran kecil. `fit`: utuh, tidak dipotong. */
function CardImage({ url, fit }: { url: string; fit: boolean }) {
  const image = useQuery({
    queryKey: ["thumb", url],
    queryFn: () => resolveThumb(url),
    staleTime: Infinity,
  })
  if (!image.data) return <span className="block size-full" />
  return (
    <img
      src={image.data}
      alt=""
      draggable={false}
      className={cn("size-full", fit ? "object-contain" : "object-cover")}
    />
  )
}

/** Sampul siap pakai berupa warna, atau sebuah gambar. */
export const CardCover = ({ cover, fit }: { cover: string; fit: boolean }) =>
  isCoverFile(cover) ? (
    <CardImage url={cover} fit={fit} />
  ) : (
    <CoverImage cover={cover} />
  )

/** Awal isi halamannya. Yang dimulai dengan gambar hanya menampilkan itu. */
export function CardContent({ page, fit }: { page: string; fit: boolean }) {
  const { data = [] } = usePreview(page)
  const [first] = data
  if (first?.kind === "image") return <CardImage url={first.url} fit={fit} />
  return (
    <span
      data-preview
      className="flex size-full flex-col gap-1 overflow-hidden p-2.5 text-left text-xs text-muted-foreground"
    >
      {data.map((item, index) => (
        <Line key={index} item={item} fit={fit} />
      ))}
    </span>
  )
}

function Line({ item, fit }: { item: PreviewItem; fit: boolean }) {
  if (item.kind === "image") {
    return (
      <span className="block h-32 shrink-0">
        <CardImage url={item.url} fit={fit} />
      </span>
    )
  }
  const { kind, text, number, checked } = item
  const Box = checked ? SquareCheckIcon : SquareIcon
  return (
    <span
      className={cn(
        "flex shrink-0 gap-1.5",
        kind === "heading" && "text-sm font-medium text-foreground",
        kind === "quote" && "border-l-2 pl-2"
      )}
    >
      {kind === "bullet" && <span>•</span>}
      {kind === "number" && <span>{number}.</span>}
      {kind === "check" && <Box className="mt-0.5 size-3 shrink-0" />}
      <span className="min-w-0 wrap-break-word whitespace-pre-line">
        {text}
      </span>
    </span>
  )
}
