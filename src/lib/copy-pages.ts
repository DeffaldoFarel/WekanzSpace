import { ClientResponseError } from "@wekanz/baseforge"
import { toast } from "sonner"
import { bf, errorMessage } from "./baseforge"
import { PAGE_LINK, fileRefs, isBlank, rewriteBlocks } from "./blocks"
import { downloadFile, saveContent, uploadFile, type Blocks } from "./documents"
import { createPage, deletePage, queryClient } from "./pages"
import { resolveDrop, type Page, type PageNode } from "./page-tree"
import { flatten, takeSnapshot } from "./snapshot"

const copyTitle = (page: Page) =>
  `${(page.title || "Tanpa judul").slice(0, 480)} (salinan)`

/**
 * Simpan `blocks` sebagai isi halaman baru `page`. File ikut disalin, karena
 * file asli terhapus bersama halaman asalnya. Tautan ke halaman yang juga
 * disalin diarahkan ke salinannya.
 */
async function copyContent(
  blocks: Blocks,
  page: string,
  copies: ReadonlyMap<string, string> = new Map()
) {
  const files = new Map<string, string>()
  for (const { url, name } of fileRefs(blocks)) {
    try {
      const blob = await downloadFile(url)
      const file = new File([blob], name, { type: blob.type })
      files.set(url, await uploadFile(page, file))
    } catch (error) {
      // File yang memang sudah hilang tidak boleh menghalangi penyalinan.
      if (!(error instanceof ClientResponseError && error.status === 404)) {
        throw error
      }
    }
  }
  const copied = rewriteBlocks(blocks, {
    file: (url) => files.get(url) ?? url,
    page: (id, original) => {
      const copy = copies.get(id)
      if (!copy) return original
      return original.type === PAGE_LINK
        ? { ...original, props: { pageId: copy } }
        : { ...original, href: `/p/${copy}` }
    },
  })
  await saveContent(page, copied, "")
}

/** Menyimpan `blocks` sebagai halaman baru di sebelah halaman asalnya. */
export async function createCopy(source: Page, blocks: Blocks) {
  const page = await createPage(source.parent, copyTitle(source))
  if (!page) return null
  try {
    await copyContent(blocks, page.id)
    return page
  } catch (error) {
    toast.error(errorMessage(error))
    void deletePage(page.id)
    return null
  }
}

/**
 * Salin halaman beserta sub-halaman, tabel, dan filenya, tepat di bawah yang
 * asli. Riwayatnya tidak ikut. Mengembalikan ID salinannya.
 */
export async function duplicatePage(id: string): Promise<string> {
  const { roots, pages, contents, databases, values } = await takeSnapshot(id)
  const [root] = roots
  if (!root) throw new Error("Halaman ini tidak ditemukan.")
  const userId = bf.auth.user!.id
  const copies = new Map(
    flatten(roots).map((node) => [node.id, crypto.randomUUID()])
  )
  const rootCopy = copies.get(id)!

  const copy = async (node: PageNode) => {
    const page = copies.get(node.id)!
    await bf.collection("pages").createWithId(page, {
      userId,
      title: node === root ? copyTitle(root) : node.title,
      parent: node === root ? root.parent : copies.get(node.parent!),
      position:
        node === root
          ? resolveDrop(pages, page, id, "after")!.position
          : node.position,
    })
    const database = databases.get(node.id)
    if (database) {
      await bf.collection("databases").createWithId(page, {
        userId,
        page,
        columns: database.columns,
        views: database.views,
      })
    }
    const properties = values.get(node.id)
    if (properties) {
      await bf.collection("page_properties").createWithId(page, {
        userId,
        page,
        database: copies.get(node.parent!) ?? node.parent,
        properties,
      })
    }
    const blocks = contents.get(node.id) ?? []
    if (!isBlank(blocks)) await copyContent(blocks, page, copies)
  }

  try {
    // Induk harus ada sebelum anaknya, jadi satu tingkat demi satu tingkat.
    let level = roots
    while (level.length > 0) {
      for (let i = 0; i < level.length; i += 6) {
        await Promise.all(level.slice(i, i + 6).map(copy))
      }
      level = level.flatMap((node) => node.children)
    }
  } catch (error) {
    // Salinan setengah jadi ikut terhapus bersama induknya.
    await bf
      .collection("pages")
      .delete(rootCopy)
      .catch(() => {})
    throw error
  } finally {
    await Promise.all(
      ["databases", "values", "pages"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })
      )
    )
  }
  return rootCopy
}
