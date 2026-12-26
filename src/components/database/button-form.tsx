import { useMemo, useState } from "react"
import { ChevronRightIcon, PlusIcon, SmileIcon, Trash2Icon } from "lucide-react"
import { EmojiPicker } from "@/components/emoji-picker"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { fillableColumns, newAssignment } from "@/lib/automation"
import { isStepReady, type PageButton } from "@/lib/button-steps"
import {
  controlName,
  canFill,
  controlPlace,
  fillableControl,
  type Control,
} from "@/lib/controls"
import { useDatabaseIds, useTables } from "@/lib/databases"
import { nameOf, buildTree, isInTrash, type PageNode } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import {
  OPTION_COLORS,
  allFilters,
  dataColumns,
  isComplete,
  type ButtonLook,
  type Column,
  type FilterItem,
  type OptionColor,
  type Step,
} from "@/lib/table"
import { relatedColumns, type Tables } from "@/lib/tables"
import { builtInTemplates } from "@/lib/templates"
import { cn } from "@/lib/utils"
import { AssignmentList, AssignmentValue } from "./assignment-list"
import { optionColors } from "./cell-class"
import { Actions, Field, Heading } from "./dialog-parts"
import { useUnsaved } from "./form-dialog"
import {
  OptionalFormula,
  formulaProblem,
  type FormulaPlace,
} from "./formula-dialog"
import { StepPicker } from "./step-picker"
import { FilterList } from "./view-controls"

/** Tempat tombolnya: di tiap baris sebuah tabel, atau di sebuah halaman. */
type Home =
  /** `column` kosong selama kolom tombolnya belum ada. */
  { table: string; column?: string } | PageHome
export type PageHome = {
  page: string
  controls: Control[]
  /** Tombol lain di halaman yang sama. */
  buttons: { id: string; button: PageButton }[]
  /**
   * Tabel yang memuat jadwalnya. Langkahnya berjalan di server: tidak ada
   * halaman, dan tidak ada yang bisa dibuka di layar.
   */
  schedule?: string
}
const scheduledIn = (home: Home) => ("page" in home ? home.schedule : undefined)
/** Halaman tombolnya, bila memang ada. */
const pageOf = (home: Home) =>
  "page" in home && home.schedule === undefined ? home.page : undefined

export function newStep(kind: Step["kind"], home: Home): Step {
  const table = scheduledIn(home)
  const open = table === undefined || undefined
  switch (kind) {
    case "fill":
      return { kind, values: [] }
    case "add":
      return { kind, table: table ?? "", values: [] }
    case "change":
      return { kind, table: table ?? "", filters: [], values: [] }
    case "copy":
      return { kind, content: { kind: "set", value: null } }
    case "control":
      return { kind, control: "", content: { kind: "set", value: null } }
    case "page":
      return { kind, parent: pageOf(home) ?? "", open }
    case "copyPage":
      return { kind, page: pageOf(home) ?? "", open }
    case "push":
      return { kind, table, button: "" }
    case "export":
      return { kind, table: "table" in home ? home.table : "" }
    case "open":
    case "reset":
      return { kind }
    default:
      // Di halaman tidak ada "baris ini", jadi tabelnya harus dipilih.
      return "table" in home ? { kind } : { kind, table: table ?? "" }
  }
}

/** Rumus yang dihitung di tempat tombolnya. */
function useOwnPlace(home: Home): FormulaPlace {
  return useMemo(() => {
    if ("table" in home) {
      return {
        table: home.table,
        hint: "Calculated from the row whose button is pressed, such as [Price] * [Quantity].",
      }
    }
    const { controls, values } = controlPlace(home.controls)
    if (home.schedule !== undefined) {
      return {
        button: controls,
        hint: "Can read any table, such as sum([Table.Price]). today() is the day it runs.",
      }
    }
    return {
      button: controls,
      controls: values,
      hint: "Can read any table and the controls on this page, such as sum([Table.Price]).",
    }
  }, [home])
}

/** Rumus yang dihitung di tiap baris `table`, dan bisa membaca tempat tombolnya. */
function targetPlace(own: FormulaPlace, table: string): FormulaPlace {
  return own.table === undefined
    ? {
        ...own,
        table,
        hint: own.controls
          ? "[Name] is the row being checked or changed. [Button page.Name] is a control on this page."
          : "[Name] is the row being checked or changed. today() is the day it runs.",
      }
    : {
        table,
        button: own.table,
        hint: "[Name] is the row being checked or changed. [Button row.Name] is the row whose button is pressed.",
      }
}

/** Tombol yang bisa ditekan: di `table`, atau di tempat tombolnya sendiri. */
function pushable(tables: Tables, home: Home, table?: string) {
  if (table === undefined && "buttons" in home) {
    return home.buttons.map(({ id, button }) => ({ id, name: button.label }))
  }
  const place = table ?? ("table" in home ? home.table : "")
  return tables
    .columns(place)
    .filter(
      (c) =>
        c.type === "button" &&
        !("table" in home && place === home.table && c.id === home.column)
    )
    .map(({ id, name }) => ({ id, name: name || "Untitled" }))
}

/** Tidak ada yang akan membuat tombolnya menolak bekerja. */
export function isUsable(step: Step, tables: Tables, home: Home): boolean {
  if (!isStepReady(step, !("table" in home))) return false
  if (step.kind === "control") {
    return (
      "controls" in home && home.controls.some((c) => c.id === step.control)
    )
  }
  if (step.kind === "reset") {
    return (
      "controls" in home &&
      (step.control === undefined
        ? home.controls.length > 0
        : home.controls.some((c) => c.id === step.control))
    )
  }
  if (
    step.kind === "push" &&
    !pushable(tables, home, step.table).some(({ id }) => id === step.button)
  ) {
    return false
  }
  if (!("table" in step) || step.table === undefined) return true
  const { table } = step
  if (!tables.available().includes(table)) return false
  const filters = "filters" in step ? (step.filters ?? []) : []
  return allFilters(filters).every((filter) =>
    isComplete(filter, tables.columns(table))
  )
}

/** Lebih dari ini tombolnya sulit dimengerti. */
const MAX_STEPS = 10

type StepOf<K extends Step["kind"]> = Extract<Step, { kind: K }>
type StepProps<K extends Step["kind"]> = {
  home: Home
  /** Tempat rumus yang tidak berdiri di baris tabel lain. */
  own: FormulaPlace
  step: StepOf<K>
  onChange: (step: StepOf<K>) => void
}

type Keyed = { key: string; step: Step }
export const keyed = (steps: Step[]): Keyed[] =>
  steps.map((step) => ({ key: crypto.randomUUID(), step }))

/** Langkah-langkah yang dijalankan berurutan, masing-masing bisa diatur. */
export function StepSections({
  home,
  steps,
  first,
  onChange,
}: {
  home: Home
  steps: Keyed[]
  /** Sebutan langkah pertamanya. */
  first: string
  onChange: (steps: Keyed[]) => void
}) {
  const own = useOwnPlace(home)
  const onPage = "page" in home
  const replace = (key: string, step: Step) =>
    onChange(steps.map((s) => (s.key === key ? { key, step } : s)))
  return (
    <>
      {steps.map(({ key, step }, index) => (
        <section
          key={key}
          aria-label={`Action ${index + 1}`}
          className="flex flex-col gap-3 p-4"
        >
          <div className="flex items-end gap-1.5">
            <div className="min-w-0 flex-1">
              <StepPicker
                label={index === 0 ? first : "Then"}
                value={step.kind}
                onPage={onPage}
                scheduled={scheduledIn(home) !== undefined}
                onChange={(kind) => replace(key, newStep(kind, home))}
              />
            </div>
            {steps.length > 1 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove action ${index + 1}`}
                title="Remove action"
                onClick={() => onChange(steps.filter((s) => s.key !== key))}
              >
                <Trash2Icon />
              </Button>
            )}
          </div>
          <StepSettings
            home={home}
            own={own}
            step={step}
            onChange={(next) => replace(key, next)}
          />
        </section>
      ))}
      {steps.length < MAX_STEPS && (
        <div className="px-2 py-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange([
                ...steps,
                ...keyed([newStep(onPage ? "add" : "fill", home)]),
              ])
            }
          >
            <PlusIcon /> Add another action
          </Button>
        </div>
      )}
    </>
  )
}

type Settings = {
  /** Kosong untuk tombol baru di tabel, yang namanya diisi di judul kolomnya. */
  label?: string
  steps: Step[]
  look: ButtonLook
}

export function ButtonForm({
  home,
  button,
  onClose,
  onSave,
}: {
  home: Home
  button: Settings
  onClose: () => void
  onSave: (button: Settings) => void
}) {
  const tables = useTables()
  const own = useOwnPlace(home)
  const onPage = "page" in home
  const [label, setLabel] = useState(button.label)
  const [look, setLook] = useState(button.look)
  const [steps, setSteps] = useState(() => {
    const stored = onPage ? tables.currentSteps(button.steps) : button.steps
    return keyed(
      stored.length > 0 ? stored : [newStep(onPage ? "page" : "fill", home)]
    )
  })
  const ready =
    label?.trim() !== "" &&
    steps.every(({ step }) => isUsable(step, tables, home)) &&
    !(look.disabled && formulaProblem(tables, own, "condition", look.disabled))

  const result: Settings = {
    label: label?.trim(),
    steps: steps.map(({ step }) => step),
    look: tidy(look),
  }
  const written = JSON.stringify(result)
  const [initial] = useState(written)
  useUnsaved(written !== initial)

  return (
    <>
      <Heading title="Button" />
      <div className="-m-4 flex flex-col divide-y">
        {label !== undefined && (
          <div className="p-4">
            <Field label="Button label">
              <Input
                autoFocus={label === ""}
                maxLength={100}
                placeholder={onPage ? "Create today’s note" : undefined}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            </Field>
          </div>
        )}
        <StepSections
          home={home}
          steps={steps}
          first="When pressed"
          onChange={setSteps}
        />
        <LookSettings look={look} own={own} onChange={setLook} />
      </div>
      <Actions
        onClose={onClose}
        disabled={!ready}
        onClick={() => onSave(result)}
      >
        Save
      </Actions>
    </>
  )
}

const MESSAGE: Column = { id: "", name: "Message", type: "text" }

const tidy = (look: ButtonLook): ButtonLook =>
  Object.fromEntries(
    Object.entries(look).filter(([, value]) => value !== undefined)
  )

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

/** Bagian yang jarang diubah: tertutup, dengan ringkasan isinya. */
function Section({
  title,
  summary,
  children,
}: {
  title: string
  summary: (string | false | undefined)[]
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        className="flex h-10 w-full items-center gap-2 px-4 text-xs outline-none hover:bg-muted/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11"
        onClick={() => setOpen(!open)}
      >
        <ChevronRightIcon
          className={cn("size-3.5 shrink-0", open && "rotate-90")}
        />
        <span className="font-medium">{title}</span>
        {!open && (
          <span className="ml-auto truncate text-muted-foreground">
            {summary.filter(Boolean).join(" · ")}
          </span>
        )}
      </button>
      {open && (
        <div className="flex flex-col gap-3 px-4 pt-1 pb-4 text-xs">
          {children}
        </div>
      )}
    </div>
  )
}

function LookSettings({
  look,
  own,
  onChange,
}: {
  look: ButtonLook
  own: FormulaPlace
  onChange: (look: ButtonLook) => void
}) {
  const patch = (change: ButtonLook) => onChange({ ...look, ...change })
  return (
    <>
      <Section
        title="Appearance"
        summary={[
          look.icon,
          look.color && capital(look.color),
          look.size && capital(look.size),
          look.label && "Label from a formula",
        ]}
      >
        <div className="flex items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground">Icon</span>
            <EmojiPicker
              trigger={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Button icon"
                  className={cn(look.icon && "text-base")}
                />
              }
              onSelect={(icon) => patch({ icon })}
              onRemove={
                look.icon ? () => patch({ icon: undefined }) : undefined
              }
            >
              {look.icon ?? <SmileIcon className="text-muted-foreground" />}
            </EmojiPicker>
          </div>
          <Field label="Color">
            <span className="flex items-center gap-1.5">
              <NativeSelect
                value={look.color ?? ""}
                onChange={(event) =>
                  patch({
                    color: (event.target.value || undefined) as
                      OptionColor | undefined,
                  })
                }
              >
                <NativeSelectOption value="">Default</NativeSelectOption>
                {OPTION_COLORS.map((color) => (
                  <NativeSelectOption key={color} value={color}>
                    {capital(color)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {look.color && (
                <span
                  aria-hidden
                  className={cn("size-5", optionColors[look.color])}
                />
              )}
            </span>
          </Field>
          <Field label="Size">
            <NativeSelect
              value={look.size ?? ""}
              onChange={(event) =>
                patch({
                  size: (event.target.value || undefined) as ButtonLook["size"],
                })
              }
            >
              <NativeSelectOption value="small">Small</NativeSelectOption>
              <NativeSelectOption value="">Medium</NativeSelectOption>
              <NativeSelectOption value="large">Large</NativeSelectOption>
            </NativeSelect>
          </Field>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">
            Label from a formula, instead of the text above
          </span>
          <OptionalFormula
            label="Label formula"
            place={own}
            expected="text"
            source={look.label}
            onChange={(label) => patch({ label })}
          />
        </div>
      </Section>
      <Section
        title="Messages"
        summary={[
          look.confirm !== undefined && "Asks first",
          look.message && "Own message",
        ]}
      >
        <label className="flex items-center gap-2">
          <Checkbox
            checked={look.confirm !== undefined}
            onCheckedChange={(checked) =>
              patch({ confirm: checked ? "" : undefined })
            }
          />
          Ask for confirmation first
        </label>
        {look.confirm !== undefined && (
          <Input
            aria-label="Question"
            maxLength={300}
            placeholder="Do you want to run this button?"
            value={look.confirm}
            onChange={(event) => patch({ confirm: event.target.value })}
          />
        )}
        <div
          role="group"
          aria-label="Message when it’s done"
          className="flex flex-col gap-1.5"
        >
          <span className="text-muted-foreground">
            Message when it’s done, instead of the usual one
          </span>
          <span className="flex gap-1.5">
            <AssignmentValue
              place={own}
              column={MESSAGE}
              placeholder="Usual message"
              assignment={look.message ?? { kind: "set", value: null }}
              onChange={(change) => {
                const message = {
                  ...(look.message ?? { kind: "set", value: null }),
                  ...change,
                }
                const empty = message.value === null || message.value === ""
                patch({ message: empty ? undefined : message })
              }}
            />
          </span>
        </div>
      </Section>
      <Section
        title="Advanced"
        summary={[look.disabled && "Disabled by a formula"]}
      >
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">Disable if this is true</span>
          <OptionalFormula
            label="Disable if"
            place={own}
            expected="condition"
            source={look.disabled}
            onChange={(disabled) => patch({ disabled })}
          />
        </div>
      </Section>
    </>
  )
}

function StepSettings({
  step,
  ...props
}: Omit<StepProps<Step["kind"]>, "step" | "onChange"> & {
  step: Step
  onChange: (step: Step) => void
}) {
  const tables = useTables()
  switch (step.kind) {
    case "fill":
      return (
        <AssignmentList
          place={props.own}
          columns={fillableColumns(
            "table" in props.home ? tables.columns(props.home.table) : []
          )}
          assignments={step.values}
          onChange={(values) => props.onChange({ ...step, values })}
        />
      )
    case "add":
      return <AddStep step={step} {...props} />
    case "change":
      return <ChangeStep step={step} {...props} />
    case "duplicate":
    case "delete":
    case "show":
      return <PickStep step={step} {...props} />
    case "export":
      return <ExportStep step={step} {...props} />
    case "push":
      return <PushStep step={step} {...props} />
    case "copyPage":
      return <CopyPageStep step={step} {...props} />
    case "reset":
      return <ResetStep step={step} {...props} />
    case "open":
      return <OpenStep step={step} {...props} />
    case "copy":
      return <CopyStep step={step} {...props} />
    case "page":
      return <PageStep step={step} {...props} />
    case "control":
      return <ControlStep step={step} {...props} />
  }
}

function TableSelect({
  home,
  value,
  label,
  self,
  onChange,
}: {
  label?: string
  home: Home
  /** Undefined berarti baris tombolnya sendiri. */
  value: string | undefined
  /** Sebutan tempat tombolnya sendiri, bila bisa dipilih. */
  self?: string
  onChange: (table: string | undefined) => void
}) {
  const tables = useTables()
  const SELF = "self"
  return (
    <Field label={label ?? (self ? "Which rows" : "Table")}>
      <NativeSelect
        className="w-full"
        value={value ?? (self ? SELF : "")}
        onChange={(event) => {
          const next = event.target.value
          onChange(next === SELF ? undefined : next)
        }}
      >
        {self ? (
          <NativeSelectOption value={SELF}>{self}</NativeSelectOption>
        ) : (
          <NativeSelectOption value="">Select a table…</NativeSelectOption>
        )}
        {tables.available().map((id) => (
          <NativeSelectOption key={id} value={id}>
            {self ? `Rows in ${tables.title(id)}` : tables.title(id)}
            {id === ("table" in home ? home.table : home.schedule) &&
              " (this table)"}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

function TemplateSelect({
  parent,
  value,
  onChange,
}: {
  /** Tabel yang templatenya ditampilkan; tanpa ini, template halaman. */
  parent?: string
  value?: string
  onChange: (template?: string) => void
}) {
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const templates = pages.filter(
    (p) =>
      p.template &&
      !isInTrash(pages, p.id) &&
      (parent === undefined
        ? !(p.parent && databases.has(p.parent))
        : p.parent === parent)
  )
  // Tabel tanpa template tidak perlu ditanya.
  if (parent !== undefined && templates.length === 0 && !value) return null
  const builtIn = parent === undefined ? builtInTemplates : []
  const known = [...builtIn, ...templates].some(({ id }) => id === value)
  return (
    <Field label="Template">
      <NativeSelect
        className="w-full"
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        <NativeSelectOption value="">No template</NativeSelectOption>
        {value && !known && (
          <NativeSelectOption value={value}>
            Deleted template
          </NativeSelectOption>
        )}
        {builtIn.map(({ id, name }) => (
          <NativeSelectOption key={id} value={id}>
            {name}
          </NativeSelectOption>
        ))}
        {templates.map((page) => (
          <NativeSelectOption key={page.id} value={page.id}>
            {nameOf(page)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

const Check = ({
  label,
  checked = false,
  onChange,
}: {
  label: string
  checked?: boolean
  onChange: (checked: true | undefined) => void
}) => (
  <label className="flex items-center gap-2 text-xs">
    <Checkbox
      checked={checked}
      onCheckedChange={(next) => onChange(next || undefined)}
    />
    {label}
  </label>
)

function AddStep({ home, own, step, onChange }: StepProps<"add">) {
  const tables = useTables()
  const between = (table: string) =>
    "table" in home
      ? relatedColumns(tables.columns(home.table)).filter(
          (c) => c.relation?.table === table
        )
      : []
  const relations = between(step.table)
  return (
    <>
      <TableSelect
        home={home}
        value={step.table}
        onChange={(table = "") => {
          // Relasi di antara keduanya hampir selalu yang dimaksud. Di tabel
          // yang sama, baris barunya menjadi bagian baris ini.
          const found = between(table)
          const link = (
            ("table" in home &&
              table === home.table &&
              found.find((c) => c.relation?.column)) ||
            found[0]
          )?.id
          onChange({ kind: "add", table, values: [], link, open: step.open })
        }}
      />
      {relations.length > 0 && (
        <Field label="Link the new row to this one">
          <NativeSelect
            className="w-full"
            value={step.link ?? ""}
            onChange={(event) =>
              onChange({ ...step, link: event.target.value || undefined })
            }
          >
            <NativeSelectOption value="">Don’t link</NativeSelectOption>
            {relations.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                In “{c.name || "Untitled"}”
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}
      {step.table && (
        <>
          <TemplateSelect
            parent={step.table}
            value={step.template}
            onChange={(template) => onChange({ ...step, template })}
          />
          <AssignmentList
            place={own}
            columns={fillableColumns(tables.columns(step.table))}
            assignments={step.values}
            onChange={(values) => onChange({ ...step, values })}
          />
          {scheduledIn(home) === undefined && (
            <Check
              label="Open the new row"
              checked={step.open}
              onChange={(open) => onChange({ ...step, open })}
            />
          )}
        </>
      )}
    </>
  )
}

/** Syarat yang memilih baris-barisnya. */
function RowFilter({
  label,
  matching,
  every,
  some,
  place,
  columns,
  step,
  onChange,
}: {
  label: string
  /** Di depan pilihan "all conditions". */
  matching: string
  /** Penjelasan tanpa syarat, dan dengan syarat. */
  every: string
  some: string
  place: FormulaPlace
  columns: Column[]
  step: Pick<StepOf<"delete">, "filters" | "match">
  onChange: (change: Pick<StepOf<"delete">, "filters" | "match">) => void
}) {
  const { filters = [], match = "all" } = step
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-2 text-xs"
    >
      <p className="text-muted-foreground">
        {filters.length === 0 ? every : some}
      </p>
      <FilterList
        label={matching}
        place={place}
        columns={dataColumns(columns)}
        filters={filters}
        match={match}
        onMatch={(next) => onChange({ match: next })}
        onChange={(change: (all: FilterItem[]) => FilterItem[]) =>
          onChange({ filters: change(filters) })
        }
      />
    </div>
  )
}

function ChangeStep({ home, own, step, onChange }: StepProps<"change">) {
  const tables = useTables()
  const { table, values } = step
  const columns = tables.columns(table)
  const place = targetPlace(own, table)
  return (
    <>
      <TableSelect
        home={home}
        value={table}
        onChange={(next = "") =>
          onChange({ kind: "change", table: next, filters: [], values: [] })
        }
      />
      {table && (
        <>
          <RowFilter
            label="Rows to change"
            matching="Change rows that match"
            every="Every row in the table is changed. Add a filter to pick some."
            some="Only rows that match are changed."
            place={place}
            columns={columns}
            step={step}
            onChange={(change) => onChange({ ...step, ...change })}
          />
          <AssignmentList
            place={place}
            columns={fillableColumns(columns)}
            assignments={values}
            onChange={(next) => onChange({ ...step, values: next })}
          />
          <Check
            label="If no row matches, add one"
            checked={step.orAdd}
            onChange={(orAdd) => onChange({ ...step, orAdd })}
          />
          {step.orAdd &&
            allFilters(step.filters).some((f) => f.formula !== undefined) && (
              <p className="text-xs text-muted-foreground">
                Also fill the columns your formula condition checks, so the new
                row is found next time.
              </p>
            )}
        </>
      )}
    </>
  )
}

const PICKED = {
  duplicate: {
    label: "Rows to duplicate",
    matching: "Duplicate rows that match",
    every: "Every row in the table is duplicated. Add a filter to pick some.",
    some: "Only rows that match are duplicated.",
  },
  delete: {
    label: "Rows to delete",
    matching: "Delete rows that match",
    every: "Every row in the table goes to Trash. Add a filter to pick some.",
    some: "Only rows that match go to Trash.",
  },
  show: {
    label: "Row to open",
    matching: "Open a row that matches",
    every: "Opens the first row of the table. Add a filter to pick another.",
    some: "Opens the first row that matches.",
  },
}

function PickStep({
  home,
  own,
  step,
  onChange,
}: StepProps<"duplicate" | "delete" | "show">) {
  const tables = useTables()
  const { kind, table } = step
  return (
    <>
      <TableSelect
        home={home}
        value={table}
        self={"table" in home ? "This row" : undefined}
        onChange={(next) =>
          onChange(next === undefined ? { kind } : { kind, table: next })
        }
      />
      {table && (
        <RowFilter
          {...PICKED[kind]}
          place={targetPlace(own, table)}
          columns={tables.columns(table)}
          step={step}
          onChange={(change) => onChange({ ...step, ...change })}
        />
      )}
    </>
  )
}

function ExportStep({ home, own, step, onChange }: StepProps<"export">) {
  const tables = useTables()
  const { kind, table } = step
  return (
    <>
      <TableSelect
        home={home}
        value={table ?? ""}
        onChange={(next) => onChange({ kind, table: next })}
      />
      {table && (
        <RowFilter
          label="Rows to export"
          matching="Export rows that match"
          every="Every row in the table is exported. Add a filter to pick some."
          some="Only rows that match are exported."
          place={targetPlace(own, table)}
          columns={tables.columns(table)}
          step={step}
          onChange={(change) => onChange({ ...step, ...change })}
        />
      )}
    </>
  )
}

function PushStep({ home, own, step, onChange }: StepProps<"push">) {
  const tables = useTables()
  const { kind, table, button } = step
  const buttons = pushable(tables, home, table)
  const known = buttons.some(({ id }) => id === button)
  return (
    <>
      <TableSelect
        home={home}
        label="Where the button is"
        value={table}
        self={
          "table" in home
            ? "This row"
            : home.schedule === undefined
              ? "This page"
              : undefined
        }
        onChange={(next) => onChange({ kind, table: next, button: "" })}
      />
      {buttons.length === 0 && !button ? (
        <p className="text-xs text-muted-foreground">
          {table === undefined && !("table" in home)
            ? "This page has no other buttons yet."
            : "This table has no other buttons yet."}
        </p>
      ) : (
        <Field label="Button to press">
          <NativeSelect
            className="w-full"
            value={button}
            onChange={(event) =>
              onChange({ ...step, button: event.target.value })
            }
          >
            <NativeSelectOption value="">Select a button…</NativeSelectOption>
            {button && !known && (
              <NativeSelectOption value={button}>
                Deleted button
              </NativeSelectOption>
            )}
            {buttons.map(({ id, name }) => (
              <NativeSelectOption key={id} value={id}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}
      {table && (
        <RowFilter
          label="Rows to press"
          matching="Press in rows that match"
          every="The button is pressed in every row of the table. Add a filter to pick some."
          some="The button is pressed only in rows that match."
          place={targetPlace(own, table)}
          columns={tables.columns(table)}
          step={step}
          onChange={(change) => onChange({ ...step, ...change })}
        />
      )}
      <p className="text-xs text-muted-foreground">
        Its confirmation isn’t asked, and it’s skipped while disabled.
      </p>
    </>
  )
}

function OpenStep({ home, own, step, onChange }: StepProps<"open">) {
  const tables = useTables()
  const links =
    "table" in home
      ? tables.columns(home.table).filter((c) => c.type === "url")
      : []
  const FORMULA = "formula"
  const isFormula = step.formula !== undefined
  return (
    <>
      <Field label="Link">
        <NativeSelect
          className="w-full"
          value={isFormula ? FORMULA : (step.column ?? "")}
          onChange={(event) => {
            const { value } = event.target
            const { kind, url } = step
            if (value === FORMULA) return onChange({ kind, formula: "" })
            onChange(value ? { kind, column: value } : { kind, url })
          }}
        >
          <NativeSelectOption value="">Always the same</NativeSelectOption>
          {links.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              From “{c.name || "Untitled"}”
            </NativeSelectOption>
          ))}
          <NativeSelectOption value={FORMULA}>
            From a formula
          </NativeSelectOption>
        </NativeSelect>
      </Field>
      {isFormula && (
        <OptionalFormula
          label="Link formula"
          place={own}
          expected="text"
          source={step.formula}
          onChange={(formula = "") => onChange({ ...step, formula })}
        />
      )}
      {!isFormula && !step.column && (
        <Field label="Address">
          <Input
            inputMode="url"
            placeholder="example.com"
            maxLength={2000}
            value={step.url ?? ""}
            onChange={(event) => onChange({ ...step, url: event.target.value })}
          />
        </Field>
      )}
    </>
  )
}

const COPIED: Column = { id: "", name: "Text to copy", type: "text" }

const CopyStep = ({ own, step, onChange }: StepProps<"copy">) => (
  <div role="group" aria-label="Text to copy" className="flex gap-1.5">
    <AssignmentValue
      place={own}
      column={COPIED}
      placeholder="Text"
      assignment={step.content}
      onChange={(change) =>
        onChange({ ...step, content: { ...step.content, ...change } })
      }
    />
  </div>
)

function PageStep({ home, step, onChange }: StepProps<"page">) {
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const scheduled = scheduledIn(home) !== undefined
  const here = pageOf(home) ?? ""
  const parent = pages.find((p) => p.id === step.parent)
  // Tanpa halaman tempat tombolnya berdiri, induknya dipilih dari daftar.
  const parents = scheduled
    ? listed(buildTree(pages, databases)).filter(
        ({ page }) => !databases.has(page.id)
      )
    : []
  const known = parents.some(({ page }) => page.id === step.parent)
  return (
    <>
      <Field label="Where to put the page">
        <NativeSelect
          className="w-full"
          value={step.parent}
          onChange={(event) =>
            onChange({ ...step, parent: event.target.value })
          }
        >
          {!scheduled && (
            <NativeSelectOption value={here}>
              Under this page
            </NativeSelectOption>
          )}
          {step.parent !== here && parent && !known && (
            <NativeSelectOption value={parent.id}>
              Under {nameOf(parent)}
            </NativeSelectOption>
          )}
          <NativeSelectOption value="">At the top level</NativeSelectOption>
          {parents.map(({ page, depth }) => (
            <NativeSelectOption key={page.id} value={page.id}>
              {"\u00a0\u00a0".repeat(depth)}
              Under {nameOf(page)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <TemplateSelect
        value={step.template}
        onChange={(template) => onChange({ ...step, template })}
      />
      <p className="text-xs text-muted-foreground">
        If the template title contains {"{date}"},{" "}
        {scheduled
          ? "only one page is created per day."
          : "pressing the button twice on the same day opens the existing page."}
      </p>
      {!scheduled && (
        <Check
          label="Open the page"
          checked={step.open}
          onChange={(open) => onChange({ ...step, open })}
        />
      )}
    </>
  )
}

/** Halaman menurut urutannya di sidebar, dengan kedalamannya. */
const listed = (
  nodes: PageNode[],
  depth = 0
): { page: PageNode; depth: number }[] =>
  nodes.flatMap((page) => [
    { page, depth },
    ...listed(page.children, depth + 1),
  ])

function CopyPageStep({ home, step, onChange }: StepProps<"copyPage">) {
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const here = pageOf(home)
  const choices = listed(buildTree(pages, databases)).filter(
    ({ page }) => page.id !== here
  )
  const known =
    step.page === here || choices.some(({ page }) => page.id === step.page)
  return (
    <>
      <Field label="Page to duplicate">
        <NativeSelect
          className="w-full"
          value={step.page}
          onChange={(event) => onChange({ ...step, page: event.target.value })}
        >
          {here !== undefined ? (
            <NativeSelectOption value={here}>This page</NativeSelectOption>
          ) : (
            <NativeSelectOption value="">Select a page…</NativeSelectOption>
          )}
          {step.page && !known && (
            <NativeSelectOption value={step.page}>
              Deleted page
            </NativeSelectOption>
          )}
          {choices.map(({ page, depth }) => (
            <NativeSelectOption key={page.id} value={page.id}>
              {"\u00a0\u00a0".repeat(depth)}
              {nameOf(page)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <p className="text-xs text-muted-foreground">
        The copy goes right below the page, with its subpages, tables, and
        files.
      </p>
      {scheduledIn(home) === undefined && (
        <Check
          label="Open the copy"
          checked={step.open}
          onChange={(open) => onChange({ ...step, open })}
        />
      )}
    </>
  )
}

const NO_CONTROLS = (
  <p className="text-xs text-muted-foreground">
    This page has no controls yet. Type / in the text to add one, such as a
    slider or a checkbox.
  </p>
)

function ResetStep({ home, step, onChange }: StepProps<"reset">) {
  const controls = "controls" in home ? home.controls : []
  const { kind, control } = step
  if (controls.length === 0) return NO_CONTROLS
  return (
    <>
      <Field label="Control">
        <NativeSelect
          className="w-full"
          value={control ?? ""}
          onChange={(event) =>
            onChange({ kind, control: event.target.value || undefined })
          }
        >
          <NativeSelectOption value="">
            All controls on this page
          </NativeSelectOption>
          {control && !controls.some((c) => c.id === control) && (
            <NativeSelectOption value={control}>
              Deleted control
            </NativeSelectOption>
          )}
          {controls.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {controlName(c)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <p className="text-xs text-muted-foreground">
        Goes back to the starting value. Click a control’s name to set it.
      </p>
    </>
  )
}

function ControlStep({ home, own, step, onChange }: StepProps<"control">) {
  const controls = "controls" in home ? home.controls : []
  const columns = controls.filter(canFill).map(fillableControl)
  const column = columns.find((c) => c.id === step.control)
  if (controls.length === 0) return NO_CONTROLS
  return (
    <>
      <Field label="Control">
        <NativeSelect
          className="w-full"
          value={column?.id ?? ""}
          onChange={(event) => {
            const next = columns.find((c) => c.id === event.target.value)
            if (!next) return
            const { kind, value } = newAssignment(next)
            onChange({
              kind: "control",
              control: next.id,
              content: { kind, value },
            })
          }}
        >
          <NativeSelectOption value="">Select a control…</NativeSelectOption>
          {columns.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {column && (
        <div
          role="group"
          aria-label={`${column.name} value`}
          className="flex gap-1.5"
        >
          <AssignmentValue
            key={column.id}
            place={own}
            column={column}
            assignment={step.content}
            onChange={(change) =>
              onChange({ ...step, content: { ...step.content, ...change } })
            }
          />
        </div>
      )}
    </>
  )
}
