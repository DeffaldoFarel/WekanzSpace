import { createCheckListItemBlockSpec } from "@blocknote/core"
import { isUsable } from "./use-editable"

const base = createCheckListItemBlockSpec()
type Render = NonNullable<typeof base.implementation.render>
const original = base.implementation.render as Render

/** Kotak bawaannya hanya bisa dicentang selama tulisannya bisa diubah. */
const render: Render = function (...args) {
  const [block, editor] = args
  const view = original.apply(this, args)
  const old = (view.dom as ParentNode).querySelector("input")!
  // Salinannya tidak membawa pendengar bawaannya.
  const box = old.cloneNode() as HTMLInputElement
  box.disabled = !isUsable(editor)
  box.addEventListener("change", () => {
    if (!isUsable(editor)) return
    editor.updateBlock(block, { props: { checked: box.checked } })
  })
  old.replaceWith(box)
  return view
}

export const checkListItem = {
  ...base,
  implementation: { ...base.implementation, render },
}
