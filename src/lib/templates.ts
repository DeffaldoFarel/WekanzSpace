import { ClientResponseError } from "@wekanz/baseforge"
import { dueDay, repeatId } from "./automation"
import { CALLOUT, DASHBOARD, TOC, rewriteBlocks } from "./blocks"
import { today } from "./calendar"
import { copyTemplate } from "./copy-pages"
import {
  cachedDatabases,
  createRow,
  fetchRowValues,
  setValues,
  updateDatabase,
} from "./databases"
import { saveContent, type Blocks } from "./documents"
import { cachedPages, createPage, deletePage } from "./pages"
import { isInTrash, type Page } from "./page-tree"
import { changeRepeats, type Values } from "./table"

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
  {
    id: "ringkasan",
    icon: "📊",
    name: "Halaman ringkasan",
    description: "Grafik, angka, dan tabel berdampingan",
    title: "Ringkasan",
    blocks: [block(DASHBOARD), block("paragraph")],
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
export const createFromPage = (
  parent: string | null,
  template: string,
  { now, id }: { now?: Date; id?: string } = {}
) => copyTemplate(template, parent, (text) => fillDates(text, now), id)

/**
 * Baris baru dari template baris. `defaults` hanya mengisi kolom yang kosong di
 * templatenya. Mengembalikan ID halaman baru.
 */
export async function createRowFromTemplate(
  database: string,
  template: string,
  defaults: Values,
  options?: { now?: Date; id?: string }
): Promise<string> {
  const id = await createFromPage(database, template, options)
  const filled = (await fetchRowValues(database))[id]?.value ?? {}
  const missing = Object.entries(defaults).filter(
    ([column]) => (filled[column] ?? null) === null
  )
  if (missing.length > 0) setValues(database, id, Object.fromEntries(missing))
  return id
}

// ── Baris berulang ───────────────────────────────────────────────────────────

let creating = false

/**
 * Buat baris berulang yang sudah waktunya, di semua tabel. Mengembalikan nama
 * tabel yang mendapat baris baru.
 */
export async function createDueRows(): Promise<string[]> {
  if (creating) return []
  creating = true
  const filled: string[] = []
  try {
    const pages = cachedPages()
    const usable = (id: string) =>
      pages.some((p) => p.id === id) && !isInTrash(pages, id)
    for (const { id: database, automations } of cachedDatabases()) {
      if (!usable(database)) continue
      for (const repeat of automations?.repeats ?? []) {
        const { template, column } = repeat
        const day = usable(template) ? dueDay(repeat, today()) : null
        if (!day) continue
        try {
          const id = await createRowFromTemplate(
            database,
            template,
            {},
            { now: new Date(`${day}T12:00`), id: repeatId(template, day) }
          )
          if (column) setValues(database, id, { [column]: day })
          filled.push(
            pages.find((p) => p.id === database)!.title || "Tanpa judul"
          )
        } catch (error) {
          // Perangkat lain sudah membuatnya lebih dulu.
          const done =
            error instanceof ClientResponseError &&
            error.code === "DOCUMENT_ID_TAKEN"
          if (!done) throw error
        }
        updateDatabase(
          database,
          changeRepeats((repeats) =>
            repeats.map((r) =>
              r.template === template && r.last < day ? { ...r, last: day } : r
            )
          )
        )
      }
    }
    return filled
  } finally {
    creating = false
  }
}

// ── Tombol di halaman ────────────────────────────────────────────────────────

export type PageButton = {
  /** "page" membuat halaman, "row" menambah baris ke tabel `target`. */
  action: string
  /** ID template bawaan atau template sendiri; kosong berarti tanpa template. */
  source: string
  /** Induk halaman baru, atau tabelnya. Kosong berarti tingkat teratas. */
  target: string
}

/** Jalankan tombol. Mengembalikan ID halaman yang perlu dibuka. */
export async function runPageButton({
  action,
  source,
  target,
}: PageButton): Promise<string | undefined> {
  const pages = cachedPages()
  const builtIn = builtInTemplates.find((t) => t.id === source)
  const template = pages.find((p) => p.id === source)
  if (source && !builtIn && (!template || isInTrash(pages, source))) {
    throw new Error("Template tombol ini sudah dihapus. Atur ulang tombolnya.")
  }
  if (
    target &&
    (!pages.some((p) => p.id === target) || isInTrash(pages, target))
  ) {
    throw new Error("Tujuan tombol ini sudah dihapus. Atur ulang tombolnya.")
  }
  if (action === "row") {
    return template
      ? createRowFromTemplate(target, source, {})
      : (await createRow(target, {}))?.id
  }

  const parent = target || null
  // Halaman untuk hari ini cukup satu; menekan lagi membukanya kembali.
  const pattern = builtIn?.title ?? template?.title ?? ""
  if (/\{tanggal\}/i.test(pattern)) {
    const title = fillDates(pattern)
    const existing = pages.find(
      (p) =>
        p.parent === parent &&
        p.title === title &&
        !p.template &&
        !isInTrash(pages, p.id)
    )
    if (existing) return existing.id
  }
  if (builtIn) return (await createFromBuiltIn(parent, builtIn))?.id
  if (template) return createFromPage(parent, source)
  return (await createPage(parent))?.id
}
