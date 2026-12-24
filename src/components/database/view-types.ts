import {
  CalendarDaysIcon,
  ChartColumnIcon,
  ChartGanttIcon,
  ClipboardListIcon,
  Columns3Icon,
  Grid3X3Icon,
  LayoutGridIcon,
  ListIcon,
  TableIcon,
  type LucideIcon,
} from "lucide-react"
import type { ViewType } from "@/lib/table"

export const viewTypes: Record<ViewType, { label: string; icon: LucideIcon }> =
  {
    table: { label: "Table", icon: TableIcon },
    board: { label: "Board", icon: Columns3Icon },
    calendar: { label: "Calendar", icon: CalendarDaysIcon },
    timeline: { label: "Timeline", icon: ChartGanttIcon },
    list: { label: "List", icon: ListIcon },
    gallery: { label: "Gallery", icon: LayoutGridIcon },
    chart: { label: "Chart", icon: ChartColumnIcon },
    pivot: { label: "Pivot table", icon: Grid3X3Icon },
    form: { label: "Form", icon: ClipboardListIcon },
  }
