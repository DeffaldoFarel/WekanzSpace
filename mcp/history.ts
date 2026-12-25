import { shownRefs } from "../src/lib/blocks"
import { formatRange, thisMinute } from "../src/lib/calendar"
import { loadContent } from "../src/lib/documents"
import {
  listVersions,
  loadVersion,
  MAX_VERSIONS,
  type PageVersion,
} from "../src/lib/history"
import { isInTrash } from "../src/lib/page-tree"
import type { Page } from "../src/lib/page-tree"
import type { Change } from "./changes"
import { lines, pageMarkdown, partOf, section, titleOf } from "./read"
import { ToolError, Workspace } from "./workspace"
import { refuseLocked, restoreBlocks, saveBlocks } from "./write-pages"

// Isi lama halaman: riwayat yang sama dengan Page history di aplikasi.

const timeOf = ({ savedAt }: PageVersion) =>
  formatRange(thisMinute(new Date(savedAt)))

function withContent(space: Workspace, reference: string) {
  const page = space.page(reference)
  if (space.isTable(page.id)) {
    throw new ToolError(
      `“${titleOf(page)}” is a table. Only the text of pages and rows has earlier versions.`
    )
  }
  return page
}

async function findVersion(page: Page, id: string) {
  const version = (await listVersions(page.id)).find((v) => v.id === id.trim())
  if (version) return version
  throw new ToolError(
    `“${titleOf(page)}” has no version “${id}”. Call page_history without version to see them.`
  )
}

export async function pageHistory({
  page: reference,
  version: wanted,
  offset = 1,
}: {
  page: string
  version?: string
  offset?: number
}): Promise<string> {
  const space = await Workspace.open()
  const page = withContent(space, reference)
  const name = `“${titleOf(page)}” (${page.id})`
  if (wanted === undefined) {
    const versions = await listVersions(page.id)
    if (versions.length === 0) return `${name} has no earlier versions yet.`
    return lines(
      `Earlier versions of ${name}, newest first, by when they were saved. What the page says now is not in this list.`,
      versions.map((version) => `- ${version.id}: ${timeOf(version)}`),
      versions.length === MAX_VERSIONS && "Older versions are not kept."
    )
  }
  const version = await findVersion(page, wanted)
  const blocks = await loadVersion(version)
  const body = (await pageMarkdown(space, blocks)).split("\n")
  return lines(
    `${name} as it was on ${timeOf(version)} (version ${version.id}). Formulas show today’s results.`,
    "",
    partOf(body, offset).lines
  )
}

export async function restoreVersion(
  { page: reference, version: wanted }: { page: string; version: string },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const page = withContent(space, reference)
  refuseLocked(space, page)
  const version = await findVersion(page, wanted)
  const [blocks, current] = await Promise.all([
    loadVersion(version),
    loadContent(page.id),
  ])
  const saved = await saveBlocks(space, page, current, blocks)
  change.undoWith(restoreBlocks(space, page, current.value, saved))
  const trashed = shownRefs(blocks).tables.filter((id) =>
    isInTrash(space.pages, id)
  )
  return lines(
    `“${titleOf(page)}” (${page.id}) is back to how it was on ${timeOf(version)}. What it said before this is in its page history.`,
    section(
      "It shows tables that are in the Trash. Bring them back with restore if the user wants them:",
      trashed.map((id) => `- ${space.title(id)} (${id})`)
    )
  )
}
