/** Teks polos dari isi editor, untuk pencarian. */
export function blocksToText(blocks: unknown): string {
  const lines: string[] = []

  const inline = (value: unknown): string => {
    if (typeof value === "string") return value
    if (Array.isArray(value)) return value.map(inline).join("")
    if (!value || typeof value !== "object") return ""
    const node = value as Record<string, unknown>
    if (typeof node.text === "string") return node.text
    // Sel tabel dipisah spasi agar kata di sel yang bersebelahan tidak menyatu.
    if (Array.isArray(node.rows)) {
      return node.rows
        .flatMap((row: { cells?: unknown[] }) => row.cells ?? [])
        .map(inline)
        .join(" ")
    }
    return inline(node.content)
  }

  const visit = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const block of list as Record<string, unknown>[]) {
      const props = (block.props ?? {}) as Record<string, unknown>
      const line = [inline(block.content), props.name, props.caption]
        .filter((part) => typeof part === "string" && part.trim())
        .join(" ")
      if (line) lines.push(line)
      visit(block.children)
    }
  }
  visit(blocks)
  return lines.join("\n")
}

/** Potongan teks di sekitar kata yang dicari. */
export function snippet(text: string, query: string, length = 90): string {
  const flat = text.replace(/\s+/g, " ").trim()
  const word = query.trim().split(/\s+/)[0]?.toLowerCase() ?? ""
  const index = Math.max(0, flat.toLowerCase().indexOf(word))
  const start = index > 30 ? index - 30 : 0
  const part = flat.slice(start, start + length)
  return (
    (start > 0 ? "…" : "") + part + (start + length < flat.length ? "…" : "")
  )
}
