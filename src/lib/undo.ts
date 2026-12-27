// Satu riwayat untuk halaman yang terbuka: tulisan di editornya dan perubahan di
// tabelnya, urut menurut waktunya. Tulisan tetap diurungkan oleh editornya
// sendiri; yang dicatat di sini hanya gilirannya.

type Change<T> = {
  from: T
  to: T
  /** Pindah ke `to`; yang sudah bukan `from` lagi sebaiknya dibiarkan. */
  apply: (from: T, to: T) => unknown
  /** Tulisan yang diketik beruntun di tempat yang sama menjadi satu langkah. */
  place?: string
}
type Item = Change<unknown> & { editor?: object }

/** Satu langkah: semua yang berubah oleh satu tindakan. */
export type Edit = {
  items: Item[]
  at: number
  undone: boolean
  /** Dipanggil saat langkahnya diurungkan, dari mana pun. */
  onUndone?: () => void
}

const TYPING_MS = 1000
const MAX_EDITS = 200
/** Banyak baris disimpan sedikit demi sedikit. */
const PART = 20

let done: Edit[] = []
let undone: Edit[] = []
let enabled = false
let settle: () => Promise<unknown> = async () => {}
let quiet = false
let applying: "undo" | "redo" | null = null
/** Kumpulan dari `asOne` yang sedang berjalan. */
let group: Item[] | null = null
/** Selesai saat kumpulan itu sudah menjadi satu langkah. */
let grouping: Promise<unknown> | null = null
/** Langkah dari tindakan yang sedang berjalan. */
let fresh: Edit | null = null
/** Editor yang terpasang, dan cara menutup langkah yang sedang ditulisnya. */
const editors = new Map<object, () => void>()

/**
 * Mulai mencatat untuk halaman yang baru dibuka. `save` menunggu semuanya
 * tersimpan. Mengembalikan cara menghentikannya.
 */
export function startUndo(save: typeof settle) {
  settle = save
  enabled = true
  clearUndo()
  return () => {
    enabled = false
    clearUndo()
  }
}

export function clearUndo() {
  done = []
  undone = []
  fresh = null
}

const isTyping = (before: Item | undefined, next: Item) =>
  next.place !== undefined && before?.place === next.place

/** Ketikan berikutnya melanjutkan yang sebelumnya. */
const join = (items: Item[], next: Item): Item[] => {
  const before = items.at(-1)
  return before && isTyping(before, next)
    ? [...items.slice(0, -1), { ...before, to: next.to }]
    : [...items, next]
}

function push(items: Item[]) {
  undone = []
  if (fresh) {
    fresh.items = items.reduce(join, fresh.items)
    return
  }
  const last = done.at(-1)
  const now = Date.now()
  const typing =
    last?.items.length === 1 &&
    items.length === 1 &&
    isTyping(last.items[0], items[0]) &&
    now - last.at < TYPING_MS
  if (typing) {
    last.items = join(last.items, items[0])
    last.at = now
    fresh = last
  } else {
    fresh = { items, at: now, undone: false }
    done = [...done, fresh].slice(-MAX_EDITS)
  }
  // Yang berubah dalam satu klik yang sama diurungkan bersama.
  const edit = fresh
  setTimeout(() => {
    if (fresh === edit) fresh = null
  })
}

function add(item: Item) {
  if (!enabled || quiet || applying) return
  if (group) group.push(item)
  else push([item])
}

export const record = <T>(change: Change<T>) => add(change as Item)

/** Perubahan oleh aplikasinya sendiri, yang tidak perlu diurungkan. */
export function quietly<T>(work: () => T): T {
  const before = quiet
  quiet = true
  try {
    return work()
  } finally {
    quiet = before
  }
}

/** Semua yang berubah selama `work` menjadi satu langkah. */
export async function asOne<T>(work: () => Promise<T>): Promise<T> {
  if (group) return work()
  // Ketikan sesaat sebelumnya bukan bagian dari tindakan ini.
  editors.forEach((close) => close())
  const items: Item[] = (group = [])
  let resolve = () => {}
  grouping = new Promise<void>((done) => (resolve = done))
  try {
    return await work()
  } finally {
    group = null
    grouping = null
    resolve()
    if (enabled && items.length > 0) push(items)
  }
}

// ── Editor ───────────────────────────────────────────────────────────────────

type TextEditor = object & {
  /** Mengembalikan false bila tidak ada yang berubah. */
  undo: () => boolean
  redo: () => boolean
}

/** Mengembalikan cara melepasnya; langkahnya di sini ikut dilupakan. */
export function addEditor(editor: object, close: () => void = () => {}) {
  editors.set(editor, close)
  return () => {
    editors.delete(editor)
    const without = (edits: Edit[]) =>
      edits.filter((edit) => {
        edit.items = edit.items.filter((item) => item.editor !== editor)
        return edit.items.length > 0
      })
    done = without(done)
    undone = without(undone)
  }
}

/** Editor `key` baru saja menambah satu langkah di riwayatnya sendiri. */
export const recordText = (key: object, { undo, redo }: TextEditor) =>
  add({
    editor: key,
    from: false,
    to: true,
    apply: (_, forward) =>
      editors.has(key) && (forward ? redo : undo)() ? undefined : false,
  })

/** Sedang diurungkan atau diulangi, bukan diubah oleh pengguna. */
export const applyingNow = () => applying

// ── Mengurungkan dan mengulangi ──────────────────────────────────────────────

/** Mengembalikan false bila ternyata tidak ada yang berubah. */
async function run(edit: Edit, way: "undo" | "redo"): Promise<boolean> {
  const back = way === "undo"
  const items = back ? edit.items.toReversed() : [...edit.items]
  let changed = false
  edit.undone = back
  if (back) edit.onUndone?.()
  for (let i = 0; i < items.length; i += PART) {
    if (i > 0) await settle()
    applying = way
    let results: unknown[]
    try {
      results = items
        .slice(i, i + PART)
        .map(({ apply, from, to }) =>
          back ? apply(to, from) : apply(from, to)
        )
    } finally {
      applying = null
    }
    if (results.some((result) => result !== false)) changed = true
    await Promise.all(results)
  }
  return changed
}

/** Satu per satu: yang berikutnya menunggu, tetapi yang pertama langsung. */
let running: Promise<unknown> | null = null
function inTurn(work: () => Promise<void>): Promise<void> {
  const turn = running ? running.then(work) : work()
  const settled = turn
    .catch(() => {})
    .then(() => {
      if (running === settled) running = null
    })
  running = settled
  return turn
}

export const undo = () =>
  inTurn(async () => {
    // Yang masih disimpan adalah yang terakhir dilihat pengguna, bukan langkah
    // sebelumnya.
    if (grouping) await grouping
    for (;;) {
      const edit = done.at(-1)
      if (!edit) return
      done = done.slice(0, -1)
      fresh = null
      undone = [...undone, edit]
      if (await run(edit, "undo")) return
      // Editornya sudah melupakan yang selama itu.
      undone = undone.filter((other) => other !== edit)
    }
  })

export const redo = () =>
  inTurn(async () => {
    for (;;) {
      const edit = undone.at(-1)
      if (!edit) return
      undone = undone.slice(0, -1)
      done = [...done, edit]
      if (await run(edit, "redo")) return
      done = done.filter((other) => other !== edit)
    }
  })

/** Langkah dari tindakan yang baru saja selesai, untuk tombol Undo-nya. */
export const freshEdit = () => fresh ?? undefined

/**
 * Urungkan `edit`, walau sudah ada langkah lain sesudahnya. `instead` dipakai
 * bila tulisannya sudah diubah lagi, sehingga editornya tidak bisa melewatinya.
 */
export async function undoEdit(edit: Edit, instead?: () => unknown) {
  if (edit.undone) return
  if (done.at(-1) === edit) return undo()
  const later = done.slice(done.indexOf(edit) + 1)
  const own = new Set(edit.items.flatMap(({ editor }) => editor ?? []))
  const stuck = [...own].some(
    (editor) =>
      !editors.has(editor) ||
      later.some(({ items }) => items.some((item) => item.editor === editor))
  )
  if (stuck && instead) {
    edit.undone = true
    done = done.filter((other) => other !== edit)
    edit.onUndone?.()
    return void (await instead())
  }
  return inTurn(async () => {
    const known = done.includes(edit)
    done = done.filter((other) => other !== edit)
    if (known) undone = [...undone, edit]
    await run(
      stuck
        ? { ...edit, items: edit.items.filter(({ editor }) => !editor) }
        : edit,
      "undo"
    )
    edit.undone = true
  })
}

const lastIn = (edits: Edit[], editor: object) =>
  edits.findLast(({ items }) => items.some((item) => item.editor === editor))

/** Urungkan yang terakhir di editor ini. False bila tidak ada. */
export function undoIn(editor: object): boolean {
  const edit = lastIn(done, editor)
  if (edit) void undoEdit(edit)
  return edit !== undefined
}

/** Ulangi yang terakhir di editor ini, bila memang itu gilirannya. */
export function redoIn(editor: object): boolean {
  if (!undone.at(-1) || lastIn(undone, editor) !== undone.at(-1)) return false
  void redo()
  return true
}
