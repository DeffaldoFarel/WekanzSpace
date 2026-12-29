import type { BatchRequest } from "@wekanz/baseforge"
import { bf, showError, inTransactions } from "./baseforge"
import { PAGE_LINK, fileRefs, isBlank, rewriteBlocks } from "./blocks"
import { copyFile, copyFileRefs } from "./copy-files"
import { fileName, isFileUrl, withName } from "./file-ref"
import type { Database } from "./databases"
import { newContent, saveContent, type Blocks } from "./documents"
import { createPage, deletePage, queryClient } from "./pages"
import {
  lastPosition,
  resolveDrop,
  type Page,
  type PageNode,
} from "./page-tree"
import { flatten, takeSnapshot } from "./snapshot"
import type { Values } from "./table"
import { mergeReminders } from "./text-dates"
import { copyFormulas, copyRelations } from "./tables"
import { isRanKey } from "./automation"

const copyTitle = (page: Page) =>
  `${(page.title || "Untitled").slice(0, 480)} (copy)`

const lookFiles = ({ icon, cover }: Page) =>
  Object.entries({ icon, cover }).filter(([, url]) => isFileUrl(url))

/** Ikon dan sampul berupa file baru bisa disalin setelah halamannya ada. */
async function copyLook(source: Page, page: string) {
  const patch: Partial<Page> = {}
  for (const [key, value] of lookFiles(source)) {
    const [{ url, name }] = fileRefs([{ props: { url: value } }] as Blocks)
    const copy = await copyFile(url, name, page)
    if (copy) patch[key as "icon" | "cover"] = copy
  }
  if (Object.keys(patch).length > 0) {
    await bf.collection("pages").update(page, patch)
  }
}
/** Kuncinya tidak ikut, karena salinan biasanya dibuat untuk diubah. */
const look = ({ icon, cover, layout }: Page) => ({
  icon: isFileUrl(icon) ? null : (icon ?? null),
  cover: isFileUrl(cover) ? null : (cover ?? null),
  layout: layout ?? null,
})

type ContentOptions = {
  /** ID salinan dari tiap halaman yang ikut disalin. */
  copies?: ReadonlyMap<string, string>
  text?: (text: string) => string
}

/** Arahkan tautan ke halaman dan file salinannya. */
const relink = (
  blocks: Blocks,
  { copies = new Map(), text }: ContentOptions,
  files: ReadonlyMap<string, string> = new Map()
) =>
  rewriteBlocks(blocks, {
    text,
    file: (url) => files.get(url) ?? url,
    database: (id) => copies.get(id) ?? id,
    page: (id, original) => {
      const copy = copies.get(id)
      if (!copy) return original
      if (original.type === PAGE_LINK) {
        return { ...original, props: { pageId: copy } }
      }
      // ID blok di salinannya sama, jadi tautan ke blok tetap kena.
      const [, block] = String(original.href).split("#")
      return { ...original, href: `/p/${copy}${block ? `#${block}` : ""}` }
    },
  })

/** Simpan `blocks` beserta salinan filenya sebagai isi halaman baru `page`. */
async function copyContent(
  blocks: Blocks,
  page: string,
  options: ContentOptions = {}
) {
  const files = await copyFileRefs(blocks, page)
  await saveContent(page, relink(blocks, options, files), "")
}

/** Menyimpan `blocks` sebagai halaman baru di sebelah halaman asalnya. */
export async function createCopy(source: Page, blocks: Blocks) {
  const page = await createPage(source.parent, copyTitle(source), look(source))
  if (!page) return null
  try {
    await copyContent(blocks, page.id)
    await copyLook(source, page.id)
    void queryClient.invalidateQueries({ queryKey: ["pages"] })
    return page
  } catch (error) {
    showError(error)
    void deletePage(page.id)
    return null
  }
}

/** File di kolom baris juga milik barisnya, jadi salinannya punya sendiri. */
async function copyCellFiles(page: string, values: Values, columns: string[]) {
  const properties = { ...values }
  for (const column of columns) {
    const urls = (properties[column] as string[]).filter(isFileUrl)
    const copied: string[] = []
    for (const url of urls) {
      const copy = await copyFile(url, fileName(url), page)
      if (copy) copied.push(withName(copy, fileName(url)))
    }
    properties[column] = copied
  }
  await bf.collection("page_properties").update(page, { properties })
}

/**
 * Baris yang disalin di tabel yang sama mendapat nomor otomatisnya sendiri, dan
 * otomasinya belum pernah berjalan di sana.
 */
const unnumbered = (values?: Values, database?: Database) =>
  values &&
  Object.fromEntries(
    Object.entries(values).filter(
      ([id]) =>
        !isRanKey(id) &&
        !database?.columns.some((c) => c.id === id && c.type === "serial")
    )
  )

type Place = Pick<Page, "title" | "parent" | "position">

/**
 * Salin halaman beserta sub-halaman, tabel, dan filenya ke tempat dari `place`.
 * Riwayatnya tidak ikut. Mengembalikan ID salinannya.
 */
async function copyTree(
  id: string,
  place: (root: Page, pages: Page[], copy: string) => Place,
  text: (text: string) => string = (value) => value,
  rootCopy: string = crypto.randomUUID()
): Promise<string> {
  const { roots, pages, contents, databases, values, calculated } =
    await takeSnapshot(id)
  const [root] = roots
  if (!root) throw new Error("This page wasn’t found.")
  const userId = bf.auth.user!.id
  const copies = new Map(
    flatten(roots).map((node) => [
      node.id,
      node === root ? rootCopy : crypto.randomUUID(),
    ])
  )
  // Baris yang disalin sendirian tetap di tabelnya, jadi relasinya tidak berubah.
  const relations = new Map(
    [...databases.values()]
      .filter((database) => copies.has(database.id))
      .map(({ id, columns }) => [id, copyRelations(columns, copies)])
  )

  // Induk harus ada sebelum anaknya, jadi satu tingkat demi satu tingkat.
  const nodes: PageNode[] = []
  for (
    let level = roots;
    level.length > 0;
    level = level.flatMap((node) => node.children)
  ) {
    nodes.push(...level)
  }

  const requests: BatchRequest[] = []
  const create = (
    collection: string,
    id: string,
    data: Record<string, unknown>
  ) => requests.push({ action: "create", collection, id, data })
  /** Yang punya file menyusul: file hanya bisa diunggah ke halaman yang ada. */
  const withFiles: (() => Promise<void>)[] = []

  for (const node of nodes) {
    const page = copies.get(node.id)!
    const blocks = contents.get(node.id) ?? []
    create("pages", page, {
      userId,
      ...look(node),
      reminders:
        mergeReminders(node.reminders, rewriteBlocks(blocks, { text })) ??
        node.reminders ??
        null,
      ...(node === root
        ? place(root, pages, page)
        : {
            title: text(node.title ?? ""),
            parent: copies.get(node.parent!),
            position: node.position,
            // Template baris tetap template di salinan tabelnya.
            template: Boolean(node.template && databases.has(node.parent!)),
          }),
    })
    const source = databases.get(node.id)
    if (source) {
      const database = copyFormulas(
        { ...source, columns: relations.get(node.id)!.columns },
        copies
      )
      const { rules, rowOrder } = database.automations ?? {}
      create("databases", page, {
        userId,
        page,
        columns: database.columns,
        views: database.views,
        // Baris berulang tidak ikut, supaya tidak muncul di dua tabel.
        ...((rules || rowOrder) && { automations: { rules, rowOrder } }),
      })
    }
    const properties =
      relations
        .get(node.parent!)
        ?.values(
          values.get(node.id) ?? {},
          calculated.values.get(node.id) ?? {}
        ) ?? unnumbered(values.get(node.id), databases.get(node.parent!))
    if (properties && Object.keys(properties).length > 0) {
      create("page_properties", page, {
        userId,
        page,
        database: copies.get(node.parent!) ?? node.parent,
        properties,
      })
      const files = databases
        .get(node.parent!)
        ?.columns.filter((c) => c.type === "file" && properties[c.id])
      if (files?.length) {
        withFiles.push(() =>
          copyCellFiles(
            page,
            properties,
            files.map((c) => c.id)
          )
        )
      }
    }
    if (lookFiles(node).length > 0) withFiles.push(() => copyLook(node, page))
    if (isBlank(blocks)) continue
    if (fileRefs(blocks).length > 0) {
      withFiles.push(() => copyContent(blocks, page, { copies, text }))
    } else {
      create(
        "page_contents",
        page,
        newContent(page, relink(blocks, { copies, text }))
      )
    }
  }

  let started = false
  try {
    await inTransactions(requests, () => (started = true))
    for (let i = 0; i < withFiles.length; i += 6) {
      await Promise.all(withFiles.slice(i, i + 6).map((copy) => copy()))
    }
  } catch (error) {
    // Salinan setengah jadi ikut terhapus bersama induknya. Bila induknya pun
    // gagal dibuat, ID itu bisa jadi milik halaman lain.
    if (started) {
      await bf
        .collection("pages")
        .delete(rootCopy)
        .catch(() => {})
    }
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

/** Salinan tepat di bawah yang asli. */
export const duplicatePage = (id: string) =>
  copyTree(id, (root, pages, copy) => ({
    title: copyTitle(root),
    parent: root.parent,
    position: resolveDrop(pages, copy, id, "after")!.position,
  }))

/** Halaman baru dari template; `text` mengisi tulisan seperti {tanggal}. */
export const copyTemplate = (
  id: string,
  parent: string | null,
  text: (text: string) => string,
  copy?: string
) =>
  copyTree(
    id,
    (root, pages) => ({
      title: text(root.title ?? "").slice(0, 500),
      parent,
      position: lastPosition(pages, parent),
    }),
    text,
    copy
  )
