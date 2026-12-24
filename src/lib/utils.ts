export { cn } from "cn"

/** "1 row", "2 rows". */
export const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`
