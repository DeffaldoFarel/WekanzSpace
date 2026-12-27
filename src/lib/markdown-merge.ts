import type { Blocks } from "./documents"
import {
  blockToMarkdown,
  markdownToBlocks,
  trailingBlanks,
} from "./markdown-page"
import type { Node } from "./markdown-text"

const childrenOf = (block: Node) =>
  Array.isArray(block.children) ? (block.children as Node[]) : []

/** Pasangan yang sama dengan urutan yang sama, sebanyak mungkin. */
function commonPairs(before: string[], after: string[]): [number, number][] {
  const pairs: [number, number][] = []
  let start = 0
  let [endBefore, endAfter] = [before.length, after.length]
  while (
    start < Math.min(endBefore, endAfter) &&
    before[start] === after[start]
  ) {
    pairs.push([start, start])
    start++
  }
  const tail: [number, number][] = []
  while (
    endBefore > start &&
    endAfter > start &&
    before[endBefore - 1] === after[endAfter - 1]
  ) {
    tail.push([--endBefore, --endAfter])
  }
  const [rows, columns] = [endBefore - start, endAfter - start]
  const length = Array.from(
    { length: rows + 1 },
    () => new Uint32Array(columns + 1)
  )
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      length[i][j] =
        before[start + i] === after[start + j]
          ? length[i + 1][j + 1] + 1
          : Math.max(length[i + 1][j], length[i][j + 1])
    }
  }
  for (let i = 0, j = 0; i < rows && j < columns;) {
    if (before[start + i] === after[start + j]) {
      pairs.push([start + i++, start + j++])
    } else if (length[i + 1][j] >= length[i][j + 1]) i++
    else j++
  }
  return [...pairs, ...tail.reverse()]
}

/** `after` dengan blok lama di mana pun isinya tidak berubah. */
function reuse(before: Node[], after: Node[]): Node[] {
  const oldText = before.map(blockToMarkdown)
  const newText = after.map(blockToMarkdown)
  const result: Node[] = [...after]
  const from = new Map(
    commonPairs(oldText, newText).map(([i, j]) => [j, i] as const)
  )
  const used = new Set(from.values())
  // Yang dipindahkan juga masih blok yang sama.
  const moved = new Map<string, number[]>()
  oldText.forEach((text, i) => {
    if (!used.has(i)) moved.set(text, [...(moved.get(text) ?? []), i])
  })
  newText.forEach((text, j) => {
    const i = from.has(j) ? undefined : moved.get(text)?.shift()
    if (i === undefined) return
    from.set(j, i)
    used.add(i)
  })

  let next = 0
  after.forEach((block, j) => {
    const same = from.get(j)
    if (same !== undefined) {
      result[j] = before[same]
      next = same + 1
      return
    }
    // Yang diubah di tempatnya tetap memakai ID-nya, supaya tautan ke blok itu
    // dan isi di dalamnya tidak ikut berganti.
    const old =
      next < before.length && !used.has(next) ? before[next] : undefined
    if (old?.type !== block.type) return
    used.add(next++)
    result[j] = {
      ...block,
      id: old!.id,
      children: reuse(childrenOf(old!), childrenOf(block)),
    }
  })
  return result
}

/** Tiap blok punya satu ID, juga yang disalin bersama ID-nya. */
export function withIds(blocks: Node[], taken = new Set<unknown>()): Node[] {
  return blocks.map((block) => {
    const id = block.id && !taken.has(block.id) ? block.id : crypto.randomUUID()
    taken.add(id)
    return { ...block, id, children: withIds(childrenOf(block), taken) }
  })
}

/**
 * Isi halaman setelah Markdown-nya diganti `source`. Blok yang tidak berubah
 * dipakai apa adanya, jadi yang tidak terlihat di Markdown pun tetap utuh.
 * `prepare` membetulkan yang baru dibaca sebelum dibandingkan.
 */
export function applyMarkdown(
  blocks: Blocks,
  source: string,
  prepare: (blocks: Blocks) => Blocks = (read) => read
): Blocks {
  const next = prepare(markdownToBlocks(source, blocks)) as Node[]
  const blanks = trailingBlanks(blocks)
  const written = (blocks as Node[]).slice(0, blocks.length - blanks.length)
  return withIds([...reuse(written, next), ...blanks]) as Blocks
}
