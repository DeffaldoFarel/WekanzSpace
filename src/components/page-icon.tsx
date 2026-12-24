import { FileTextIcon, TableIcon } from "lucide-react"
import { useDatabaseIds } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"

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
      {page.icon}
    </span>
  ) : null
