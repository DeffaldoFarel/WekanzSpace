import { ConflictError } from "../src/lib/auto-saver"
import {
  CONTROL,
  DATABASE,
  FORMULA,
  PAGE_LINK,
  mapNodes,
  visitNodes,
} from "../src/lib/blocks"
import { controlColumn } from "../src/lib/controls"
import { loadContent, saveContent, type Blocks } from "../src/lib/documents"
import { fetchFavorites, setFavorite } from "../src/lib/favorites"
import { FormulaError, toStored } from "../src/lib/formula"
import { recordVersion, type SavedContent } from "../src/lib/history"
import { applyMarkdown } from "../src/lib/markdown-merge"
import { controlsIn } from "../src/lib/page-formulas"
import { layoutOf, lockOf, type PageLayout } from "../src/lib/page-layout"
import {
  ancestors,
  isInTrash,
  lastPosition,
  resolveDrop,
  type Page,
} from "../src/lib/page-tree"
import {
  cachedPages,
  createPage,
  fetchPages,
  restorePage,
  trashPage,
  updatePage,
} from "../src/lib/pages"
import { createFromBuiltIn, createFromPage } from "../src/lib/templates"
import { mergeReminders } from "../src/lib/text-dates"
import { plural } from "../src/lib/utils"
import type { Change } from "./changes"
import { storeControls } from "./controls"
import { readCover, readPageIcon } from "./look"
import { kindOf, pageMarkdown, titleOf } from "./read"
import { findTemplate } from "./templates"
import { ToolError, Workspace } from "./workspace"

// Alat yang mengubah halaman dan isinya.

const MAX_TITLE = 500

export const WIDTHS = ["default", "wide", "full"] as const
type Width = (typeof WIDTHS)[number]

/** Tampilan yang sama dengan lebar lain; undefined berarti bawaan. */
const withWidth = (page: Partial<Page>, width: PageLayout["width"]) => ({
  layout: { ...layoutOf(page), width },
})
const readWidth = (width: Width) => (width === "default" ? undefined : width)

const newest = (id: string) => cachedPages().find((page) => page.id === id)

/**
 * Kunci dibuka oleh pengguna sendiri, di aplikasi. `using`: hanya memakai yang
 * ada di halamannya, yang tetap boleh bila hanya tulisannya yang dikunci.
 */
export function refuseLocked(space: Workspace, page: Page, using = false) {
  const lock = lockOf(page)
  if (lock && !(using && lock === "text")) {
    throw new ToolError(
      lock === "text"
        ? `The text and layout of “${titleOf(page)}” are locked. Its controls, buttons, and tables still work. Only the user can unlock it, in the app.`
        : `“${titleOf(page)}” is locked. Only the user can unlock it, in the app.`
    )
  }
  const table = page.parent
  if (table && space.isTable(table)) refuseLockedRows(space, table)
}
export function refuseLockedRows(space: Workspace, table: string) {
  if (space.config(table).automations?.lock === "rows") {
    throw new ToolError(
      `The table “${space.title(table)}” is locked. Only the user can unlock it, in the app.`
    )
  }
}

// ── Isi halaman ──────────────────────────────────────────────────────────────

/**
 * Ganti isi halaman yang tadi dibaca sebagai `current`. Isi lamanya masuk ke
 * riwayat, dan yang sudah diubah lagi di tempat lain tidak ditimpa.
 */
export async function saveBlocks(
  space: Workspace,
  page: Page,
  current: SavedContent,
  next: Blocks
): Promise<string> {
  await recordVersion(page.id, current)
  let version: string
  try {
    version = await saveContent(page.id, next, current.version)
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error
    throw new ToolError(
      `“${titleOf(page)}” was changed by someone else just now, so nothing was replaced. Read it again first.`
    )
  }
  // Pengingat di tulisannya disalin ke halamannya, seperti di aplikasi.
  const reminders = mergeReminders(newest(page.id)?.reminders, next)
  if (reminders) await updatePage(page.id, { reminders })
  else if (space.isTable(page.parent)) await updatePage(page.id, {})
  return version
}

/** Kembalikan isi `before`, selama belum ada yang mengubahnya lagi. */
export const restoreBlocks =
  (space: Workspace, page: Page, before: Blocks, saved: string) => async () => {
    const current = await loadContent(page.id)
    if (current.version !== saved) {
      throw new ToolError(
        `“${titleOf(page)}” was edited after this change, so it isn’t put back automatically. The earlier version is in its page history.`
      )
    }
    await saveBlocks(space, page, current, before)
  }

/** Rumus dari agen memakai nama kolom; yang disimpan ID-nya. */
function storeFormulas(space: Workspace, before: Blocks, after: Blocks) {
  const labelsOf = (blocks: Blocks) =>
    space.labels(undefined, controlsIn(blocks).map(controlColumn))
  // Yang sudah ada tetap persis sama, juga bila kolomnya sudah dihapus.
  const known = new Map<string, string>()
  const oldLabels = labelsOf(before)
  visitNodes(before, ({ type, props }) => {
    if (type !== FORMULA) return
    const source = String((props as { formula?: string }).formula ?? "")
    known.set(space.editable(source, oldLabels), source)
  })
  const labels = labelsOf(after)
  const columns = controlsIn(after).map(controlColumn)
  return mapNodes(after, (node) => {
    if (node.type !== FORMULA) return undefined
    const props = node.props as { formula?: string }
    const written = props.formula ?? ""
    let source = known.get(written)
    if (source === undefined) {
      let error: string | undefined
      try {
        source = toStored(written, labels)
        error = space.tables.pageFormula(source, columns).error
      } catch (caught) {
        if (!(caught instanceof FormulaError)) throw caught
        error = caught.message
      }
      if (error) throw new ToolError(`Formula error in “${written}”: ${error}`)
    }
    return { ...node, props: { ...props, formula: source } }
  })
}

/** Tabel dan halaman yang baru disebut harus benar-benar ada. */
function checkLinks(space: Workspace, before: Blocks, after: Blocks) {
  const idsIn = (blocks: Blocks) => {
    const found = new Map<string, string>()
    visitNodes(blocks, ({ type, props }) => {
      const { databaseId, pageId } = (props ?? {}) as Record<string, unknown>
      if (type === DATABASE) found.set(String(databaseId ?? ""), "table")
      if (type === PAGE_LINK) found.set(String(pageId ?? ""), "page")
    })
    return found
  }
  const known = idsIn(before)
  for (const [id, what] of idsIn(after)) {
    if (known.has(id)) continue
    const page = space.pages.find((p) => p.id === id)
    const exists =
      page &&
      !isInTrash(space.pages, id) &&
      (what === "page" || space.isTable(id))
    if (!exists) throw new ToolError(`There’s no ${what} with the ID “${id}”.`)
  }
}

export function fromMarkdown(space: Workspace, before: Blocks, source: string) {
  const next = applyMarkdown(before, source, (read) =>
    storeFormulas(space, before, storeControls(space, before, read))
  )
  checkLinks(space, before, next)
  return next
}

// ── Alat ─────────────────────────────────────────────────────────────────────

export async function createNewPage(
  {
    title,
    markdown,
    parent: wantedParent,
    template: wantedTemplate,
    icon,
    cover,
    width,
    is_template: isTemplate = false,
  }: {
    title?: string
    markdown?: string
    parent?: string
    template?: string
    icon?: string
    cover?: string
    width?: Width
    is_template?: boolean
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  if (!title?.trim() && !wantedTemplate) {
    throw new ToolError("Give the page a title, or a template.")
  }
  if (markdown !== undefined && wantedTemplate) {
    throw new ToolError(
      "Use markdown or a template, not both. A page made from a template can be changed with edit_page."
    )
  }
  const parent = wantedParent ? space.page(wantedParent) : null
  if (parent && space.isTable(parent.id)) {
    throw new ToolError(
      `“${titleOf(parent)}” is a table. Add rows to it with add_rows, and row templates with set_row_template.`
    )
  }
  if (parent?.synced) throw new ToolError("Choose a page, not a synced block.")
  const name = title?.trim().slice(0, MAX_TITLE)
  const look = {
    ...(icon !== undefined && { icon: await readPageIcon(icon) }),
    ...(cover !== undefined && { cover: readCover(cover) }),
    ...(isTemplate && { template: true }),
    // Halaman dari template mempertahankan huruf templatenya.
    ...(width && !wantedTemplate && withWidth({}, readWidth(width))),
  }
  // Yang salah ditulis ketahuan sebelum halamannya dibuat.
  const blocks = markdown?.trim() ? fromMarkdown(space, [], markdown) : null
  const template = wantedTemplate
    ? findTemplate(space, wantedTemplate)
    : undefined

  const place = parent?.id ?? null
  let id: string | undefined
  if (!template) {
    id = (await createPage(place, name, look))?.id
  } else {
    id =
      "blocks" in template
        ? (await createFromBuiltIn(place, template))?.id
        : await createFromPage(place, template.id)
  }
  if (!id) throw new ToolError("The page wasn’t created.")
  const created = id
  change.undoWith(() => trashPage(created))
  if (template) {
    await fetchPages()
    const patch = {
      ...(name && { title: name }),
      ...look,
      ...(width && withWidth(newest(id) ?? {}, readWidth(width))),
    }
    if (Object.keys(patch).length > 0) await updatePage(id, patch)
  }
  const page = newest(id)!
  if (blocks) {
    await saveBlocks(
      space,
      page,
      { value: [], version: "", created: "" },
      blocks
    )
  }
  return `Created ${isTemplate ? "the template " : ""}“${titleOf(newest(id)!)}” (${id})${parent ? ` in “${titleOf(parent)}”` : ""}.`
}

const appended = (source: string, more: string) =>
  source ? `${source}\n${more}` : more

/** Tambahkan sebuah blok di akhir halaman. */
export async function appendBlock(
  space: Workspace,
  page: Page,
  block: Blocks[number],
  change: Change
) {
  const current = await loadContent(page.id)
  const [before, more] = await Promise.all([
    pageMarkdown(space, current.value),
    pageMarkdown(space, [block]),
  ])
  const next = fromMarkdown(space, current.value, appended(before, more))
  const saved = await saveBlocks(space, page, current, next)
  change.undoWith(restoreBlocks(space, page, current.value, saved))
  return more
}

export async function editPage(
  {
    page: reference,
    append,
    old_text: before,
    new_text: after,
  }: {
    page: string
    append?: string
    old_text?: string
    new_text?: string
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const page = space.page(reference)
  if (space.isTable(page.id)) {
    throw new ToolError(
      `“${titleOf(page)}” is a table. Use add_rows or update_rows.`
    )
  }
  refuseLocked(space, page)
  const replacing = before !== undefined || after !== undefined
  if (replacing === (append !== undefined)) {
    throw new ToolError("Give either append, or old_text with new_text.")
  }
  const current = await loadContent(page.id)
  const source = await pageMarkdown(space, current.value)
  let next: string
  if (append !== undefined) {
    if (!append.trim()) throw new ToolError("There’s nothing to append.")
    next = appended(source, append)
  } else {
    if (!before || after === undefined) {
      throw new ToolError(
        "Give both old_text and new_text. An empty new_text removes the old text."
      )
    }
    const wanted = before.replaceAll("\r\n", "\n")
    const parts = source.split(wanted)
    if (parts.length !== 2) {
      throw new ToolError(
        parts.length === 1
          ? "old_text isn’t on the page. Copy it exactly from read_page, with its tabs and attributes."
          : `old_text is on the page ${parts.length - 1} times. Include more of the text around it.`
      )
    }
    next = parts.join(after.replaceAll("\r\n", "\n"))
  }
  const blocks = fromMarkdown(space, current.value, next)
  const saved = await saveBlocks(space, page, current, blocks)
  change.undoWith(restoreBlocks(space, page, current.value, saved))
  return `Saved “${titleOf(page)}” (${page.id}). The version before this is in its page history.`
}

export async function changePage(
  {
    page: reference,
    title,
    icon,
    parent: wantedParent,
    after: wantedSibling,
    width,
    cover,
    favorite,
    is_template: isTemplate,
  }: {
    page: string
    title?: string
    icon?: string
    parent?: string
    after?: string
    width?: Width
    cover?: string
    favorite?: boolean
    is_template?: boolean
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const page = space.page(reference)
  if (page.synced) throw new ToolError("A synced block has no title or place.")
  const patch: Partial<Page> = {}
  const report: string[] = []

  if (width && space.isTable(page.id)) {
    throw new ToolError(
      `“${titleOf(page)}” is a table, which always uses the full width. Set the width of the page that shows it.`
    )
  }
  if (isTemplate !== undefined && space.isTable(page.id)) {
    throw new ToolError("A table can’t be a template.")
  }
  if (isTemplate !== undefined && space.isTable(page.parent)) {
    throw new ToolError("A row can’t become a template. Use set_row_template.")
  }
  if (
    title !== undefined ||
    icon !== undefined ||
    cover !== undefined ||
    isTemplate !== undefined ||
    width
  ) {
    refuseLocked(space, page)
    if (space.isTable(page.id) && space.config(page.id).automations?.lock) {
      throw new ToolError(
        `The table “${titleOf(page)}” is locked. Only the user can unlock it, in the app.`
      )
    }
  }
  if (title !== undefined) {
    if (!title.trim()) throw new ToolError("The title can’t be empty.")
    patch.title = title.trim().slice(0, MAX_TITLE)
    report.push(`titled “${patch.title}”`)
  }
  if (icon !== undefined) {
    patch.icon = await readPageIcon(icon)
    report.push(patch.icon ? `icon ${icon.trim()}` : "icon removed")
  }
  if (cover !== undefined) {
    patch.cover = readCover(cover)
    report.push(patch.cover ? `cover ${cover.trim()}` : "cover removed")
  }
  if (isTemplate !== undefined) {
    patch.template = isTemplate
    report.push(isTemplate ? "now a template" : "no longer a template")
  }
  if (wantedParent !== undefined || wantedSibling !== undefined) {
    const target = findPlace(space, page, wantedParent, wantedSibling)
    Object.assign(patch, target)
    report.push(
      target.parent
        ? `moved into “${space.title(target.parent)}”`
        : "moved to the top level"
    )
  }
  if (Object.keys(patch).length > 0) {
    if (!(await updatePage(page.id, patch))) return ""
    change.undoWith(() => {
      const now = newest(page.id)
      // Yang sudah diubah lagi setelahnya dibiarkan.
      const back = Object.fromEntries(
        (Object.keys(patch) as (keyof Page)[])
          .filter((key) => (now?.[key] ?? null) === (patch[key] ?? null))
          .map((key) => [key, page[key] ?? null])
      )
      return updatePage(page.id, back)
    })
  }
  if (width) {
    const wanted = readWidth(width)
    const { width: before } = layoutOf(page)
    if (before !== wanted) {
      if (!(await updatePage(page.id, withWidth(page, wanted)))) return ""
      change.undoWith(() => {
        const now = newest(page.id)
        // Huruf dan tampilan lain yang diubah setelahnya dibiarkan.
        if (now && layoutOf(now).width === wanted) {
          return updatePage(page.id, withWidth(now, before))
        }
      })
    }
    report.push(`${width} width`)
  }
  if (favorite !== undefined) {
    const before = (await fetchFavorites()).includes(page.id)
    if (before !== favorite) {
      await setFavorite(page.id, favorite)
      change.undoWith(() => setFavorite(page.id, before))
    }
    report.push(favorite ? "in Favorites" : "not in Favorites")
  }
  if (report.length === 0) {
    throw new ToolError(
      "Say what to change: title, icon, cover, place, width, favorite, or is_template."
    )
  }
  return `“${titleOf(page)}” (${page.id}): ${report.join(", ")}.`
}

function findPlace(
  space: Workspace,
  page: Page,
  wantedParent?: string,
  wantedSibling?: string
): Pick<Page, "parent" | "position"> {
  const { pages } = space
  const isRow = space.isTable(page.parent)
  if (isRow) refuseLockedRows(space, page.parent!)
  const parent =
    wantedParent === undefined
      ? undefined
      : wantedParent.trim()
        ? space.page(wantedParent)
        : null
  let target: Pick<Page, "parent" | "position"> | null
  if (wantedSibling !== undefined) {
    const sibling = space.page(wantedSibling)
    if (parent !== undefined && sibling.parent !== (parent?.id ?? null)) {
      throw new ToolError(
        `“${titleOf(sibling)}” is not directly inside that parent.`
      )
    }
    target =
      sibling.id === page.id
        ? null
        : resolveDrop(pages, page.id, sibling.id, "after")
  } else if (parent) {
    target = ancestors(pages, parent.id).some((p) => p.id === page.id)
      ? null
      : { parent: parent.id, position: lastPosition(pages, parent.id) }
  } else {
    target = { parent: null, position: lastPosition(pages, null) }
  }
  if (!target) {
    throw new ToolError(`“${titleOf(page)}” can’t be placed inside itself.`)
  }
  if (target.parent === page.parent) return target
  if (isRow) throw new ToolError("A row can’t leave its table.")
  if (space.isTable(target.parent)) {
    throw new ToolError("A page can’t become a row. Use add_rows instead.")
  }
  return target
}

// ── Trash ────────────────────────────────────────────────────────────────────

const countInside = (space: Workspace, page: Page) =>
  space.pages.filter(
    (other) =>
      other.id !== page.id &&
      !isInTrash(space.pages, other.id) &&
      ancestors(space.pages, other.id).some((p) => p.id === page.id)
  ).length

export async function trashPages(
  { pages: references, table }: { pages: string[]; table?: string },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const home = table === undefined ? undefined : space.table(table).id
  const pages = [
    ...new Set(
      references.map((text) =>
        home ? space.row(home, text) : space.page(text)
      )
    ),
  ]
  for (const page of pages) {
    if (page.synced) {
      throw new ToolError(
        "A synced block can’t be moved to the Trash. Remove it from its page with edit_page."
      )
    }
    refuseLocked(space, page)
  }
  const list: string[] = []
  for (const page of pages) {
    const inside = countInside(space, page)
    if (!(await trashPage(page.id))) break
    change.undoWith(() => restorePage(page))
    list.push(
      `- ${kindOf(space, page)}: ${titleOf(page)} (${page.id})` +
        (inside > 0
          ? `, with ${plural(inside, space.isTable(page.id) ? "row" : "page")} inside`
          : "")
    )
  }
  return list.length > 0 ? `Moved to the Trash:\n${list.join("\n")}` : ""
}

export async function restorePages(
  { pages: references }: { pages: string[] },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const pages = [...new Set(references.map((text) => space.trashed(text)))]
  for (const page of pages) {
    if (space.isTable(page.parent)) refuseLockedRows(space, page.parent!)
  }
  const list: string[] = []
  for (const page of pages) {
    if (!(await restorePage(page))) break
    const { trashedAt, parent: home, position } = page
    change.undoWith(() =>
      updatePage(page.id, { trashedAt, parent: home, position })
    )
    const parent = newest(page.id)?.parent
    list.push(
      `- ${titleOf(page)} (${page.id})${parent ? ` in “${space.title(parent)}”` : ", at the top level"}`
    )
  }
  return list.length > 0 ? `Restored:\n${list.join("\n")}` : ""
}

/** Ubah isi sebuah kontrol di halaman. */
export const withControl = (blocks: Blocks, id: string, value: string) =>
  mapNodes(blocks, (node) => {
    const props = node.props as { id?: string } | undefined
    return node.type === CONTROL && props?.id === id
      ? { ...node, props: { ...props, value } }
      : undefined
  })
