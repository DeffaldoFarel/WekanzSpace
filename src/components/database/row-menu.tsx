import type { RefObject } from "react"
import { useNavigate } from "@tanstack/react-router"
import {
  CopyIcon,
  LinkIcon,
  Maximize2Icon,
  SquareCheckIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { errorMessage } from "@/lib/baseforge"
import { copyLink } from "@/lib/copy-link"
import { duplicatePage } from "@/lib/copy-pages"
import type { Row } from "@/lib/table"
import { trashRow } from "./cards"

/** Tindakan atas satu baris, yang dibuka dari pegangan atau tombolnya. */
export function RowMenu({
  row: { page },
  anchor,
  onClose,
  onSelect,
}: {
  row: Row
  anchor: RefObject<HTMLElement | null>
  onClose: () => void
  onSelect?: () => void
}) {
  const navigate = useNavigate()
  const duplicate = async () => {
    try {
      await duplicatePage(page.id)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent
        anchor={anchor}
        finalFocus={anchor}
        className="w-48"
        aria-label={`Actions for ${page.title || "Untitled"}`}
      >
        <DropdownMenuItem
          onClick={() =>
            void navigate({ to: "/p/$pageId", params: { pageId: page.id } })
          }
        >
          <Maximize2Icon />
          Open as full page
        </DropdownMenuItem>
        {onSelect && (
          <DropdownMenuItem onClick={onSelect}>
            <SquareCheckIcon />
            Select
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void copyLink(page.id)}>
          <LinkIcon />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void duplicate()}>
          <CopyIcon />
          Duplicate
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => void trashRow(page)}
        >
          <Trash2Icon />
          Move to Trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
