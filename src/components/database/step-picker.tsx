import { useId, useState } from "react"
import {
  ChevronDownIcon,
  ClipboardIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
  FileDownIcon,
  FilePlusIcon,
  FilesIcon,
  ListPlusIcon,
  Maximize2Icon,
  MousePointerClickIcon,
  PencilIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  SquarePenIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { Step } from "@/lib/table"
import { SearchMenu } from "./search-menu"

type Action = {
  label: string
  icon: LucideIcon
  /** Sebutan lain yang mungkin dicari. */
  also: string
  /** Hanya ada di tombol halaman, atau hanya di tombol baris. */
  only?: "page" | "row"
}

const GROUPS: {
  name: string
  actions: Partial<Record<Step["kind"], Action>>
}[] = [
  {
    name: "Rows",
    actions: {
      fill: {
        label: "Fill columns in this row",
        icon: PencilIcon,
        also: "edit set update modify change value",
        only: "row",
      },
      add: {
        label: "Add a row to a table",
        icon: ListPlusIcon,
        also: "new create insert",
      },
      change: {
        label: "Change rows in a table",
        icon: SquarePenIcon,
        also: "edit update modify add or modify upsert",
      },
      duplicate: {
        label: "Duplicate rows",
        icon: CopyPlusIcon,
        also: "copy clone",
      },
      delete: {
        label: "Move rows to Trash",
        icon: Trash2Icon,
        also: "delete remove",
      },
      show: {
        label: "Open a row",
        icon: Maximize2Icon,
        also: "show view",
      },
      export: {
        label: "Export rows to CSV",
        icon: FileDownIcon,
        also: "download file excel spreadsheet",
      },
    },
  },
  {
    name: "Pages",
    actions: {
      page: {
        label: "Create a page",
        icon: FilePlusIcon,
        also: "new add template",
        only: "page",
      },
      copyPage: {
        label: "Duplicate a page",
        icon: FilesIcon,
        also: "copy clone",
      },
    },
  },
  {
    name: "Controls",
    actions: {
      control: {
        label: "Set a control on this page",
        icon: SlidersHorizontalIcon,
        also: "value slider checkbox select",
        only: "page",
      },
      reset: {
        label: "Reset controls on this page",
        icon: RotateCcwIcon,
        also: "clear starting value",
        only: "page",
      },
    },
  },
  {
    name: "Other",
    actions: {
      open: {
        label: "Open a link",
        icon: ExternalLinkIcon,
        also: "url website hyperlink",
      },
      copy: {
        label: "Copy text",
        icon: ClipboardIcon,
        also: "clipboard",
      },
      push: {
        label: "Press other buttons",
        icon: MousePointerClickIcon,
        also: "push click run",
      },
    },
  },
]

const ACTIONS = Object.assign({}, ...GROUPS.map((g) => g.actions)) as Record<
  Step["kind"],
  Action
>

/** Pilihan aksi sebuah langkah tombol, berkelompok dan bisa dicari. */
export function StepPicker({
  label,
  value,
  onPage,
  onChange,
}: {
  label: string
  value: Step["kind"]
  onPage: boolean
  onChange: (kind: Step["kind"]) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const current = ACTIONS[value]
  const place = onPage ? "page" : "row"
  const groups = GROUPS.map(({ name, actions }) => ({
    name,
    items: (Object.entries(actions) as [Step["kind"], Action][])
      .filter(([, action]) => (action.only ?? place) === place)
      .map(([id, { icon: Icon, label, also }]) => ({
        id,
        label,
        also,
        icon: <Icon />,
      })),
  }))
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <span id={`${id}-label`} className="text-muted-foreground">
        {label}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              aria-labelledby={`${id}-label ${id}-value`}
              className="w-full justify-start font-normal"
            />
          }
        >
          <current.icon className="text-muted-foreground" />
          <span id={`${id}-value`} className="flex-1 truncate text-left">
            {current.label}
          </span>
          <ChevronDownIcon className="text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--anchor-width) min-w-64 gap-0 p-0"
        >
          <SearchMenu
            label="Search actions"
            empty="No matching actions."
            groups={groups}
            value={value}
            onSelect={({ id }) => {
              setOpen(false)
              // Memilih yang sama tidak menghapus isiannya.
              if (id !== value) onChange(id)
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
