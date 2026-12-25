import { moveFormula } from "./formula"
import {
  linkTarget,
  mapLook,
  mapSteps,
  type ButtonLook,
  type Step,
} from "./table"

// Isi pengaturan tombol. Tombol di tabel menyimpannya di kolomnya, tombol di
// halaman di bloknya. Yang menjalankannya ada di buttons.ts.

/** Pengaturan sebuah tombol di halaman. */
export type PageButton = { label: string; steps: Step[]; look: ButtonLook }

/** Yang disimpan di `props` bloknya. */
type Props = {
  label?: unknown
  steps?: unknown
  look?: unknown
  /** Tombol dari sebelum ia bisa menjalankan beberapa langkah. */
  action?: unknown
  source?: unknown
  target?: unknown
}

function parse<T>(
  json: unknown,
  fallback: T,
  isValid: (v: unknown) => boolean
) {
  if (typeof json !== "string" || !json) return fallback
  try {
    const value: unknown = JSON.parse(json)
    return isValid(value) ? (value as T) : fallback
  } catch {
    return fallback
  }
}

export function readPageButton(props: unknown): PageButton {
  const { label, steps, look, action, source, target } = (props ?? {}) as Props
  const text = (value: unknown) => (value === undefined ? "" : String(value))
  const template = text(source) || undefined
  const old: Step =
    action === "row"
      ? { kind: "add", table: text(target), values: [], template, open: true }
      : { kind: "page", parent: text(target), template, open: true }
  return {
    label: text(label),
    steps: parse<Step[]>(steps, text(label) ? [old] : [], Array.isArray),
    look: parse<ButtonLook>(
      look,
      {},
      (v) => typeof v === "object" && v !== null && !Array.isArray(v)
    ),
  }
}

export const pageButtonProps = ({ label, steps, look }: PageButton) => ({
  label,
  steps: JSON.stringify(steps),
  look: Object.keys(look).length > 0 ? JSON.stringify(look) : "",
  action: "page" as const,
  source: "",
  target: "",
})

/** Arahkan tabel, template, dan halaman tujuan ke penggantinya. */
export const moveSteps = (steps: Step[], move: (id: string) => string) =>
  steps.map((step): Step => {
    const moved = { ...step } as Step & {
      table?: string
      parent?: string
      page?: string
    }
    if (moved.table) moved.table = move(moved.table)
    if (moved.parent) moved.parent = move(moved.parent)
    if (moved.page) moved.page = move(moved.page)
    if ("template" in moved && moved.template) {
      moved.template = move(moved.template)
    }
    return moved
  })

/** Tombol di salinan halaman memakai tabel dan halaman salinannya. */
export function movePageButton(
  props: unknown,
  move: (id: string) => string
): Record<string, unknown> {
  const { label, steps, look } = readPageButton(props)
  // Yang belum diatur dibiarkan apa adanya.
  if (!label) return props as Record<string, unknown>
  const formula = (source: string) => moveFormula(source, move)
  return pageButtonProps({
    label,
    steps: moveSteps(mapSteps(steps, formula), move),
    look: mapLook(look, formula),
  })
}

/** Isiannya lengkap. Tabel dan kolomnya baru diperiksa saat ditekan. */
export function isStepReady(step: Step, onPage = false): boolean {
  switch (step.kind) {
    case "fill":
      return !onPage && step.values.length > 0
    case "add":
      return step.table !== ""
    case "change":
      return step.table !== "" && step.values.length > 0
    case "duplicate":
    case "delete":
    case "show":
      return onPage ? Boolean(step.table) : step.table !== ""
    case "export":
      return Boolean(step.table)
    case "push":
      return step.table !== "" && step.button !== ""
    case "copyPage":
      return step.page !== ""
    case "open":
      return Boolean(
        step.column || step.formula || (step.url && linkTarget(step.url.trim()))
      )
    case "copy":
      return step.content.value !== null && step.content.value !== ""
    case "control":
      return step.control !== ""
    default:
      return true
  }
}
