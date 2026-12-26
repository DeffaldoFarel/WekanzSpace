import type { Page } from "./page-tree"
import type { DatabaseConfig, Repeat } from "./table"

/** Baris berulang yang templatenya masih ada; yang di Trash sedang berhenti. */
export const repeatsOf = (
  { automations }: Pick<DatabaseConfig, "automations">,
  templates: Page[]
): { repeat: Repeat; template: Page }[] =>
  (automations?.repeats ?? []).flatMap((repeat) => {
    const template = templates.find((page) => page.id === repeat.template)
    return template ? [{ repeat, template }] : []
  })
