import { CALLOUT, TOC, rewriteBlocks } from "./blocks"
import { copyTemplate } from "./copy-pages"
import { fetchRowValues, setValues } from "./databases"
import { saveContent, type Blocks } from "./documents"
import { createPage, deletePage } from "./pages"
import type { Page } from "./page-tree"
import type { Values } from "./table"

const dayFormat = new Intl.DateTimeFormat("id-ID", { weekday: "long" })
const dateFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "long" })

/** Ganti {tanggal} dan {hari} dengan hari ini. */
export const fillDates = (text: string, now = new Date()): string =>
  text
    .replace(/\{tanggal\}/gi, () => dateFormat.format(now))
    .replace(/\{hari\}/gi, () => dayFormat.format(now))

// ── Bawaan ───────────────────────────────────────────────────────────────────

const block = (type: string, text = "", props: object = {}) => ({
  type,
  props,
  content: text ? [{ type: "text", text, styles: {} }] : [],
  children: [],
})
const heading = (text: string) => block("heading", text, { level: 2 })
const bullet = (text = "") => block("bulletListItem", text)
const todo = (text = "") => block("checkListItem", text)
const callout = (icon: string, text: string, backgroundColor = "default") =>
  block(CALLOUT, text, { icon, backgroundColor })

export type BuiltInTemplate = {
  id: string
  icon: string
  name: string
  description: string
  title: string
  blocks: object[]
}

export const builtInTemplates: BuiltInTemplate[] = [
  {
    id: "jurnal",
    icon: "📓",
    name: "Jurnal harian",
    description: "Prioritas, catatan, dan syukur hari ini",
    title: "{hari}, {tanggal}",
    blocks: [
      callout("🎯", "Satu hal terpenting hari ini: "),
      heading("Yang ingin diselesaikan"),
      todo(),
      todo(),
      todo(),
      heading("Catatan"),
      block("paragraph"),
      heading("Yang disyukuri"),
      bullet(),
      heading("Untuk besok"),
      bullet(),
    ],
  },
  {
    id: "rapat",
    icon: "🤝",
    name: "Catatan rapat",
    description: "Agenda, pembahasan, keputusan, tindak lanjut",
    title: "Rapat {tanggal}",
    blocks: [
      callout("🗓️", "{hari}, {tanggal}. Tujuan rapat: "),
      heading("Peserta"),
      bullet(),
      heading("Agenda"),
      block("numberedListItem"),
      heading("Pembahasan"),
      block("paragraph"),
      heading("Keputusan"),
      bullet(),
      heading("Tindak lanjut"),
      todo("Siapa, apa, kapan"),
    ],
  },
  {
    id: "mingguan",
    icon: "🗓️",
    name: "Rencana mingguan",
    description: "Sasaran, tugas per hari, dan tinjauan",
    title: "Minggu {tanggal}",
    blocks: [
      callout("🎯", "Sasaran minggu ini: ", "blue"),
      ...["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Akhir pekan"].flatMap(
        (day) => [heading(day), todo()]
      ),
      heading("Tinjauan"),
      bullet("Yang berjalan baik: "),
      bullet("Yang perlu diperbaiki: "),
    ],
  },
  {
    id: "proyek",
    icon: "🚀",
    name: "Rencana proyek",
    description: "Tujuan, ruang lingkup, tahapan, dan risiko",
    title: "Proyek baru",
    blocks: [
      callout("📌", "Status: baru dimulai. Tenggat: ", "yellow"),
      block(TOC),
      heading("Tujuan"),
      block("paragraph"),
      heading("Ruang lingkup"),
      bullet("Termasuk: "),
      bullet("Tidak termasuk: "),
      heading("Tahapan"),
      todo(),
      heading("Risiko"),
      bullet(),
      heading("Tautan dan bahan"),
      bullet(),
    ],
  },
]

/** Buat halaman dari template bawaan. Null bila gagal. */
export async function createFromBuiltIn(
  parent: string | null,
  { icon, title, blocks }: BuiltInTemplate
): Promise<Page | null> {
  const page = await createPage(parent, fillDates(title), { icon })
  if (!page) return null
  try {
    const content = rewriteBlocks(blocks as Blocks, { text: fillDates })
    await saveContent(page.id, content, "")
    return page
  } catch (error) {
    void deletePage(page.id)
    throw error
  }
}

/** Salin halaman template beserta isinya. Mengembalikan ID halaman baru. */
export const createFromPage = (parent: string | null, template: string) =>
  copyTemplate(template, parent, fillDates)

/**
 * Baris baru dari template baris. `defaults` hanya mengisi kolom yang kosong di
 * templatenya. Mengembalikan ID halaman baru.
 */
export async function createRowFromTemplate(
  database: string,
  template: string,
  defaults: Values
): Promise<string> {
  const id = await createFromPage(database, template)
  const filled = (await fetchRowValues(database))[id]?.value ?? {}
  const missing = Object.entries(defaults).filter(
    ([column]) => (filled[column] ?? null) === null
  )
  if (missing.length > 0) setValues(database, id, Object.fromEntries(missing))
  return id
}
