import { FileTextIcon, TableIcon } from "lucide-react"
import { useDatabaseIds } from "@/lib/databases"

export function PageIcon({ pageId }: { pageId: string }) {
  const Icon = useDatabaseIds().has(pageId) ? TableIcon : FileTextIcon
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" />
}
