import { useState, type ReactNode } from "react"
import { isRuleActive, ruleSteps, splitSteps } from "@/lib/automation"
import { updateDatabase, useTables, type Database } from "@/lib/databases"
import {
  assignableColumns,
  changeRules,
  isFilterGroup,
  type FilterGroup,
  type FilterItem,
  type Rule,
} from "@/lib/table"
import {
  Check,
  StepSections,
  isUsable,
  keyed,
  newStep,
  type RowHome,
} from "./button-form"
import { Actions, Heading } from "./dialog-parts"
import { useUnsaved } from "./form-dialog"
import { FilterList } from "./view-controls"

/** Aksi yang berjalan saat sebuah baris berubah, atau baru dibuat. */
export function RuleForm({
  database,
  rule,
  trigger,
  onClose,
}: {
  database: Database
  rule: Rule
  /** Pilihan pemicunya, untuk otomasi baru. */
  trigger?: ReactNode
  onClose: () => void
}) {
  const { id: table, columns } = database
  const isAdded = rule.on === "add"
  const tables = useTables()
  const [home] = useState<RowHome>({ table, rule: true })
  const [{ filters, match }, setWhen] = useState<
    Pick<FilterGroup, "filters" | "match">
  >(
    isFilterGroup(rule.when)
      ? rule.when
      : { match: "all", filters: [rule.when] }
  )
  const [steps, setSteps] = useState(() => {
    const stored = ruleSteps(rule)
    return keyed(stored.length > 0 ? stored : [newStep("fill", home)])
  })
  const [again, setAgain] = useState(rule.again)

  const [only] = filters
  // Satu syarat disimpan seperti dulu, supaya tab yang lama mengenalinya.
  const when: FilterItem =
    !isAdded && filters.length === 1 && !isFilterGroup(only)
      ? only
      : { id: rule.when.id, match, filters }
  const split = splitSteps(
    steps.map(({ step }) => step),
    columns
  )
  const repeatable = !isAdded && split.steps !== undefined
  const result: Rule = {
    id: rule.id,
    ...(isAdded && { on: "add" }),
    when,
    ...split,
    ...(repeatable && again && { again }),
  }
  const written = JSON.stringify(result)
  const [initial] = useState(written)
  useUnsaved(written !== initial)

  const usable = steps.every(({ step }) => isUsable(step, tables, home))
  const complete = isRuleActive(result, columns) && usable
  const save = () => {
    updateDatabase(
      table,
      changeRules((all) =>
        all.some(({ id }) => id === rule.id)
          ? all.map((r) => (r.id === rule.id ? result : r))
          : [...all, result]
      )
    )
    onClose()
  }
  return (
    <>
      <Heading title={trigger ? "New automation" : "Edit automation"} />
      <div className="-m-4 flex flex-col divide-y">
        <div className="flex flex-col gap-3 p-4 text-sm">
          {trigger}
          <div
            role="group"
            aria-label="Conditions"
            className="flex flex-col gap-2"
          >
            <p className="text-muted-foreground">
              {isAdded
                ? filters.length === 0
                  ? "Runs for every new row. Add a filter to pick some."
                  : "Runs for new rows that match as soon as they’re added:"
                : "Runs when a row starts to match:"}
            </p>
            <FilterList
              label="Match"
              place={{ table, hint: "" }}
              columns={assignableColumns(columns)}
              formulas={false}
              filters={filters}
              match={match}
              onMatch={(match) => setWhen((when) => ({ ...when, match }))}
              onChange={(change) =>
                setWhen((when) => ({ ...when, filters: change(when.filters) }))
              }
            />
          </div>
        </div>
        <StepSections
          home={home}
          steps={steps}
          first="Do this"
          onChange={setSteps}
        />
        {repeatable && (
          <div className="flex flex-col gap-1 p-4">
            <Check
              label="Run again if the row matches again later"
              checked={again}
              onChange={setAgain}
            />
            <p className="text-xs text-muted-foreground">
              Otherwise it runs once per row, so changing a row back and forth
              doesn’t add things twice.
            </p>
          </div>
        )}
      </div>
      <Actions
        onClose={onClose}
        note={!complete && "Complete the conditions and actions."}
        disabled={!complete}
        onClick={save}
      >
        Save
      </Actions>
    </>
  )
}
