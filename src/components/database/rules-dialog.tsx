import { useState } from "react"
import { PlusIcon, Trash2Icon, ZapIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { FilterValue } from "./view-controls"

/** Tombol petir di atas tabel: aturan yang mengisi kolom secara otomatis. */
export function RulesControl({ database }: { database: Database }) {
  const [open, setOpen] = useState(false)
  const count = database.automations?.rules?.length ?? 0
  return (
    <>
      <Button
        variant={count > 0 ? "secondary" : "ghost"}
        size={count > 0 ? "sm" : "icon-sm"}
        className={count > 0 ? "px-2" : undefined}
        aria-label="Automations"
        title="Automations"
        onClick={() => setOpen(true)}
      >
        <ZapIcon /> {count > 0 && count}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[90svh] flex-col gap-4 overflow-y-auto sm:max-w-xl">
          {open && (
            <RulesForm database={database} onClose={() => setOpen(false)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

function RulesForm({
  database,
  onClose,
}: {
  database: Database
  onClose: () => void
}) {
  const { columns } = database
  const [rules, setRules] = useState(database.automations?.rules ?? [])
  const triggers = assignableColumns(columns)
  const change = (id: string, next: Partial<Rule>) =>
    setRules((all) => all.map((r) => (r.id === id ? { ...r, ...next } : r)))
  const incomplete = rules.some(
    (rule) => !isRuleActive(rule, columns) || rule.then.length === 0
  )

  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Automations</DialogTitle>
        <DialogDescription>
          When a row changes, other columns are filled in too. For example, when
          Status becomes Done, set its date to today.
        </DialogDescription>
      </div>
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
                className="w-32"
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
      <DialogFooter className="items-center">
        {incomplete && (
          <p className="mr-auto text-xs text-muted-foreground">
            Complete the condition and values of each automation.
          </p>
        )}
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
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
        </Button>
      </DialogFooter>
    </>
  )
}
