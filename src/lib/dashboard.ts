/** Satu kartu di halaman ringkasan: sebuah tampilan dari sebuah tabel. */
export type Card = { id: string; table: string; view: string; wide?: boolean }

const isCard = (value: unknown): value is Card => {
  const card = value as Partial<Card> | null
  return [card?.id, card?.table, card?.view].every(
    (part) => typeof part === "string"
  )
}

/** Blok editor hanya menyimpan teks, jadi kartunya ditulis sebagai JSON. */
export function parseCards(text: unknown): Card[] {
  if (typeof text !== "string" || !text) return []
  try {
    const cards: unknown = JSON.parse(text)
    return Array.isArray(cards) ? cards.filter(isCard) : []
  } catch {
    return []
  }
}

/**
 * Kartu-kartu di blok yang bisa ditulis satu per baris; undefined bila isinya
 * tidak dikenal seluruhnya.
 */
export function listCards(text: unknown): Card[] | undefined {
  if (!text) return []
  const cards = parseCards(text)
  try {
    const all: unknown = JSON.parse(String(text))
    return Array.isArray(all) && all.length === cards.length ? cards : undefined
  } catch {
    return undefined
  }
}

/** Tukar tempat sebuah kartu dengan tetangganya. */
export function moveCard(cards: Card[], id: string, by: 1 | -1): Card[] {
  const from = cards.findIndex((card) => card.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= cards.length) return cards
  const next = [...cards]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}
