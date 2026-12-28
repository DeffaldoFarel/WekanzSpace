import type { DefaultReactSuggestionItem } from "@blocknote/react"

type Item = DefaultReactSuggestionItem

const KEY = "ws-recent-blocks"
const LIMIT = 4

function readRecent(): string[] {
  try {
    const titles: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(titles) ? titles.map(String) : []
  } catch {
    return []
  }
}

const remember = (title: string) =>
  localStorage.setItem(
    KEY,
    JSON.stringify(
      [title, ...readRecent().filter((t) => t !== title)].slice(0, LIMIT)
    )
  )

/** Tindakan atas blok yang sudah ada, bukan sesuatu yang disisipkan. */
export const NOT_INSERTED = ["Actions", "Turn into", "Color"]

/** Yang terakhir dipakai naik ke atas, selama belum ada yang dicari. */
export function withRecent(query: string, items: Item[]): Item[] {
  const all = items.map((item) =>
    NOT_INSERTED.includes(item.group ?? "")
      ? item
      : {
          ...item,
          onItemClick: () => {
            remember(item.title)
            item.onItemClick()
          },
        }
  )
  if (query.trim()) return all
  const recent = readRecent().flatMap((title) => {
    const item = all.find((i) => i.title === title)
    return item ? [{ ...item, group: "Recently used" }] : []
  })
  const titles = recent.map((item) => item.title)
  return [...recent, ...all.filter((item) => !titles.includes(item.title))]
}
