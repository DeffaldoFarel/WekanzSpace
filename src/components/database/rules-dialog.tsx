import { useState } from "react"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { isRuleActive, newRule } from "@/lib/automation"
import { updateDatabase, type Database } from "@/lib/databases"
import {
  assignableColumns,
  changeRules,
  needsValue,
  newId,
  operatorsFor,
  type Operator,
  type Rule,
} from "@/lib/table"
import { AssignmentList } from "./assignment-list"
import { Actions, Heading } from "./dialog-parts"
import { FormDialog, useUnsaved } from "./form-dialog"
import { FilterValue } from "./view-controls"

/** Aturan yang mengisi kolom secara otomatis. */
export const RulesDialog = ({
  database,
  open,
  onOpenChange,
}: {
  database: Database
  open: boolean
  onOpenChange: (open: boolean) => void
}) => (
  <FormDialog
    open={open}
    onClose={() => onOpenChange(false)}
    className="sm:max-w-xl"
  >
    <RulesForm database={database} onClose={() => onOpenChange(false)} />
  </FormDialog>
)

function RulesForm({
  database,
  onClose,
}: {
  database: Database
  onClose: () => void
}) {
  const { columns } = database
  const [initial] = useState(database.automations?.rules ?? [])
  const [rules, setRules] = useState(initial)
  useUnsaved(rules !== initial)
  const triggers = assignableColumns(columns)
  const change = (id: string, next: Partial<Rule>) =>
    setRules((all) => all.map((r) => (r.id === id ? { ...r, ...next } : r)))
  const incomplete = rules.some(
    (rule) => !isRuleActive(rule, columns) || rule.then.length === 0
  )

  return (
    <>
      <Heading title="Automations">
        When a row changes, other columns are filled in too. For example, when
        Status becomes Done, set its date to today.
      </Heading>
      {rules.map((rule, index) => {
        const { when } = rule
        const column = triggers.find((c) => c.id === when.column)
        if (!column) return null
        return (
          <section
            key={rule.id}
            aria-label={`Automation ${index + 1}`}
            className="flex flex-col gap-2 border p-3 text-xs"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-10 text-muted-foreground">When</span>
              <NativeSelect
                size="sm"
                aria-label="Trigger column"
                title={column.name}
                className="w-32 sm:w-40"
                value={column.id}
                onChange={(event) =>
                  change(rule.id, {
                    when: newRule(
                      rule.id,
                      triggers.find((c) => c.id === event.target.value)!
                    ).when,
                  })
                }
              >
                {triggers.map((c) => (
                  <NativeSelectOption key={c.id} value={c.id}>
                    {c.name || "Untitled"}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                size="sm"
                aria-label="Trigger condition"
                value={when.operator}
                onChange={(event) =>
                  change(rule.id, {
                    when: { ...when, operator: event.target.value as Operator },
                  })
                }
              >
                {operatorsFor(column).map(([operator, label]) => (
                  <NativeSelectOption key={operator} value={operator}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {needsValue(when.operator) && (
                <FilterValue
                  column={column}
                  filter={when}
                  onChange={(value) =>
                    change(rule.id, { when: { ...when, value } })
                  }
                />
              )}
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Delete automation ${index + 1}`}
                className="ml-auto"
                onClick={() =>
                  setRules((all) => all.filter((r) => r.id !== rule.id))
                }
              >
                <Trash2Icon />
              </Button>
            </div>
            <div className="flex gap-1.5">
              <span className="w-10 shrink-0 pt-1.5 text-muted-foreground">
                Then
              </span>
              <div className="min-w-0 flex-1">
                <AssignmentList
                  place={{
                    table: database.id,
                    hint: "Calculated from the row that changed, such as today() + [Days].",
                  }}
                  columns={triggers}
                  trigger={column.id}
                  assignments={rule.then}
                  onChange={(then) => change(rule.id, { then })}
                />
              </div>
            </div>
          </section>
        )
      })}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        disabled={triggers.length === 0}
        onClick={() => setRules([...rules, newRule(newId(), triggers[0])])}
      >
        <PlusIcon /> Add automation
      </Button>
      <Actions
        onClose={onClose}
        note={
          incomplete && "Complete the condition and values of each automation."
        }
        disabled={incomplete}
        onClick={() => {
          updateDatabase(
            database.id,
            changeRules(() => rules)
          )
          onClose()
        }}
      >
        Save
      </Actions>
    </>
  )
}
