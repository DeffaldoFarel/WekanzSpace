import { z } from "zod"
import { MAX_DECIMALS, RATING_ICONS } from "../src/lib/number-format"
import { OPTION_COLORS, STATUS_GROUPS, VIEW_TYPES } from "../src/lib/table"
import { PART_NAMES } from "./view-parts"

// Bentuk isian untuk alat yang membangun tabel. Keterangannya dibaca agen.

const color = z.enum(OPTION_COLORS)
const formula = (what: string) => z.string().describe(what)

/** Isian sebuah sel: nilai biasa, atau rumus setelah "=". */
const content = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.null(),
])
const values = z
  .record(z.string(), content)
  .describe(
    'Column name to value. Text starting with "=" is a formula, such as {"Status": "Paid", "Paid on": "= today()", "Count": "= [Count] + 1"}'
  )

const option = z.union([
  z.string(),
  z.object({
    name: z.string(),
    color: color.optional(),
    group: z
      .enum(STATUS_GROUPS)
      .optional()
      .describe("status: the stage it belongs to"),
    was: z.string().optional().describe("Its old name, to rename it"),
  }),
])

const step = z.object({
  do: z
    .enum([
      "fill",
      "add",
      "change",
      "duplicate",
      "delete",
      "show",
      "export",
      "press",
      "open_link",
      "copy",
      "create_page",
      "copy_page",
      "set_control",
      "reset_controls",
    ])
    .describe(
      "fill: set values in the button's own row. add: new row in table with values. change: set values in every row of table that matches where. duplicate, delete, show, export: the matching rows of table, or the button's own row when table is left out. press: another button. open_link: a url or a column. copy: text. create_page: from a page template, inside parent. copy_page: duplicate page. set_control, reset_controls: controls on the same page. Buttons on a page and schedules have no row of their own, so they use add and change, and always name the table"
    ),
  table: z
    .string()
    .optional()
    .describe('Name or ID; "this table" for the button\'s own'),
  where: formula(
    "Condition for rows of table. [Name] is a column of that row, [Button row.Name] one of the row whose button is pressed, [Button page.Name] a control on the button's page"
  ).optional(),
  values: values.optional(),
  link: z
    .string()
    .optional()
    .describe(
      "add: relation column of the button's table that connects the new row to the button's row"
    ),
  template: z
    .string()
    .optional()
    .describe("add: a row template. create_page: a page template"),
  open: z
    .boolean()
    .optional()
    .describe("add, create_page, copy_page: open the new one"),
  or_add: z
    .boolean()
    .optional()
    .describe("change: add a row when none matches"),
  button: z.string().optional().describe("press: its name"),
  column: z.string().optional().describe("open_link: column with the link"),
  url: z.string().optional().describe('open_link: address, or "= formula"'),
  text: z.string().optional().describe('copy: text, or "= formula"'),
  parent: z
    .string()
    .optional()
    .describe("create_page: page to put it in; the top level when left out"),
  page: z.string().optional().describe("copy_page: ID or title"),
  control: z.string().optional().describe("Name of a control on the page"),
  value: content.optional().describe('set_control: value, or "= formula"'),
})
export const steps = z.array(step).max(10)

export const look = z.object({
  icon: z.string().nullable().optional().describe("One emoji"),
  color: color.nullable().optional(),
  size: z.enum(["small", "medium", "large"]).optional(),
  label: formula("Formula for the text on it, instead of its name")
    .nullable()
    .optional(),
  confirm: z
    .string()
    .nullable()
    .optional()
    .describe("Question to ask before it runs"),
  disable_if: formula("Condition that turns it off").nullable().optional(),
  message: z
    .string()
    .nullable()
    .optional()
    .describe('Shown when it’s done; text or "= formula"'),
})

export const COLUMN_TYPES = [
  "title",
  "text",
  "number",
  "select",
  "status",
  "multi",
  "date",
  "checkbox",
  "url",
  "email",
  "phone",
  "file",
  "relation",
  "rollup",
  "formula",
  "button",
  "created",
  "updated",
  "serial",
] as const

/** Hanya cara isinya ditulis; isinya sendiri tidak berubah. */
const display = z.object({
  decimals: z
    .number()
    .int()
    .min(0)
    .max(MAX_DECIMALS)
    .nullable()
    .optional()
    .describe("plain, currency, percent: always this many; null for as needed"),
  thousands_separator: z
    .boolean()
    .optional()
    .describe("plain, currency, percent"),
  symbol: z
    .enum(["before", "after", "code"])
    .optional()
    .describe("currency: Rp 5, 5 Rp, or IDR 5"),
  look: z.enum(["bar", "ring"]).optional().describe("progress"),
  color: color.nullable().optional().describe("progress, slider"),
  show_number: z.boolean().optional().describe("progress, slider"),
  icon: z.enum(RATING_ICONS).optional().describe("rating"),
  units: z
    .enum(["hours_minutes", "days", "clock", "hours"])
    .optional()
    .describe("duration: 26h 30m, 1d 2h 30m, 26:30, or 26.5h"),
  round: z
    .enum(["second", "minute", "hour"])
    .optional()
    .describe("duration: smallest unit"),
  date: z
    .enum([
      "medium",
      "long",
      "weekday",
      "day",
      "dayLong",
      "dmy",
      "mdy",
      "ymd",
      "short",
      "relative",
    ])
    .optional()
    .describe(
      "Dates, also created, updated, and from a formula or rollup: Dec 31, 2026; December 31, 2026; Thu, Dec 31, 2026; 31 Dec 2026; 31 December 2026; 31/12/2026; 12/31/2026; 2026-12-31; Dec 31; In 3 days"
    ),
  time: z
    .enum(["12", "24", "hidden"])
    .optional()
    .describe("The time of dates: 2:30 PM, 14:30, or left out"),
  checkbox: z.enum(["checkbox", "toggle"]).optional(),
  url: z.enum(["full", "site", "icon"]).optional(),
  images: z
    .enum(["small", "medium", "large"])
    .optional()
    .describe("file: size of the pictures"),
})
export type DisplayInput = z.infer<typeof display>

const settings = {
  options: z
    .array(option)
    .optional()
    .describe("select, status, multi: all options, in order"),
  sort_options: z
    .enum(["manual", "asc", "desc"])
    .optional()
    .describe("select, status, multi: keep the options in alphabetical order"),
  format: z
    .enum([
      "plain",
      "currency",
      "percent",
      "progress",
      "slider",
      "rating",
      "duration",
    ])
    .optional()
    .describe(
      "Numbers, also from a formula or rollup, except slider. percent and progress count from 0 to 100, duration in minutes"
    ),
  currency: z.string().optional().describe("Three letters, such as IDR"),
  max: z
    .number()
    .optional()
    .describe(
      "rating: 1 to 10 icons. progress: the number that is full, instead of 100. slider: its end"
    ),
  min: z.number().optional().describe("slider: its start"),
  step: z.number().positive().optional().describe("slider"),
  display: display
    .optional()
    .describe("How the cells look; what they hold stays the same"),
  initial: content
    .optional()
    .describe('What new rows start with: a value, or "= formula"'),
  relation: z
    .object({
      table: z.string().describe('Name or ID, or "this table"'),
      reverse: z
        .string()
        .optional()
        .describe("Also add a column with this name to that table"),
    })
    .optional()
    .describe(
      "relation: links to rows of a table. In change, only to add its reverse column"
    ),
  one_row: z
    .boolean()
    .optional()
    .describe("relation: link at most one row in each cell"),
  rollup: z
    .object({
      through: z.string().describe("Relation column of this table"),
      column: z.string().describe("Column of the related table"),
      calculation: z
        .string()
        .describe(
          "sum, average, min, max, earliest, latest, count, filled, empty, unique, checked, percent checked, percent filled, show, or count/percent and an option, such as count Paid"
        ),
    })
    .optional()
    .describe("rollup: calculates over the related rows"),
  formula: formula(
    "formula: such as [Price] * [Quantity], or sum([Orders.Total]) over another table"
  ).optional(),
  steps: z.array(step).optional().describe("button: what it does, in order"),
  look: look
    .optional()
    .describe(
      "button: how it looks and behaves. checkbox: only disable_if, for when it can’t be changed by hand"
    ),
  remind: z
    .object({
      days: z
        .union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)])
        .describe("Days before; 0 is the day itself"),
      until: formula(
        "Condition that stops it, such as [Done] = true"
      ).optional(),
    })
    .nullable()
    .optional()
    .describe("date: remind the user"),
  prefix: z.string().optional().describe("serial: TASK gives TASK-1"),
  note: z
    .string()
    .max(500)
    .optional()
    .describe(
      "Short explanation shown at the column's name, such as “without VAT”. Empty text removes it"
    ),
  names_rows: z
    .boolean()
    .optional()
    .describe(
      "Name the rows with this column everywhere they are shown, instead of with their title"
    ),
  on_page: z
    .enum(["always", "filled", "hidden"])
    .optional()
    .describe("When it shows on the page of a row"),
  hidden: z
    .boolean()
    .optional()
    .describe("Hide it in, or show it in, all current views"),
}

export const newColumn = z.object({
  name: z.string().min(1).max(100),
  type: z
    .enum(COLUMN_TYPES)
    .describe(
      "title is the row's name: only in create_table, to give that column another name. select is one option, multi several, status one option in the stages todo, progress, and done. created, updated and serial fill themselves in"
    ),
  ...settings,
  after: z
    .string()
    .optional()
    .describe(
      "Column to place it right after. Empty text places it at the far left"
    ),
})
export type NewColumn = z.infer<typeof newColumn>

export const columnChange = z.object({
  column: z.string().min(1).describe("Its current name"),
  name: z.string().min(1).max(100).optional().describe("New name"),
  type: z
    .enum([
      "text",
      "number",
      "select",
      "status",
      "multi",
      "date",
      "checkbox",
      "url",
      "email",
      "phone",
    ])
    .optional()
    .describe("Only between these types; cells are converted"),
  add_options: z
    .array(option)
    .optional()
    .describe("Options to add to the ones it has"),
  ...settings,
  after: z
    .string()
    .optional()
    .describe(
      "Column to move it right after, in every view. Empty text moves it to the far left"
    ),
})
export type ColumnChange = z.infer<typeof columnChange>
export type Settings = Omit<NewColumn, "name" | "type" | "after">
export type StepInput = z.infer<typeof step>
export type LookInput = z.infer<typeof look>
export type OptionInput = z.infer<typeof option>

export const rule = z.object({
  on: z
    .enum(["change", "add"])
    .optional()
    .describe(
      "change, the default: when a row, also a new one, starts to match “when”. add: only when a row is added, and “when” can be left out"
    ),
  when: formula(
    'Columns of this table compared with fixed values, such as [Status] = "Done" or [Status] = "Paid" and [Amount] > 0. Works with typed columns, not with formulas, rollups or relations'
  ).optional(),
  set: values
    .optional()
    .describe("Columns to fill in the same row, saved together with it"),
  steps: z
    .array(step)
    .optional()
    .describe(
      "What else to do, in order, as in a button of that row. Steps that need someone at the screen, such as open_link, can’t be used"
    ),
  again: z
    .boolean()
    .optional()
    .describe(
      "With steps and on: change, a rule runs once per row, so nothing is added twice when a row is changed back and forth. true runs it every time the row starts to match"
    ),
})
export type RuleInput = z.infer<typeof rule>

const weekday = z.enum([
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
])
export type Weekday = z.infer<typeof weekday>
export const weekdays = z.array(weekday).min(1)
export const repeat = z.object({
  every: z.enum(["day", "week", "month", "year"]).optional(),
  interval: z
    .number()
    .int()
    .min(1)
    .max(99)
    .optional()
    .describe("2 with every: month is every two months"),
  on: weekdays.optional().describe("every: week"),
  from: z
    .string()
    .optional()
    .describe(
      "First day, such as 2027-01-05; today when left out. Its day is used for every: month, its day and month for every: year"
    ),
  date_column: z
    .string()
    .optional()
    .describe(
      "Date column that gets the day; the first one when left out, empty for none"
    ),
})
export type RepeatInput = z.infer<typeof repeat>

const per = z.enum(["day", "week", "month", "quarter", "year", "weekday"])
const position = z.enum(["inline", "top", "left"])
const groupOrder = z.union([z.enum(["asc", "desc"]), z.array(z.string())])
export const viewSettings = {
  name: z.string().min(1).max(100).optional(),
  type: z.enum(VIEW_TYPES).optional(),
  where: formula(
    'Condition for the rows it shows, such as [Status] != "Done"; empty for all rows'
  ).optional(),
  sort: z
    .array(
      z.object({
        column: z.string(),
        direction: z.enum(["asc", "desc"]).optional(),
      })
    )
    .optional(),
  columns: z
    .array(z.string())
    .optional()
    .describe(
      "The columns it shows, in order; all others are hidden. For a form, its questions"
    ),
  by: z
    .string()
    .optional()
    .describe(
      "Column that groups the rows of a table, board, chart, or pivot (down), or the date column of a calendar or timeline. Empty to stop grouping a table"
    ),
  per: per
    .optional()
    .describe(
      "Width of the groups when by is a date. weekday adds up all Mondays, all Tuesdays, and so on; only in a chart or pivot"
    ),
  then_by: z
    .string()
    .optional()
    .describe(
      "Second grouping: inside the groups of a table, across in a pivot, or the colors of a bar, line, area or scatter chart. Empty for none"
    ),
  then_per: per.optional(),
  position: position
    .optional()
    .describe(
      "table: where the groups of by go. inline: a heading above their rows; top: side by side, each its own table; left: the name beside its rows"
    ),
  then_position: position
    .optional()
    .describe("The same for then_by. One left and one top make a grid"),
  group_order: groupOrder
    .optional()
    .describe(
      "table: order of the groups of by. asc or desc, or the group names in the order you want, with “” for the rows without a value; groups left out come last"
    ),
  then_group_order: groupOrder.optional().describe("The same for then_by"),
  chart: z
    .enum(["bar", "line", "area", "pie", "scatter", "number"])
    .optional()
    .describe(
      "scatter draws a dot per row: value is up, chart_options.x across"
    ),
  chart_options: z
    .object({
      second_value: z
        .string()
        .optional()
        .describe(
          "bar, line, area without then_by: another column to draw beside value, such as expenses beside income; “rows” counts the rows, empty for none"
        ),
      second_calculation: z.string().optional(),
      x: z.string().optional().describe("scatter: number or date column"),
      order: z
        .enum(["usual", "largest", "smallest", "name"])
        .optional()
        .describe("Order of the groups"),
      hide: z
        .array(z.string())
        .optional()
        .describe(
          "Names of groups to leave out, with “” for the rows without a value; replaces the current list"
        ),
      target: z
        .number()
        .nullable()
        .optional()
        .describe(
          "Draws a line at this number, such as a budget; null for none"
        ),
      running: z
        .boolean()
        .optional()
        .describe("Running total over the dates, such as for savings"),
      compare: z
        .object({
          date: z.string().describe("Date column"),
          per: z.enum(["day", "week", "month", "quarter", "year"]),
          whole: z
            .boolean()
            .optional()
            .describe("Count whole periods, not both up to the same day"),
        })
        .nullable()
        .optional()
        .describe(
          "number: show only this day, week, … and the change from the one before; null for none"
        ),
      stacked: z
        .boolean()
        .optional()
        .describe("bar, area with then_by: true (default) or side by side"),
      color: z.union([color, z.literal("per_group")]).optional(),
      direction: z.enum(["horizontal", "vertical"]).optional().describe("bar"),
      size: z.enum(["small", "medium", "large"]).optional(),
      show_values: z.boolean().optional(),
    })
    .optional()
    .describe("chart: only what is given changes"),
  value: z
    .string()
    .optional()
    .describe("Column a chart or pivot calculates; empty counts the rows"),
  calculation: z
    .string()
    .optional()
    .describe("For value: sum, average, min, max, filled, unique, …"),
  totals: z
    .record(z.string(), z.string().nullable())
    .optional()
    .describe(
      'Calculation under columns of a table, such as {"Amount": "sum"}; null removes it'
    ),
  colors: z
    .array(
      z.object({
        where: z.string(),
        color,
        column: z
          .string()
          .optional()
          .describe("Color only this cell, not the whole row"),
      })
    )
    .optional()
    .describe("Conditional colors; the first match wins"),
  freeze: z
    .string()
    .optional()
    .describe("table: keep columns up to this one in sight; empty for none"),
  row_height: z
    .enum(["short", "medium", "tall", "fit"])
    .optional()
    .describe("table"),
  limit: z
    .union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)])
    .optional()
    .describe("table, gallery: rows to load at a time"),
  cards: z
    .object({
      image: z
        .string()
        .optional()
        .describe(
          "cover (of the row's page), content (what the page says), none, or the name of a file column"
        ),
      size: z.enum(["small", "medium", "large"]).optional(),
      fit: z.boolean().optional().describe("Show the whole image, uncropped"),
      icon: z.boolean().optional().describe("Show the page icon"),
      wrap: z.boolean().optional().describe("Wrap long text"),
      layout: z.enum(["compact", "list"]).optional(),
    })
    .optional()
    .describe("gallery: how the cards look"),
  open_in: z
    .enum(["side", "center", "full"])
    .optional()
    .describe("gallery: where a row opens"),
  sub_items: z
    .string()
    .optional()
    .describe(
      "table: show rows under their parent. auto uses the table's hidden columns [Parent item] and [Sub-items], and adds them when missing; or name another relation to this table that points to the parent; empty for none"
    ),
  depends_on: z
    .string()
    .optional()
    .describe(
      "timeline: relation to this table with the rows to finish first; empty for none"
    ),
  scale: z.enum(["month", "quarter", "year"]).optional().describe("timeline"),
  color_by: z
    .string()
    .optional()
    .describe(
      "timeline: select or status column that colors the bars; empty for no color"
    ),
  shift_overlaps: z
    .boolean()
    .optional()
    .describe(
      "timeline with depends_on: move the later rows when dates overlap, instead of only marking them"
    ),
  hide: z
    .array(z.enum(PART_NAMES))
    .optional()
    .describe(
      "Parts to leave out for a cleaner look; replaces the current list, empty shows everything. title is the table's name when shown on a page, filters the row with the active sorts and filters, new_button the one above the table, new_row the one below the rows"
    ),
  name_height: z
    .enum(["one_line", "two_lines", "whole"])
    .optional()
    .describe("table: how much of long column names shows"),
  open_button: z
    .boolean()
    .optional()
    .describe("table: keep the button that opens a row in sight"),
  description: z.string().max(2000).optional().describe("form"),
  required: z
    .array(z.string())
    .optional()
    .describe("form: questions that must be answered"),
}
export const newView = z.object(viewSettings)
export type ViewInput = z.infer<typeof newView>
