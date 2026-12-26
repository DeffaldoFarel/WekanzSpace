import { isInTrash, type Page } from "../src/lib/page-tree"
import { builtInTemplates } from "../src/lib/templates"
import { ToolError, type Workspace } from "./workspace"

// Template halaman dan template baris, menurut nama atau ID-nya.

const named = (pages: Page[], wanted: string) => {
  const name = wanted.trim().toLowerCase()
  return pages.find(
    ({ id, title }) =>
      id === wanted.trim() || (title ?? "").trim().toLowerCase() === name
  )
}
const listed = (pages: Page[]) =>
  pages.map((page) => `${page.title || "Untitled"} (${page.id})`)

export function findTemplate(space: Workspace, wanted: string) {
  const name = wanted.trim().toLowerCase()
  const builtIn = builtInTemplates.find(
    (t) => t.id === name || t.name.toLowerCase() === name
  )
  if (builtIn) return builtIn
  const own = space.pages.filter(
    (page) =>
      page.template &&
      !space.isTable(page.parent) &&
      !isInTrash(space.pages, page.id)
  )
  const page = named(own, wanted)
  if (page) return page
  throw new ToolError(
    `There’s no “${wanted}” template. Templates: ${[
      ...builtInTemplates.map((t) => t.name),
      ...listed(own),
    ].join(", ")}`
  )
}

export const rowTemplates = (space: Workspace, table: string) =>
  space.pages.filter(
    (page) => page.parent === table && page.template && !page.trashedAt
  )

export function findRowTemplate(
  space: Workspace,
  table: string,
  wanted: string
) {
  const templates = rowTemplates(space, table)
  const found = named(templates, wanted)
  if (found) return found
  throw new ToolError(
    `There’s no “${wanted}” row template. Templates: ${listed(templates).join(", ") || "none"}`
  )
}
