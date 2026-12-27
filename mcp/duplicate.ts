import { duplicatePage } from "../src/lib/copy-pages"
import { cachedValues, loadTables } from "../src/lib/databases"
import {
  addView,
  copyView,
  insertColumn,
  newId,
  uniqueName,
  type Column,
} from "../src/lib/table"
import {
  cachedPages,
  fetchPages,
  trashPage,
  updatePage,
} from "../src/lib/pages"
import { plural } from "../src/lib/utils"
import type { Change } from "./changes"
import { Describer } from "./describe"
import { Plan, refuseLockedSetup } from "./plan"
import { findView, kindOf, titleOf } from "./read"
import { ToolError, Workspace } from "./workspace"
import { refuseLockedRows } from "./write-pages"

// Salinan seperti pilihan Duplicate di aplikasinya, tepat di samping aslinya.

const MAX_TITLE = 500
/** Tiap baris yang terisi satu permintaan ke server. */
const MAX_FILLED = 200

type Input = {
  page?: string
  table?: string
  column?: string
  view?: string
  name?: string
}

export async function duplicate(
  { page, table, column, view, name: given }: Input,
  change: Change
): Promise<string> {
  const name = given?.trim().slice(0, MAX_TITLE)
  const wanted = [page, column, view].filter((one) => one !== undefined)
  if (wanted.length > 1 || (wanted.length === 0 && table === undefined)) {
    throw new ToolError(
      "Give one thing to duplicate: page, or table alone, or table with column or view."
    )
  }
  const space = await Workspace.open()
  if (column === undefined && view === undefined) {
    const { id } =
      page === undefined
        ? space.table(table!)
        : table === undefined
          ? space.page(page)
          : space.row(space.table(table).id, page)
    return copyPage(space, id, name, change)
  }
  if (table === undefined) {
    throw new ToolError("Give the table of that column or view too.")
  }
  const { id } = space.table(table)
  refuseLockedSetup(space, id)
  return column === undefined
    ? copyOfView(space, id, view!, name, change)
    : copyColumn(space, id, column, name, change)
}

async function copyPage(
  space: Workspace,
  id: string,
  name: string | undefined,
  change: Change
) {
  const page = space.page(id)
  const title = titleOf(page)
  if (page.synced) {
    throw new ToolError(
      `A synced block has no place of its own. To show it on another page too, put <synced page="${id}"/> there.`
    )
  }
  // Salinannya tidak lagi ikut tersembunyi, atau ada di luar batas agennya.
  if (space.hidesInside(id)) {
    throw new ToolError(
      `“${title}” contains pages this app has no access to, so it can’t be duplicated.`
    )
  }
  if (space.isEdge(id)) {
    throw new ToolError(
      "This app can only add pages inside the pages the user has given it access to, and the copy would be next to this one."
    )
  }
  if (space.isTable(page.parent)) refuseLockedRows(space, page.parent!)
  const copy = await duplicatePage(id)
  change.undoWith(() => trashPage(copy))
  await fetchPages()
  const patch = {
    ...(name && { title: name }),
    // Salinan sebuah template tetap template, bukan baris atau halaman biasa.
    ...(page.template && { template: true }),
  }
  if (Object.keys(patch).length > 0) await updatePage(copy, patch)
  const made = cachedPages().find((p) => p.id === copy)
  return `Duplicated the ${kindOf(space, page)} “${title}” with everything in it, right after it: “${made ? titleOf(made) : title}” (${copy}).`
}

async function copyOfView(
  space: Workspace,
  table: string,
  wanted: string,
  name: string | undefined,
  change: Change
) {
  const { views } = space.config(table)
  const source = findView(views, wanted)
  const twin = views.find((v) => v.name.toLowerCase() === name?.toLowerCase())
  if (twin) {
    throw new ToolError(`“${twin.name}” is already a view of this table.`)
  }
  const copy = { ...copyView(source, views), ...(name && { name }) }
  const plan = new Plan(space)
  plan.change(table, addView(copy, source.id))
  await plan.save(change)
  return [
    `Duplicated the view “${source.name}” of “${space.title(table)}” (${table}):`,
    new Describer(plan.now, table).view(copy),
  ].join("\n")
}

/** Seperti duplicateColumn di aplikasinya, tetapi bisa diurungkan. */
async function copyColumn(
  space: Workspace,
  table: string,
  wanted: string,
  name: string | undefined,
  change: Change
) {
  const { id } = space.column(table, wanted)
  const { columns } = space.config(table)
  const source = columns.find((c) => c.id === id)!
  if (source.type === "title") {
    throw new ToolError(
      `[${source.name}] is the name of each row, and a table has only one.`
    )
  }
  // Isinya milik kolom di tabel seberang.
  if (source.relation?.column) {
    throw new ToolError(
      `[${source.name}] shows the links of a column in “${space.title(source.relation.table)}”. Duplicate that one instead.`
    )
  }
  const twin = columns.find((c) => c.name.toLowerCase() === name?.toLowerCase())
  if (twin) throw new ToolError(`There’s already a [${twin.name}] column.`)
  const copy: Column = {
    ...structuredClone(source),
    id: newId(),
    name: name ?? uniqueName(`${source.name.slice(0, 80)} (copy)`, columns),
  }
  // Satu tanggal tidak perlu diingatkan dua kali, dan nama barisnya hanya satu.
  delete copy.reminder
  delete copy.display

  await loadTables([table])
  const values = Object.fromEntries(
    space.tables.rowPages(table).flatMap((row) => {
      const value = cachedValues(table, row.id)?.[id]
      return value === undefined || value === null ? [] : [[row.id, value]]
    })
  )
  const filled = Object.keys(values).length
  if (filled > MAX_FILLED) {
    throw new ToolError(
      `[${source.name}] has ${filled} filled cells, and at most ${MAX_FILLED} can be copied here. The user can duplicate it in the app.`
    )
  }
  const plan = new Plan(space)
  plan.change(table, insertColumn(copy, "right", id))
  plan.fill(table, copy.id, values)
  plan.check()
  await plan.save(change)
  return [
    `Duplicated [${source.name}] of “${space.title(table)}” (${table}), with ${plural(filled, "filled cell")}:`,
    new Describer(plan.now, table).column(copy),
  ].join("\n")
}
