import { BlockNoteEditor } from "@blocknote/core"
import { strToU8, zipSync, type Zippable } from "fflate"
import { today } from "./calendar"
import { downloadFile } from "./documents"
import { exportFiles, safeName, tableCsv } from "./export-files"
import type { Column, Row } from "./table"
import { takeSnapshot, withFormulas, withResults, withSynced } from "./snapshot"

function save(name: string, data: BlobPart) {
  const url = URL.createObjectURL(new Blob([data]))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Unduh baris-baris sebuah tabel. Mengembalikan nama filenya. */
export function exportRows(title: string, columns: Column[], rows: Row[]) {
  const name = `${safeName(title)}.csv`
  save(name, tableCsv(columns, rows))
  return name
}

/**
 * Unduh satu halaman beserta sub-halamannya, atau semua catatan bila tanpa
 * `pageId`. Satu file langsung diunduh; selebihnya dibungkus ZIP.
 */
export async function exportPages(pageId?: string) {
  const snapshot = await withFormulas(
    // Isi synced block ikut dihitung di halaman tempatnya tampil.
    await withSynced(withResults(await takeSnapshot(pageId)))
  )
  const editor = BlockNoteEditor.create()
  const files = exportFiles(snapshot, (blocks) =>
    editor.blocksToMarkdownLossy(blocks)
  )
  const [first] = files
  if (!first) throw new Error("There are no pages to export yet.")
  if (files.length === 1 && "text" in first) {
    save(first.path, first.text)
    return { name: first.path, failed: [] }
  }

  const entries: Zippable = {}
  const failed: string[] = []
  for (const file of files) {
    if ("text" in file) {
      entries[file.path] = strToU8(file.text)
      continue
    }
    try {
      const blob = await downloadFile(file.url)
      // Gambar dan video sudah terkompresi.
      entries[file.path] = [
        new Uint8Array(await blob.arrayBuffer()),
        { level: 0 },
      ]
    } catch {
      failed.push(file.path)
    }
  }
  const title = pageId
    ? safeName(snapshot.roots[0].title ?? "")
    : `WekanzSpace ${today()}`
  save(`${title}.zip`, zipSync(entries))
  return { name: `${title}.zip`, failed }
}
