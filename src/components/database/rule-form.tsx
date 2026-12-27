import { useState, type ReactNode } from "react"
import { Option, Select } from "@/components/select"
import { isRuleActive, newRule } from "@/lib/automation"
import { updateDatabase, type Database } from "@/lib/databases"
import {
  assignableColumns,
  changeOperator,
  changeRules,
  needsValue,
  operatorsFor,
  type Rule,
} from "@/lib/table"
import { AssignmentList } from "./assignment-list"
import { Actions, Heading } from "./dialog-parts"
import { useUnsaved } from "./form-dialog"
import { FilterValue } from "./view-controls"

/** Saat isi sebuah baris berubah, kolom lainnya ikut diisi. */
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
  const { columns } = database
  const [when, setWhen] = useState(rule.when)
  const [then, setThen] = useState(rule.then)
  useUnsaved(when !== rule.when || then !== rule.then)
  const triggers = assignableColumns(columns)
  const column = triggers.find((c) => c.id === when.column) ?? triggers[0]
  const result = { ...rule, when, then }
  const complete = isRuleActive(result, columns) && then.length > 0
  const save = () => {
    updateDatabase(
      database.id,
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
      <Heading
        title={rule.then.length > 0 ? "Edit automation" : "New automation"}
      >
        For example, when Status becomes Done, set its date to today.
      </Heading>
      {trigger}
      <div className="flex flex-col gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-10 text-muted-foreground">When</span>
          <Select
            size="sm"
            aria-label="Trigger column"
            title={column.name}
            className="w-32 sm:w-40"
            value={column.id}
            onChange={(next) =>
              setWhen(
                newRule(
                  "",
                  triggers.find((c) => c.id === next)!
                ).when
              )
            }
          >
            {triggers.map((c) => (
              <Option key={c.id} value={c.id}>
                {c.name || "Untitled"}
              </Option>
            ))}
          </Select>
          <Select
            size="sm"
            aria-label="Trigger condition"
            value={when.operator}
            onChange={(next) => setWhen(changeOperator(when, next))}
          >
            {operatorsFor(column).map(([operator, label]) => (
              <Option key={operator} value={operator}>
                {label}
              </Option>
            ))}
          </Select>
          {needsValue(when.operator) && (
            <FilterValue
              column={column}
              filter={when}
              onChange={(value) => setWhen({ ...when, value })}
            />
          )}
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
              assignments={then}
              onChange={setThen}
            />
          </div>
        </div>
      </div>
      <Actions
        onClose={onClose}
        note={!complete && "Complete the condition and what to fill in."}
        disabled={!complete}
        onClick={save}
      >
        Save
      </Actions>
    </>
  )
}
