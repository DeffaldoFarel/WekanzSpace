import { rangeName } from "./date-ranges"
import {
  formatValue,
  isActive,
  isChoice,
  isFilterGroup,
  isRangeOperator,
  needsValue,
  operatorsFor,
  rangeEnds,
  selectedOptions,
  valueType,
  type Column,
  type Filter,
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
  if (needsValue(item.operator) && isActive(item, columns)) {
    words.push(valueText(column, item))
  }
  return words.join(" ")
}

/** Semua syaratnya, misalnya "Status is Done and Amount > 100". */
export function describeConditions(
  item: FilterItem,
  columns: Column[]
): string {
  if (!isFilterGroup(item)) return describeFilter(item, columns) ?? ""
  return item.filters
    .map((inner) => {
      const text = describeConditions(inner, columns)
      return isFilterGroup(inner) && inner.filters.length > 1
        ? `(${text})`
        : text
    })
    .filter(Boolean)
    .join(item.match === "any" ? " or " : " and ")
}

function valueText(column: Column, { operator, value }: Filter): string {
  const type = valueType(column)
  if (type === "checkbox") return value === true ? "checked" : "unchecked"
  if (isChoice(type)) {
    return selectedOptions(column, value)
      .map((option) => option.name || "Untitled")
      .join(operator === "containsAll" ? " and " : " or ")
  }
  if (isRangeOperator(operator)) {
    return rangeEnds(value)
      .map((end) => formatValue(column, type === "number" ? Number(end) : end))
      .join(" and ")
  }
  return (
    (type === "date" && rangeName(String(value))) || formatValue(column, value)
  )
}
