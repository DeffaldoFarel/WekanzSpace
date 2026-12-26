import { useCallback, useSyncExternalStore } from "react"
import { createExtension } from "@blocknote/core"
import type { Node } from "@tiptap/pm/model"
import { Plugin } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { DASHBOARD, DATABASE } from "@/lib/blocks"
import { CONTROL, controlName, readControl, type Control } from "@/lib/controls"
import { parseCards } from "@/lib/dashboard"
import { newId, uniqueName } from "@/lib/table"

type Source = {
  readonly prosemirrorState: { doc: Node }
  onChange: (callback: () => void) => (() => void) | undefined
}

const NONE: Control[] = []
/** Satu daftar untuk semua rumus di editor, diganti hanya bila isinya beda. */
const known = new WeakMap<Source, { doc: Node; controls: Control[] }>()

function positions(doc: Node) {
  const found: { pos: number; control: Control }[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === CONTROL) {
      found.push({ pos, control: readControl(node.attrs) })
    }
  })
  return found
}

/** Semua kontrol di editor ini sekarang. */
export function controlsOf(editor: unknown): Control[] {
  const source = editor as Source
  const { doc } = source.prosemirrorState
  const before = known.get(source)
  if (before?.doc === doc) return before.controls
  const next = positions(doc).map(({ control }) => control)
  const controls =
    before && JSON.stringify(before.controls) === JSON.stringify(next)
      ? before.controls
      : next.length > 0
        ? next
        : NONE
  known.set(source, { doc, controls })
  return controls
}

/** Isi sebuah kontrol dari luar, misalnya dari tombol. */
export function setControl(editor: unknown, id: string, value: string) {
  const view = (editor as { prosemirrorView: EditorView }).prosemirrorView
  const found = positions(view.state.doc).find((c) => c.control.id === id)
  if (!found) return
  view.dispatch(view.state.tr.setNodeAttribute(found.pos, "value", value))
}

/**
 * Ubah pengaturan sebuah kontrol dari luar, misalnya untuk mengurungkannya
 * setelah panelnya ditutup. False bila kontrolnya sudah tidak ada.
 */
export function changeControl(
  editor: unknown,
  id: string,
  change: (now: Control) => Partial<Control>
): boolean {
  const { prosemirrorView: view } = editor as { prosemirrorView?: EditorView }
  if (!view || view.isDestroyed) return false
  const found = positions(view.state.doc).find((c) => c.control.id === id)
  if (!found) return false
  const { tr } = view.state
  for (const [name, value] of Object.entries(change(found.control))) {
    tr.setNodeAttribute(found.pos, name, value)
  }
  view.dispatch(tr)
  return true
}

export const useControls = (editor: unknown) =>
  useSyncExternalStore(
    useCallback(
      (listener) => (editor as Source).onChange(listener) ?? (() => {}),
      [editor]
    ),
    () => controlsOf(editor)
  )

/** Tabel yang tampil di editor ini, sendiri atau di ringkasan. */
export function tablesOn(editor: unknown): string[] {
  const found = new Set<string>()
  type Block = { type: string; props: Record<string, unknown> }
  const source = editor as {
    forEachBlock: (visit: (block: Block) => boolean) => void
  }
  source.forEachBlock(({ type, props }) => {
    if (type === DATABASE && props.databaseId) {
      found.add(String(props.databaseId))
    }
    if (type === DASHBOARD) {
      parseCards(props.cards).forEach((card) => found.add(card.table))
    }
    return true
  })
  return [...found]
}

/**
 * Kontrol yang disalin di halaman yang sama mendapat ID dan namanya sendiri.
 * Tanpa itu rumus tidak tahu salinan mana yang dibacanya.
 */
export const uniqueControls = createExtension({
  key: "uniqueControls",
  prosemirrorPlugins: [
    new Plugin({
      appendTransaction(transactions, before, after) {
        if (!transactions.some((tr) => tr.docChanged)) return null
        const now = positions(after.doc)
        const ids = new Set(now.map(({ control }) => control.id))
        if (ids.size === now.length && !ids.has("")) return null

        // Yang sudah ada lebih dulu tetap memakai ID-nya.
        const kept = new Map<string, number>()
        for (const { pos, control } of positions(before.doc)) {
          const moved = transactions.reduce((at, tr) => tr.mapping.map(at), pos)
          if (now.some((n) => n.pos === moved && n.control.id === control.id)) {
            kept.set(control.id, moved)
          }
        }
        const { tr } = after
        const names = now.map(({ control }) => ({ name: controlName(control) }))
        for (const { pos, control } of now) {
          const { id } = control
          if (id && !kept.has(id)) kept.set(id, pos)
          if (id && kept.get(id) === pos) continue
          const name = uniqueName(controlName(control), names)
          names.push({ name })
          tr.setNodeMarkup(pos, undefined, {
            ...after.doc.nodeAt(pos)!.attrs,
            id: newId(),
            name,
          })
        }
        return tr
      },
    }),
  ],
})

/** Yang baru disisipkan langsung membuka pengaturannya. */
const fresh = new Set<string>()
export const NEW_FORMULA = "formula"
export const openNext = (id: string) => fresh.add(id)
export const isFresh = (id: string) => fresh.has(id)
export const forgetFresh = (id: string) => fresh.delete(id)
