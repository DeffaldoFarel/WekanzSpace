import { toast } from "sonner"
import { BOOKMARK, EMBED, linkedPage, PAGE_LINK } from "@/lib/blocks"
import { knownEmbed } from "@/lib/embeds"
import { linkPreview } from "@/lib/link-preview"
import { queryClient } from "@/lib/pages"
import type { Editor } from "./schema"

/** Cara menampilkan sebuah tautan: di tengah tulisan, kartu, atau isinya. */
export type LinkKind = "link" | "card" | "embed"

type Update = Parameters<Editor["updateBlock"]>[1]

/** Alamat di blok yang isinya hanya satu tautan. */
export function onlyLink(block: { content?: unknown }): string | undefined {
  if (!Array.isArray(block.content)) return undefined
  const parts = (
    block.content as { type: string; text?: string; href?: string }[]
  ).filter(({ type, text }) => type !== "text" || text?.trim())
  return parts.length === 1 && parts[0].type === "link"
    ? parts[0].href
    : undefined
}

/** Lanjutkan menulis di bawah blok yang tidak bisa ditulisi. */
function writeBelow(editor: Editor, id: string) {
  if (!editor.getBlock(id)) return
  const next =
    editor.getNextBlock(id) ??
    editor.insertBlocks([{ type: "paragraph" }], id, "after")[0]
  if (!Array.isArray(next.content)) return
  editor.setTextCursorPosition(next, "start")
  editor.focus()
}

/** Situs yang tidak dikenal ditanya dulu, karena banyak yang melarangnya. */
async function canEmbed(url: string) {
  if (knownEmbed(url)) return true
  if (!url.startsWith("https:")) return false
  const id = toast.loading("Memeriksa apakah situsnya bisa disematkan…")
  const preview = await queryClient
    .fetchQuery(linkPreview(url))
    .catch(() => null)
  toast.dismiss(id)
  return preview?.frame ?? false
}

/** Tampilkan `url` di blok `id` dengan cara yang dipilih. */
export async function showLink(
  editor: Editor,
  id: string,
  kind: LinkKind,
  url: string,
  title = ""
) {
  const page = linkedPage(url)
  let update: Update
  if (kind === "link") {
    update = {
      type: "paragraph",
      content: [{ type: "link", href: url, content: title || url }],
    }
  } else if (page) {
    // Halaman sendiri sudah punya tautan yang mengikuti judulnya.
    update = {
      type: "paragraph",
      content: [{ type: PAGE_LINK, props: { pageId: page } }],
    }
  } else if (kind === "embed" && (await canEmbed(url))) {
    update = { type: EMBED, props: { url } }
  } else {
    if (kind === "embed") {
      toast.info("Situs ini tidak mengizinkan isinya disematkan.", {
        description: "Tautannya ditampilkan sebagai kartu.",
      })
    }
    update = { type: BOOKMARK, props: { url } }
  }
  // Sementara diperiksa, bloknya bisa saja sudah dihapus.
  if (!editor.isEditable || !editor.getBlock(id)) return
  editor.updateBlock(id, update)
  if (update.type !== "paragraph") writeBelow(editor, id)
}
