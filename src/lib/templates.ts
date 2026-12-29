import { ClientResponseError } from "@wekanz/baseforge"
import { dueDay, repeatId } from "./automation"
import { CALLOUT, DASHBOARD, TOC, rewriteBlocks } from "./blocks"
import { today } from "./calendar"
import { copyTemplate } from "./copy-pages"
import {
  cachedDatabases,
  fetchRowValues,
  loadInputs,
  setValues,
  updateDatabase,
} from "./databases"
import { saveContent, saveEverything, type Blocks } from "./documents"
import { cachedPages, createPage, deletePage } from "./pages"
import { isInTrash, type Page } from "./page-tree"
import { changeRepeats, type Values } from "./table"
import { quietly } from "./undo"

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long" })
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long" })

/** Ganti {tanggal} dan {hari} dengan hari ini. */
export const fillDates = (text: string, now = new Date()): string =>
  text
    .replace(/\{(?:date|tanggal)\}/gi, () => dateFormat.format(now))
    .replace(/\{(?:day|hari)\}/gi, () => dayFormat.format(now))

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
    name: "Daily journal",
    description: "Today’s priorities, notes, and gratitude",
    title: "{day}, {date}",
    blocks: [
      callout("🎯", "The one most important thing today: "),
      heading("To get done"),
      todo(),
      todo(),
      todo(),
      heading("Notes"),
      block("paragraph"),
      heading("Grateful for"),
      bullet(),
      heading("For tomorrow"),
      bullet(),
    ],
  },
  {
    id: "rapat",
    icon: "🤝",
    name: "Meeting notes",
    description: "Agenda, discussion, decisions, action items",
    title: "Meeting {date}",
    blocks: [
      callout("🗓️", "{day}, {date}. Goal of the meeting: "),
      heading("Attendees"),
      bullet(),
      heading("Agenda"),
      block("numberedListItem"),
      heading("Discussion"),
      block("paragraph"),
      heading("Decisions"),
      bullet(),
      heading("Action items"),
      todo("Who, what, when"),
    ],
  },
  {
    id: "mingguan",
    icon: "🗓️",
    name: "Weekly plan",
    description: "Goals, daily tasks, and review",
    title: "Week of {date}",
    blocks: [
      callout("🎯", "This week’s goal: ", "blue"),
      ...[
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Weekend",
      ].flatMap((day) => [heading(day), todo()]),
      heading("Review"),
      bullet("What went well: "),
      bullet("What to improve: "),
    ],
  },
  {
    id: "proyek",
    icon: "🚀",
    name: "Project plan",
    description: "Goals, scope, milestones, and risks",
    title: "New project",
    blocks: [
      callout("📌", "Status: just started. Deadline: ", "yellow"),
      block(TOC),
      heading("Goals"),
      block("paragraph"),
      heading("Scope"),
      bullet("In scope: "),
      bullet("Out of scope: "),
      heading("Milestones"),
      todo(),
      heading("Risks"),
      bullet(),
      heading("Links and resources"),
      bullet(),
    ],
  },
  {
    id: "ringkasan",
    icon: "📊",
    name: "Dashboard page",
    description: "Charts, numbers, and tables side by side",
    title: "Dashboard",
    blocks: [block(DASHBOARD), block("paragraph")],
  },
]

/** Isi template bawaan dengan tanggal hari ini. */
export const builtInContent = ({ blocks }: BuiltInTemplate): Blocks =>
  rewriteBlocks(blocks as Blocks, { text: fillDates })

/** Buat halaman dari template bawaan. Null bila gagal. */
export async function createFromBuiltIn(
  parent: string | null,
  template: BuiltInTemplate
): Promise<Page | null> {
  const { icon, title } = template
  const page = await createPage(parent, fillDates(title), { icon })
  if (!page) return null
  try {
    await saveContent(page.id, builtInContent(template), "")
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
  {
    chain,
    ...options
  }: { now?: Date; id?: string; chain?: readonly string[] } = {}
): Promise<string> {
  await loadInputs(database)
  const id = await createFromPage(database, template, options)
  const filled = (await fetchRowValues(database))[id]?.value ?? {}
  const missing = Object.entries(defaults).filter(
    ([column]) => (filled[column] ?? null) === null
  )
  setValues(database, id, Object.fromEntries(missing), {
    isNew: true,
    known: filled,
    chain,
  })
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
        const id = repeatId(template, day)
        try {
          await createRowFromTemplate(
            database,
            template,
            {},
            { now: new Date(`${day}T12:00`), id }
          )
          if (column) quietly(() => setValues(database, id, { [column]: day }))
          filled.push(pages.find((p) => p.id === database)!.title || "Untitled")
        } catch (error) {
          // Perangkat lain sudah membuatnya lebih dulu.
          const done =
            error instanceof ClientResponseError &&
            error.code === "DOCUMENT_ID_TAKEN"
          if (!done) throw error
          // Bisa jadi terputus sebelum tanggalnya sempat disimpan.
          const values = (await fetchRowValues(database))[id]?.value
          if (column && (values?.[column] ?? null) === null) {
            quietly(() => setValues(database, id, { [column]: day }))
          }
        }
        // Baru dianggap selesai setelah barisnya lengkap.
        await saveEverything().catch(() => {})
        quietly(() =>
          updateDatabase(
            database,
            changeRepeats((repeats) =>
              repeats.map((r) =>
                r.template === template && r.last < day
                  ? { ...r, last: day }
                  : r
              )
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

/**
 * Halaman baru di bawah `target`, atau di tingkat teratas bila kosong.
 * `source` adalah ID template bawaan atau template sendiri. Null bila gagal.
 */
export async function createTemplatePage(
  target: string,
  source?: string
): Promise<{ id: string; created: boolean } | null> {
  const pages = cachedPages()
  const builtIn = builtInTemplates.find((t) => t.id === source)
  const template = pages.find((p) => p.id === source)
  if (source && !builtIn && (!template || isInTrash(pages, source))) {
    throw new Error(
      "This button’s template has been deleted. Set up the button again."
    )
  }
  if (
    target &&
    (!pages.some((p) => p.id === target) || isInTrash(pages, target))
  ) {
    throw new Error(
      "This button’s target has been deleted. Set up the button again."
    )
  }
  const parent = target || null
  // Halaman untuk hari ini cukup satu; menekan lagi membukanya kembali.
  const pattern = builtIn?.title ?? template?.title ?? ""
  if (/\{(?:date|tanggal)\}/i.test(pattern)) {
    const title = fillDates(pattern)
    const existing = pages.find(
      (p) =>
        p.parent === parent &&
        p.title === title &&
        !p.template &&
        !isInTrash(pages, p.id)
    )
    if (existing) return { id: existing.id, created: false }
  }
  if (template) {
    return { id: await createFromPage(parent, template.id), created: true }
  }
  const page = builtIn
    ? await createFromBuiltIn(parent, builtIn)
    : await createPage(parent)
  return page && { id: page.id, created: true }
}
