export const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

const MAC: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧" }

/** "Mod+Shift+S" menjadi tombol-tombol seperti yang tertulis di papan ketik. */
export const keysOf = (shortcut: string) =>
  shortcut
    .split("+")
    .map(
      (key) => (isMac ? MAC[key] : key === "Mod" ? "Ctrl" : undefined) ?? key
    )
