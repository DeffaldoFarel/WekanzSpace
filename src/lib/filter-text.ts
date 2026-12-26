import {
  formatValue,
  isChoice,
  isFilterGroup,
  needsValue,
  operatorsFor,
  selectedOptions,
  valueType,
  type Column,
  type FilterItem,
} from "./table"
import { plural } from "./utils"

export const nameOfColumn = (column: Column) => column.name || "Untitled"

/** Satu syarat dalam beberapa kata, misalnya "Status is Done". */
export function describeFilter(item: FilterItem, columns: Column[]) {
  if (isFilterGroup(item))
    return `Group of ${plural(item.filters.length, "condition")}`
  if (item.formula !== undefined) return "Formula"
  const column = columns.find((c) => c.id === item.column)
  if (!column) return null
  const operator = operatorsFor(column).find(([id]) => id === item.operator)
  const words = [nameOfColumn(column), operator?.[1] ?? item.operator]
  const { value } = item
  if (needsValue(item.operator) && value !== null && value !== "") {
    const type = valueType(column)
    words.push(
      type === "checkbox"
        ? value === true
          ? "checked"
          : "unchecked"
        : isChoice(type)
          ? selectedOptions(column, value)
              .map((option) => option.name)
              .join(", ")
          : formatValue(column, value)
    )
  }
  return words.join(" ")
}
