import { createCheckListItemBlockSpec } from "@blocknote/core"
import { newId } from "@/lib/table"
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
  // Dibacakan dengan tulisannya, atau "To-do" selama masih kosong.
  box.ariaLabel = "To-do"
  if (view.contentDOM) {
    view.contentDOM.id = `to-do-${newId()}`
    box.setAttribute("aria-labelledby", view.contentDOM.id)
  }
  // Ruang di sekitar kotaknya ikut mencentang, tanpa memunculkan papan ketik.
  const area = box.parentElement!
  area.addEventListener("mousedown", (event) => {
    if (event.target === area) event.preventDefault()
  })
  area.addEventListener("click", (event) => {
    if (event.target === area) box.click()
  })
  return view
}

export const checkListItem = {
  ...base,
  implementation: { ...base.implementation, render },
}
