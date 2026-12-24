import { useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  ImageIcon,
  ImagePlusIcon,
  SmilePlusIcon,
  UploadIcon,
} from "lucide-react"
import { toast } from "sonner"
import { EmojiPicker } from "@/components/emoji-picker"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import {
  COVERS,
  COVER_TYPES,
  coverColor,
  coverKey,
  isCoverFile,
} from "@/lib/covers"
import { resolveFileUrl, uploadFile } from "@/lib/documents"
import type { Page } from "@/lib/page-tree"
import { updatePage } from "@/lib/pages"
import { cn } from "@/lib/utils"

type Props = { page: Page; editable: boolean }

/** Warna atau gambar sampul, memenuhi wadahnya. */
export function CoverImage({ cover }: { cover: string }) {
  const image = useQuery({
    queryKey: ["cover", cover],
    queryFn: () => resolveFileUrl(cover),
    enabled: isCoverFile(cover),
    staleTime: Infinity,
  })
  return (
    <span className="block size-full" style={{ background: coverColor(cover) }}>
      {image.data && (
        <img
          src={image.data}
          alt=""
          draggable={false}
          className="size-full object-cover"
        />
      )}
      {image.isError && (
        <span className="flex h-full items-center justify-center text-xs text-muted-foreground">
          Gambar sampul gagal dimuat.
        </span>
      )}
    </span>
  )
}

/** Sampul selebar halaman. Tidak tampil bila halamannya tidak punya. */
export function PageCover({ page, editable }: Props) {
  const cover = page.cover
  if (!cover) return null
  const remove = async () => {
    if (!(await updatePage(page.id, { cover: null }))) return
    toast("Sampul dihapus.", {
      action: {
        label: "Urungkan",
        onClick: () => void updatePage(page.id, { cover }),
      },
    })
  }
  return (
    <div
      data-testid="cover"
      className="group/cover relative h-36 w-full bg-muted sm:h-48"
    >
      <CoverImage cover={cover} />
      {editable && (
        <div className="absolute right-4 bottom-3 flex gap-1 opacity-0 group-focus-within/cover:opacity-100 group-hover/cover:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
          <CoverPicker
            page={page}
            trigger={
              <Button
                size="sm"
                variant="outline"
                className="bg-background dark:bg-background"
              />
            }
          >
            Ganti sampul
          </CoverPicker>
          <Button
            size="sm"
            variant="outline"
            className="bg-background dark:bg-background"
            onClick={() => void remove()}
          >
            Hapus sampul
          </Button>
        </div>
      )}
    </div>
  )
}

/** Ikon di atas judul, dan tombol untuk menambah yang belum ada. */
export function PageLook({ page, editable }: Props) {
  const setIcon = (icon: string | null) => void updatePage(page.id, { icon })
  const canAdd = editable && (!page.icon || !page.cover)
  return (
    <div className="group/look px-5 sm:px-14">
      {page.icon && (
        <div
          className={cn(
            "relative z-1 -ml-2.5 w-fit text-5xl leading-none",
            page.cover && "-mt-8"
          )}
        >
          {editable ? (
            <EmojiPicker
              trigger={
                <button
                  type="button"
                  aria-label={`Ganti ikon ${page.icon}`}
                  title="Ganti ikon"
                  className="p-1 outline-none hover:bg-foreground/10 focus-visible:ring-1 focus-visible:ring-ring"
                />
              }
              onSelect={setIcon}
              onRemove={() => setIcon(null)}
            >
              {page.icon}
            </EmojiPicker>
          ) : (
            <span className="inline-block p-1">{page.icon}</span>
          )}
        </div>
      )}
      <div className={cn("flex items-center", canAdd ? "h-9" : "h-3")}>
        {canAdd && (
          <div className="-ml-2 flex opacity-0 transition-opacity group-focus-within/look:opacity-100 group-hover/head:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
            {!page.icon && (
              <EmojiPicker trigger={<AddButton />} onSelect={setIcon}>
                <SmilePlusIcon /> Tambah ikon
              </EmojiPicker>
            )}
            {!page.cover && (
              <CoverPicker page={page} trigger={<AddButton />}>
                <ImagePlusIcon /> Tambah sampul
              </CoverPicker>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const AddButton = (props: React.ComponentProps<typeof Button>) => (
  <Button
    variant="ghost"
    size="sm"
    className="font-normal text-muted-foreground"
    {...props}
  />
)

function CoverPicker({
  page,
  trigger,
  children,
}: {
  page: Page
  trigger: React.ReactElement
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const choose = (cover: string) => {
    setOpen(false)
    void updatePage(page.id, { cover })
  }
  const upload = async (file: File) => {
    if (!COVER_TYPES.includes(file.type)) {
      toast.error("Pilih gambar PNG, JPG, WebP, GIF, atau AVIF.")
      return
    }
    setUploading(true)
    try {
      choose(await uploadFile(page.id, file))
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setUploading(false)
    }
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2 p-2">
        <div className="grid grid-cols-4 gap-1.5">
          {Object.entries(COVERS).map(([name, { label, css }]) => (
            <button
              key={name}
              type="button"
              aria-label={`Sampul ${label}`}
              title={label}
              style={{ background: css }}
              className="h-10 outline-none hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => choose(coverKey(name))}
            />
          ))}
        </div>
        <input
          ref={input}
          type="file"
          aria-label="Gambar sampul"
          accept={COVER_TYPES.join(",")}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (file) void upload(file)
          }}
        />
        <Button
          variant="outline"
          disabled={uploading}
          onClick={() => input.current?.click()}
        >
          {uploading ? <ImageIcon /> : <UploadIcon />}
          {uploading ? "Mengunggah…" : "Unggah gambar"}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
