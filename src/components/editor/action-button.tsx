import { useState } from "react"
import { createReactBlockSpec } from "@blocknote/react"
import { useNavigate } from "@tanstack/react-router"
import { MousePointerClickIcon, SettingsIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import { BUTTON } from "@/lib/blocks"
import { useDatabaseIds, useTables } from "@/lib/databases"
import { isInTrash } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import { useCurrentPage } from "@/lib/row-panel"
import {
  builtInTemplates,
  runPageButton,
  type PageButton,
} from "@/lib/templates"
import { useEditable } from "./use-editable"

type Settings = PageButton & { label: string }

function ActionButton({
  settings,
  editable,
  onChange,
}: {
  settings: Settings
  editable: boolean
  onChange: (settings: Settings) => void
}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const configured = settings.label !== ""
  const [open, setOpen] = useState(editable && !configured)

  const run = async () => {
    setBusy(true)
    try {
      const pageId = await runPageButton(settings)
      if (pageId) await navigate({ to: "/p/$pageId", params: { pageId } })
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        disabled={!editable || !configured || busy}
        onClick={() => void run()}
      >
        <MousePointerClickIcon /> {settings.label || "Tombol baru"}
      </Button>
      {editable && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Atur tombol ${settings.label}`.trim()}
                title="Atur tombol"
              />
            }
          >
            <SettingsIcon />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72">
            <SettingsForm
              settings={settings}
              onSave={(next) => {
                setOpen(false)
                onChange(next)
              }}
            />
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

const Field = ({
  label,
  ...props
}: { label: string } & React.ComponentProps<typeof NativeSelect>) => (
  <label className="flex flex-col gap-1">
    <span className="text-muted-foreground">{label}</span>
    <NativeSelect size="sm" className="w-full" {...props} />
  </label>
)

function SettingsForm({
  settings,
  onSave,
}: {
  settings: Settings
  onSave: (settings: Settings) => void
}) {
  const pageId = useCurrentPage()
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const tables = useTables()
  const [draft, setDraft] = useState(
    settings.label ? settings : { ...settings, target: pageId }
  )
  const isRow = draft.action === "row"
  const templates = pages.filter(
    (p) =>
      p.template &&
      !isInTrash(pages, p.id) &&
      (isRow
        ? p.parent === draft.target
        : !(p.parent && databases.has(p.parent)))
  )
  const parent = pages.find((p) => p.id === draft.target)
  const valid = draft.label.trim() !== "" && (!isRow || draft.target !== "")

  return (
    <form
      className="flex flex-col gap-2.5 text-xs"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) onSave({ ...draft, label: draft.label.trim() })
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground">Tulisan tombol</span>
        <Input
          autoFocus
          maxLength={100}
          placeholder="Buat catatan hari ini"
          value={draft.label}
          onChange={(event) =>
            setDraft({ ...draft, label: event.target.value })
          }
        />
      </label>
      <Field
        label="Saat ditekan"
        value={draft.action}
        onChange={(event) => {
          const action = event.target.value
          setDraft({
            ...draft,
            action,
            source: "",
            target: action === "row" ? "" : pageId,
          })
        }}
      >
        <NativeSelectOption value="page">Buat halaman</NativeSelectOption>
        <NativeSelectOption value="row">
          Tambah baris ke tabel
        </NativeSelectOption>
      </Field>
      {isRow ? (
        <Field
          label="Tabel"
          value={draft.target}
          onChange={(event) =>
            setDraft({ ...draft, target: event.target.value, source: "" })
          }
        >
          <NativeSelectOption value="">Pilih tabel…</NativeSelectOption>
          {tables.available().map((id) => (
            <NativeSelectOption key={id} value={id}>
              {tables.title(id)}
            </NativeSelectOption>
          ))}
        </Field>
      ) : (
        <Field
          label="Letak halamannya"
          value={draft.target}
          onChange={(event) =>
            setDraft({ ...draft, target: event.target.value })
          }
        >
          <NativeSelectOption value={pageId}>
            Di bawah halaman ini
          </NativeSelectOption>
          {draft.target !== pageId && parent && (
            <NativeSelectOption value={parent.id}>
              Di bawah {parent.title || "Tanpa judul"}
            </NativeSelectOption>
          )}
          <NativeSelectOption value="">Di tingkat teratas</NativeSelectOption>
        </Field>
      )}
      <Field
        label="Template"
        value={draft.source}
        onChange={(event) => setDraft({ ...draft, source: event.target.value })}
      >
        <NativeSelectOption value="">Tanpa template</NativeSelectOption>
        {!isRow &&
          builtInTemplates.map(({ id, name }) => (
            <NativeSelectOption key={id} value={id}>
              {name}
            </NativeSelectOption>
          ))}
        {templates.map((page) => (
          <NativeSelectOption key={page.id} value={page.id}>
            {page.title || "Tanpa judul"}
          </NativeSelectOption>
        ))}
      </Field>
      {!isRow && (
        <p className="text-muted-foreground">
          Bila judul templatenya memuat {"{tanggal}"}, menekan tombol dua kali
          di hari yang sama membuka halaman yang sudah ada.
        </p>
      )}
      <Button type="submit" size="sm" className="w-fit" disabled={!valid}>
        Simpan
      </Button>
    </form>
  )
}

export const actionButton = createReactBlockSpec(
  {
    type: BUTTON,
    propSchema: {
      label: { default: "" },
      action: { default: "page", values: ["page", "row"] },
      source: { default: "" },
      target: { default: "" },
    },
    content: "none",
  },
  {
    // Ketikan di pengaturannya bukan urusan editor.
    meta: { selectable: false },
    render: function Button({ block, editor }) {
      return (
        <div contentEditable={false} className="action-button py-1">
          <ActionButton
            settings={block.props}
            editable={useEditable(editor)}
            onChange={({ label, action, source, target }) =>
              editor.updateBlock(block, {
                props: {
                  label,
                  action: action === "row" ? "row" : "page",
                  source,
                  target,
                },
              })
            }
          />
        </div>
      )
    },
    toExternalHTML: () => null,
  }
)
