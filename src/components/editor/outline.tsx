import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import type { Editor } from "./schema"
import { blockElement, scrollToBlock, useHeadings } from "./use-headings"

/** Judul terakhir yang sudah lewat bagian atas layar. */
function useCurrentHeading(editor: Editor, ids: string[]) {
  const [current, setCurrent] = useState<string>()
  const key = ids.join()
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const passed = key.split(",").filter((id) => {
        const top = id && blockElement(editor, id)?.getBoundingClientRect().top
        return typeof top === "number" && top < 120
      })
      setCurrent(passed.at(-1))
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(update)
    }
    schedule()
    // Yang bergulir adalah bagian halamannya, bukan jendelanya.
    document.addEventListener("scroll", schedule, {
      capture: true,
      passive: true,
    })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("scroll", schedule, { capture: true })
    }
  }, [editor, key])
  return current ?? ids[0]
}

/**
 * Kerangka judul di tepi kanan. Di layar yang lega tulisannya selalu tampil; di
 * layar yang lebih sempit berupa garis-garis yang membuka saat disentuh.
 */
export function Outline({
  editor,
  wide,
  belowCover,
}: {
  editor: Editor
  wide: boolean
  belowCover: boolean
}) {
  const headings = useHeadings(editor)
  const current = useCurrentHeading(
    editor,
    headings.map((h) => h.id)
  )
  if (headings.length < 2) return null
  // Halaman yang dilebarkan tidak menyisakan ruang di sampingnya.
  const lines = wide ? "" : "@min-[84rem]:hidden"
  const list = wide
    ? ""
    : "@min-[84rem]:visible @min-[84rem]:border-transparent @min-[84rem]:bg-transparent @min-[84rem]:opacity-100 @min-[84rem]:shadow-none"
  return (
    <div
      className={cn(
        "@container pointer-events-none absolute inset-0 z-5 font-sans print:hidden",
        belowCover && "top-36 sm:top-48"
      )}
    >
      <nav
        aria-label="Kerangka tulisan"
        className="group/outline sticky top-20 ml-auto hidden w-fit @min-[48rem]:block"
      >
        <div
          aria-hidden
          className={cn(
            "pointer-events-auto flex flex-col items-end gap-2 py-2 pr-3 pl-4",
            lines
          )}
        >
          {headings.slice(0, 30).map(({ id, depth }) => (
            <span
              key={id}
              className={cn(
                "h-0.5",
                id === current ? "bg-foreground" : "bg-foreground/20"
              )}
              style={{ width: `${Math.max(1 - depth * 0.25, 0.375)}rem` }}
            />
          ))}
        </div>
        <ul
          className={cn(
            "invisible absolute top-0 right-2 max-h-[70svh] w-52 overflow-y-auto border bg-popover p-1.5 text-xs opacity-0 shadow-md transition-opacity group-focus-within/outline:visible group-focus-within/outline:opacity-100 group-hover/outline:visible group-hover/outline:opacity-100",
            "pointer-events-auto",
            list
          )}
        >
          {headings.map(({ id, depth, label }) => (
            <li key={id} style={{ paddingLeft: `${depth * 0.75}rem` }}>
              <button
                type="button"
                aria-current={id === current ? "location" : undefined}
                title={label}
                className={cn(
                  "w-full truncate px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:bg-muted",
                  id === current
                    ? "font-medium text-foreground"
                    : "text-muted-foreground"
                )}
                onClick={() => scrollToBlock(editor, id)}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
