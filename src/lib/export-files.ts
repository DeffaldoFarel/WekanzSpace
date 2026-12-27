import { fileRefs, isBlank, plainBlocks, rewriteBlocks } from "./blocks"
import { isCoverFile } from "./covers"
import { iconText } from "./icons"
import type { Blocks } from "./documents"
import { withMath } from "./markdown-math"
import { fileName } from "./file-ref"
import type { Page, PageNode } from "./page-tree"
import type { Snapshot } from "./snapshot"
import {
  dataColumns,
  getValue,
  plainValue,
  type Column,
  type Row,
} from "./table"

export type ExportFile =
  { path: string; text: string } | { path: string; url: string }

// ── Nama file ────────────────────────────────────────────────────────────────

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/** Nama yang sah di Windows, macOS, dan Linux. */
export function safeName(name: string, fallback = "Untitled"): string {
  const clean = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  const short = [...clean]
    .slice(0, 60)
    .join("")
    .replace(/[. ]+$/, "")
  if (!short) return fallback
  return RESERVED.test(short) ? `${short}_` : short
}

/** Nama yang belum dipakai di foldernya, tanpa membedakan huruf besar. */
class Folder {
  private used = new Set<string>()

  add(stem: string, extensions: string[]): string {
    let name = stem
    const taken = () =>
      extensions.some((ext) => this.used.has((name + ext).toLowerCase()))
    for (let n = 2; taken(); n++) name = `${stem} (${n})`
    for (const ext of extensions) this.used.add((name + ext).toLowerCase())
    return name
  }
}

/** Tautan dari satu file ke file lain di dalam ekspor. */
export function relativeLink(from: string, to: string): string {
  const source = from.split("/").slice(0, -1)
  const target = to.split("/")
  let shared = 0
  while (shared < source.length && source[shared] === target[shared]) shared++
  return [
    ...source.slice(shared).map(() => ".."),
    ...target
      .slice(shared)
      .map((part) =>
        encodeURIComponent(part).replace(/[()]/g, (c) =>
          c === "(" ? "%28" : "%29"
        )
      ),
  ].join("/")
}

// ── Isi ──────────────────────────────────────────────────────────────────────

const cellText = (row: Row, column: Column) =>
  plainValue(column, getValue(row, column))

export function toCsv(rows: string[][]): string {
  const quote = (text: string) =>
    /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  // BOM di depan supaya Excel membaca huruf beraksen dengan benar.
  return (
    "\ufeff" + rows.map((row) => row.map(quote).join(",") + "\r\n").join("")
  )
}

/** Nama kolom, lalu isi tiap barisnya. */
export function tableCsv(all: Column[], rows: Row[]): string {
  const columns = dataColumns(all)
  return toCsv([
    columns.map((c) => c.name),
    ...rows.map((row) => columns.map((column) => cellText(row, column))),
  ])
}

const titleOf = (page: Pick<Page, "title"> | undefined) =>
  page ? page.title || "Untitled" : "Deleted page"

/**
 * Susunan ekspor: tiap halaman menjadi `Judul.md`, tiap tabel `Judul.csv`, dan
 * sub-halaman serta lampirannya ada di folder `Judul/`.
 */
export function exportFiles(
  { roots, pages, contents, databases, values }: Snapshot,
  toMarkdown: (blocks: Blocks) => string
): ExportFile[] {
  const byId = new Map(pages.map((page) => [page.id, page]))
  /** File tujuan tautan ke tiap halaman. */
  const paths = new Map<string, string>()
  const attachments = new Map<string, string>()
  const written: PageNode[] = []
  const files: ExportFile[] = []
  const body = (page: Page) => contents.get(page.id) ?? []
  const columnFiles = (page: Page, column: Column) =>
    column.type === "file"
      ? ((getValue({ page, values: values.get(page.id) ?? {} }, column) ??
          []) as string[])
      : []
  const filesOf = (page: Page) =>
    (databases.get(page.parent ?? "")?.columns ?? []).flatMap((column) =>
      columnFiles(page, column)
    )

  // Semua tempat ditentukan lebih dulu, karena halaman bisa saling menautkan.
  const place = (nodes: PageNode[], directory: string, folder: Folder) => {
    for (const node of nodes) {
      const isTable = databases.has(node.id)
      const table = node.parent ? paths.get(node.parent) : undefined
      const isRow =
        node.parent !== null && databases.has(node.parent) && !node.template
      const cover = isCoverFile(node.cover) ? node.cover : null
      if (
        isRow &&
        table &&
        isBlank(body(node)) &&
        node.children.length === 0 &&
        !cover &&
        filesOf(node).length === 0
      ) {
        // Isinya sudah lengkap di CSV.
        paths.set(node.id, table)
        continue
      }
      const name = folder.add(safeName(node.title ?? ""), ["", ".md", ".csv"])
      paths.set(node.id, `${directory}${name}${isTable ? ".csv" : ".md"}`)
      written.push(node)
      const inside = new Folder()
      place(node.children, `${directory}${name}/`, inside)
      const used = [
        ...body(node),
        ...[cover, ...filesOf(node)].map((url) => ({ props: { url } })),
      ] as Blocks
      for (const { url, name: original } of fileRefs(used)) {
        if (attachments.has(url)) continue
        const ext = original.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? ""
        const stem = safeName(
          original.slice(0, -ext.length || undefined),
          "File"
        )
        const path = `${directory}${name}/${inside.add(stem, [ext])}${ext}`
        attachments.set(url, path)
        files.push({ path, url })
      }
    }
  }
  place(roots, "", new Folder())

  for (const node of written) {
    const path = paths.get(node.id)!
    const database = databases.get(node.id)
    if (database) {
      // Template baris diekspor sebagai file sendiri, bukan baris data.
      const rows = node.children
        .filter((page) => !page.template)
        .map((page) => ({ page, values: values.get(page.id) ?? {} }))
      files.push({ path, text: tableCsv(database.columns, rows) })
      continue
    }
    const blocks = rewriteBlocks(plainBlocks(body(node)), {
      file: (url) => relativeLink(path, attachments.get(url)!),
      page: (id, original) => {
        const target = paths.get(id)
        const content =
          original.type === "link"
            ? original.content
            : [{ type: "text", text: titleOf(byId.get(id)), styles: {} }]
        return target
          ? { type: "link", href: relativeLink(path, target), content }
          : // Di luar ekspor ini: cukup judulnya.
            { type: "text", text: inlineText(content), styles: {} }
      },
    })
    const table = node.parent ? databases.get(node.parent) : undefined
    const properties = dataColumns(table?.columns ?? [])
      .filter((column) => column.type !== "title")
      .map((column) => ({
        name: column.name,
        text:
          column.type === "file"
            ? columnFiles(node, column)
                .map(
                  (url) =>
                    `[${fileName(url).replace(/[[\]\\]/g, "\\$&")}](${relativeLink(path, attachments.get(url)!)})`
                )
                .join(", ")
            : cellText(
                { page: node, values: values.get(node.id) ?? {} },
                column
              ),
      }))
      .filter(({ text }) => text)
      // Baris berikutnya menjorok, supaya tetap bagian dari butirnya.
      .map(({ name, text }) => `- ${name}: ${text.replaceAll("\n", "\n  ")}`)
      .join("\n")
    const parts = [
      isCoverFile(node.cover) &&
        `![Cover](${relativeLink(path, attachments.get(node.cover)!)})`,
      `# ${iconText(node.icon) && `${iconText(node.icon)} `}${titleOf(node)}`,
      properties,
      isBlank(blocks) ? "" : withMath(blocks, toMarkdown).trim(),
    ]
    files.push({ path, text: parts.filter(Boolean).join("\n\n") + "\n" })
  }
  return files
}

const inlineText = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((part: { text?: string }) => part.text ?? "").join("")
      : ""
