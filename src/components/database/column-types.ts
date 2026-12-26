import {
  CalendarIcon,
  ChartPieIcon,
  CircleChevronDownIcon,
  ClockIcon,
  ClockPlusIcon,
  FingerprintIcon,
  HashIcon,
  CircleDashedIcon,
  LinkIcon,
  MailIcon,
  MousePointerClickIcon,
  PaperclipIcon,
  PhoneIcon,
  SigmaIcon,
  SquareArrowOutUpRightIcon,
  SquareCheckIcon,
  TagsIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react"
import type { Column, ColumnType, StatusGroup } from "@/lib/table"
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
  email: { label: "Email", icon: MailIcon },
  phone: { label: "Phone", icon: PhoneIcon },
  file: { label: "File", icon: PaperclipIcon },
  relation: { label: "Relation", icon: SquareArrowOutUpRightIcon },
  rollup: { label: "Rollup", icon: ChartPieIcon },
  formula: { label: "Formula", icon: SigmaIcon },
  button: { label: "Button", icon: MousePointerClickIcon },
  created: { label: "Created time", icon: ClockPlusIcon },
  updated: { label: "Last edited time", icon: ClockIcon },
  serial: { label: "ID", icon: FingerprintIcon },
}

const status = { label: "Status", icon: CircleDashedIcon }
/** Sebutan dan ikon sebuah kolom. Status disimpan sebagai pilihan biasa. */
export const kindOf = ({
  type,
  status: grouped,
}: Pick<Column, "type" | "status">) =>
  type === "select" && grouped ? status : columnTypes[type]
export const groupNames: Record<StatusGroup, string> = {
  todo: "To-do",
  progress: "In progress",
  done: "Complete",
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
