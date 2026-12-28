import { useState } from "react"
import { filterSuggestionItems } from "@blocknote/core"
import { SuggestionMenuController } from "@blocknote/react"
import { useNavigate } from "@tanstack/react-router"
import { TemplateDialog } from "@/components/template-dialog"
import { usePages } from "@/lib/pages"
import { BlockList } from "./block-list"
import { PagePickerDialog } from "./page-picker"
import type { Editor } from "./schema"
import { insertPageLink, slashItems } from "./slash-items"
import { NOT_INSERTED, withRecent } from "./recent-items"

/** Menu "/": blok, template, dan tindakan atas blok ini. */
export function SlashMenu({
  editor,
  pageId,
  onMove,
}: {
  editor: Editor
  pageId: string
  onMove: (blocks: string[]) => void
}) {
  const navigate = useNavigate()
  const pages = usePages().data ?? []
  const [linking, setLinking] = useState(false)
  const [templating, setTemplating] = useState(false)
  const open = (page: string) =>
    void navigate({ to: "/p/$pageId", params: { pageId: page } })
  const itemsFor = (query: string) =>
    filterSuggestionItems(
      withRecent(
        query,
        slashItems(editor, query, {
          pageId,
          open,
          move: onMove,
          linkPage: () => setLinking(true),
          newFromTemplate: () => setTemplating(true),
        })
      ),
      query
    )
  return (
    <>
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) =>
          // Satu baris per pilihan, supaya lebih banyak yang terlihat.
          itemsFor(query).map((item) => ({ ...item, size: "small" as const }))
        }
      />
      <BlockList
        editor={editor}
        itemsFor={(query) =>
          itemsFor(query).filter(
            ({ group = "" }) => !NOT_INSERTED.includes(group)
          )
        }
      />
      <PagePickerDialog
        open={linking}
        onClose={() => setLinking(false)}
        title="Link to page"
        label="Search for a page to link"
        placeholder="Link to page…"
        allowed={(page) => page.id !== pageId}
        onSelect={(page) => {
          setLinking(false)
          insertPageLink(editor, page.id)
        }}
      />
      <TemplateDialog
        pages={pages}
        target={templating ? { parent: pageId } : null}
        onClose={() => setTemplating(false)}
        onCreated={(page) => insertPageLink(editor, page)}
      />
    </>
  )
}
