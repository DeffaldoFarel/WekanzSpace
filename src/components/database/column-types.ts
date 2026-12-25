import {
  CalendarIcon,
  ChartPieIcon,
  CircleChevronDownIcon,
  ClockIcon,
  ClockPlusIcon,
  FingerprintIcon,
  HashIcon,
  LinkIcon,
  MousePointerClickIcon,
  PaperclipIcon,
  SigmaIcon,
  SquareArrowOutUpRightIcon,
  SquareCheckIcon,
  TagsIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react"
import type { ColumnType } from "@/lib/table"
import type { ConfiguredType } from "./computed-dialogs"

export const columnTypes: Record<
  ColumnType,
  { label: string; icon: LucideIcon }
> = {
  title: { label: "Name", icon: TypeIcon },
  text: { label: "Text", icon: TypeIcon },
  number: { label: "Number", icon: HashIcon },
  select: { label: "Select", icon: CircleChevronDownIcon },
  multi: { label: "Multi-select", icon: TagsIcon },
  date: { label: "Date", icon: CalendarIcon },
  checkbox: { label: "Checkbox", icon: SquareCheckIcon },
  url: { label: "URL", icon: LinkIcon },
  file: { label: "File", icon: PaperclipIcon },
  relation: { label: "Relation", icon: SquareArrowOutUpRightIcon },
  rollup: { label: "Rollup", icon: ChartPieIcon },
  formula: { label: "Formula", icon: SigmaIcon },
  button: { label: "Button", icon: MousePointerClickIcon },
  created: { label: "Created time", icon: ClockPlusIcon },
  updated: { label: "Last edited time", icon: ClockIcon },
  serial: { label: "ID", icon: FingerprintIcon },
}

/** Diatur lewat dialognya sendiri. */
export const configuredTypes: ConfiguredType[] = [
  "relation",
  "rollup",
  "formula",
  "button",
]
export const isConfigured = (type: ColumnType): type is ConfiguredType =>
  (configuredTypes as ColumnType[]).includes(type)
export const automaticTypes: ColumnType[] = ["created", "updated", "serial"]
export const simpleTypes = (Object.keys(columnTypes) as ColumnType[]).filter(
  (type) =>
    type !== "title" && !isConfigured(type) && !automaticTypes.includes(type)
)
/** Jenis yang isinya diketik, dan bisa diganti menjadi satu sama lain. */
export const convertibleTypes: ColumnType[] = simpleTypes.filter(
  (type) => type !== "file"
)
