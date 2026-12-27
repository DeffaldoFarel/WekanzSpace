// Perubahan sebagai selisih dua susunan. Diterapkan ke susunan yang mungkin
// sudah diubah lagi di tempat lain; dibalik, selisih yang sama mengurungkannya.

type Item = { id: string }
type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const isList = (value: unknown): value is Item[] =>
  Array.isArray(value) &&
  value.every((item) => isFields(item) && typeof item.id === "string")

/** Diisi sendiri oleh aplikasinya, jadi bukan tanda bahwa pengguna mengubahnya. */
const OWN = new Set(["next", "width", "last", "result"])

/** Isinya sama; yang undefined sama dengan tidak ada. */
export function same(a: unknown, b: unknown, ignore?: Set<string>): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => same(v, b[i], ignore))
  }
  if (!isFields(a) || !isFields(b)) return false
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (key) => ignore?.has(key) || same(a[key], b[key], ignore)
  )
}

/** Yang sudah berubah lagi di `current` dibiarkan. */
export function patch<T>(from: T, to: T, current: T): T {
  if (same(current, from)) return to
  if (same(from, to)) return current
  if (isList(from) && isList(to) && isList(current)) {
    return patchList(from, to, current) as T
  }
  if (isFields(from) && isFields(to) && isFields(current)) {
    const result: Fields = { ...current }
    for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
      const value = patch(from[key], to[key], current[key])
      if (value === undefined) delete result[key]
      else result[key] = value
    }
    return result as T
  }
  return current
}

function patchList(from: Item[], to: Item[], current: Item[]): Item[] {
  const byId = (items: Item[]) => new Map(items.map((item) => [item.id, item]))
  const [before, after, now] = [from, to, current].map(byId)
  const kept = current.flatMap((item) => {
    const [old, next] = [before.get(item.id), after.get(item.id)]
    if (old && next) return [patch(old, next, item)]
    // Yang seharusnya hilang tetap ada bila sudah diubah lagi.
    return old && same(old, item, OWN) ? [] : [item]
  })
  const added = to.filter(({ id }) => !before.has(id) && !now.has(id))
  const result = byId([...kept, ...added])
  // Urutan barunya dipakai, kecuali urutannya sudah diganti lagi.
  const order = (items: Item[]) =>
    items.filter(({ id }) => before.has(id) && now.has(id)).map(({ id }) => id)
  const base = same(order(current), order(from)) ? to : current
  return [...new Set([...base.map(({ id }) => id), ...result.keys()])].flatMap(
    (id) => result.get(id) ?? []
  )
}

/**
 * Tempat satu-satunya tulisan yang berubah, misalnya nama kolom yang sedang
 * diketik. Null bila yang berubah bukan satu tulisan saja.
 */
export function changedText(from: unknown, to: unknown): string | null {
  const isText = (value: unknown) =>
    value === undefined || typeof value === "string"
  if (isText(from) && isText(to)) return ""
  let entries: [string, unknown, unknown][]
  if (isList(from) && isList(to)) {
    if (!same(from.map(idOf), to.map(idOf))) return null
    entries = from.map((item, index) => [item.id, item, to[index]])
  } else if (isFields(from) && isFields(to)) {
    entries = [...new Set([...Object.keys(from), ...Object.keys(to)])].map(
      (key) => [key, from[key], to[key]]
    )
  } else return null
  const changed = entries.filter(([, a, b]) => !same(a, b))
  if (changed.length !== 1) return null
  const [[key, before, after]] = changed
  const inside = changedText(before, after)
  return inside === null ? null : `${key}/${inside}`
}
const idOf = ({ id }: Item) => id
