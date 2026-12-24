import {
  CalendarDaysIcon,
  ChartColumnIcon,
  ChartGanttIcon,
  Columns3Icon,
  LayoutGridIcon,
  ListIcon,
  TableIcon,
  type LucideIcon,
} from "lucide-react"
import type { ViewType } from "@/lib/table"

export const viewTypes: Record<ViewType, { label: string; icon: LucideIcon }> =
  {
    table: { label: "Tabel", icon: TableIcon },
    board: { label: "Kanban", icon: Columns3Icon },
    calendar: { label: "Kalender", icon: CalendarDaysIcon },
    timeline: { label: "Linimasa", icon: ChartGanttIcon },
    list: { label: "Daftar", icon: ListIcon },
    gallery: { label: "Galeri", icon: LayoutGridIcon },
    chart: { label: "Grafik", icon: ChartColumnIcon },
  }
