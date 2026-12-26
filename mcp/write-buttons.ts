import { BUTTON, mapNodes } from "../src/lib/blocks"
import { pageButtonProps, type PageButton } from "../src/lib/button-steps"
import { controlColumn } from "../src/lib/controls"
import { loadContent, type Blocks } from "../src/lib/documents"
import { trailingBlanks } from "../src/lib/markdown-page"
import { controlsIn } from "../src/lib/page-formulas"
import type { Change } from "./changes"
import { Describer, buttonsIn } from "./describe"
import { lines, titleOf } from "./read"
import type { LookInput, StepInput } from "./shapes"
import { StepBuilder } from "./steps"
import { ToolError, Workspace } from "./workspace"
import { refuseLocked, restoreBlocks, saveBlocks } from "./write-pages"
import { choose } from "./write-rows"

// Tombol di tengah halaman. Tempatnya diatur lewat Markdown, dan yang
// dikerjakannya di sini.

const MAX_LABEL = 200

export async function setButton(
  {
    page: reference,
    button: wanted,
    label: givenLabel,
    steps: givenSteps,
    look: givenLook,
  }: {
    page: string
    button?: string
    label?: string
    steps?: StepInput[]
    look?: LookInput
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const page = space.page(reference)
  if (space.isTable(page.id)) {
    throw new ToolError(
      `“${titleOf(page)}” is a table. Its buttons are columns: use update_table.`
    )
  }
  refuseLocked(space, page)
  const current = await loadContent(page.id)
  const buttons = buttonsIn(current.value)
  const known =
    wanted === undefined
      ? undefined
      : choose(
          buttons.map(({ id, button }) => ({
            id,
            name: button.label,
            steps: button.steps,
            look: button.look,
          })),
          wanted,
          page
        )
  const label = (givenLabel ?? known?.name ?? "").trim().slice(0, MAX_LABEL)
  if (!label || (!known && !givenSteps)) {
    throw new ToolError(
      "A new button needs label and steps. To change one, give button."
    )
  }
  const controls = controlsIn(current.value)
  const columns = controls.map(controlColumn)
  const builder = new StepBuilder(() => space, {
    at: "page",
    controls,
    columns,
    buttons,
  })
  const id = known?.id ?? crypto.randomUUID()
  const next: PageButton = {
    label,
    steps: givenSteps
      ? await builder.steps(givenSteps, id)
      : (known?.steps ?? []),
    look: givenLook
      ? builder.look(givenLook, known?.look)
      : (known?.look ?? {}),
  }

  const props = pageButtonProps(next)
  let blocks: Blocks
  if (known) {
    blocks = mapNodes(current.value, (node) =>
      node.type === BUTTON && node.id === id
        ? { ...node, props: { ...(node.props as object), ...props } }
        : undefined
    )
  } else {
    // Baris kosong di akhir halaman tetap di akhir.
    const blanks = trailingBlanks(current.value).length
    const end = current.value.length - blanks
    blocks = [
      ...current.value.slice(0, end),
      { id, type: BUTTON, props, children: [] },
      ...current.value.slice(end),
    ] as Blocks
  }
  const saved = await saveBlocks(space, page, current, blocks)
  change.undoWith(restoreBlocks(space, page, current.value, saved))
  return lines(
    `${known ? "Changed" : "Added"} a button on “${titleOf(page)}” (${page.id}):`,
    [Describer.ofPage(space, blocks).button(id, next)],
    !known &&
      "It’s at the end of the page. To place it elsewhere, move its line with edit_page."
  )
}
