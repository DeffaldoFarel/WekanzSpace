import {
  CalendarDaysIcon,
  Columns3Icon,
  TableIcon,
  type LucideIcon,
} from "lucide-react"
import type { ViewType } from "@/lib/table"

export const viewTypes: Record<ViewType, { label: string; icon: LucideIcon }> =
  {
    table: { label: "Tabel", icon: TableIcon },
    board: { label: "Kanban", icon: Columns3Icon },
    calendar: { label: "Kalender", icon: CalendarDaysIcon },
  }
