import { LockIcon } from "lucide-react"
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { lockOf, withLock, type PageLock } from "@/lib/page-layout"
import type { Page } from "@/lib/page-tree"
import { updatePage } from "@/lib/pages"
import { clearUndo } from "@/lib/undo"

type Choice = [lock: PageLock | "", label: string, hint: string]

const PAGE: Choice[] = [
  ["", "Not locked", "Everything can be changed."],
  [
    "text",
    "Text and layout",
    "Controls, buttons, checklists, and tables still work. Text, blocks, and the title stay as they are.",
  ],
  ["all", "Everything", "This page can only be read."],
]
const TABLE: Choice[] = [
  ["", "Not locked", "Everything can be changed."],
  [
    "text",
    "Title and cover",
    "The table still works, and has a lock of its own in Options.",
  ],
  ["all", "Everything", "This page can only be read."],
]

/** Seberapa banyak halaman ini dikunci. */
export function PageLockMenu({
  page,
  isTable,
}: {
  page: Page
  isTable: boolean
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <LockIcon /> Lock page
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-64">
        <DropdownMenuRadioGroup
          value={lockOf(page) ?? ""}
          onValueChange={(lock: PageLock | "") => {
            // Yang dikunci tidak boleh masih bisa diubah dengan Ctrl+Z.
            clearUndo()
            void updatePage(page.id, withLock(page, lock || undefined))
          }}
        >
          {(isTable ? TABLE : PAGE).map(([value, label, hint]) => (
            <DropdownMenuRadioItem
              key={value}
              value={value}
              label={label}
              aria-label={label}
              closeOnClick
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                {label}
                <span className="text-muted-foreground">{hint}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
