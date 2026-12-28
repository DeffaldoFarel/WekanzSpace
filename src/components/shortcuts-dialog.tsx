import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { keysOf } from "@/lib/keys"

/** Beberapa cara dipisahkan dengan spasi. */
const GROUPS: { title: string; items: [what: string, shortcuts: string][] }[] =
  [
    {
      title: "General",
      items: [
        ["Search pages", "Mod+K"],
        ["Open or close the sidebar", "Mod+\\"],
        ["Undo, in text and tables", "Mod+Z"],
        ["Redo", "Mod+Shift+Z"],
        ["Show this list", "Mod+/"],
        ["Close the side panel or a menu", "Esc"],
      ],
    },
    {
      title: "Tables",
      items: [
        ["Move between cells", "↑ ↓ ← →"],
        ["First or last cell of the row", "Home End"],
        ["Edit the cell", "Enter"],
        ["Next or previous cell while typing", "Tab Shift+Tab"],
        ["New line in a text cell", "Shift+Enter"],
        ["Cancel the edit", "Esc"],
        ["Select more cells", "Shift+↑ Shift+↓ Shift+← Shift+→"],
        ["Select all cells", "Mod+A"],
        ["Copy or paste cells", "Mod+C Mod+V"],
        ["Fill down from the top row", "Mod+D"],
        ["Fill right from the first column", "Mod+R"],
        ["Open the row", "Mod+Enter"],
        ["Clear the cells", "Delete"],
      ],
    },
    {
      title: "Writing",
      items: [
        ["Insert a block", "/"],
        ["Mention a page or date", "@"],
        ["Bold", "Mod+B"],
        ["Italic", "Mod+I"],
        ["Underline", "Mod+U"],
        ["Strikethrough", "Mod+Shift+S"],
        ["Inline code", "Mod+E"],
        ["Link the selected text", "Mod+K"],
      ],
    },
    {
      title: "Blocks",
      items: [
        ["New line in the same block", "Shift+Enter"],
        ["Indent or outdent", "Tab Shift+Tab"],
        ["Move the block up or down", "Mod+Shift+↑ Mod+Shift+↓"],
        ["Text", "Mod+Alt+0"],
        ["Heading 1 to 3", "Mod+Alt+1 Mod+Alt+2 Mod+Alt+3"],
        ["Numbered list", "Mod+Shift+7"],
        ["Bullet list", "Mod+Shift+8"],
        ["Check list", "Mod+Shift+9"],
      ],
    },
  ]

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-3xl">
        <div className="pr-8">
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription className="sr-only">
            What each key does, by where you use it.
          </DialogDescription>
        </div>
        <div className="gap-x-8 sm:columns-2">
          {GROUPS.map(({ title, items }) => (
            <section key={title} className="mb-5 break-inside-avoid">
              <h3 className="border-b pb-1 font-medium">{title}</h3>
              <dl>
                {items.map(([what, shortcuts]) => (
                  <div
                    key={what}
                    className="flex min-h-7 items-center justify-between gap-4 py-1"
                  >
                    <dt className="text-muted-foreground">{what}</dt>
                    <dd className="flex shrink-0 flex-wrap justify-end gap-x-2 gap-y-1">
                      {shortcuts.split(" ").map((shortcut) => (
                        <Keys key={shortcut} shortcut={shortcut} />
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export const Keys = ({ shortcut }: { shortcut: string }) => (
  <span className="flex gap-0.5">
    {keysOf(shortcut).map((key) => (
      <kbd
        key={key}
        className="min-w-5 border bg-muted/50 px-1 text-center font-sans text-[0.625rem] leading-4"
      >
        {key}
      </kbd>
    ))}
  </span>
)
