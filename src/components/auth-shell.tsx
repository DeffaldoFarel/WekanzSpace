import { useState, type ReactNode } from "react"
import { DotField } from "@/components/dot-field"
import { cn } from "@/lib/utils"

const messages = [
  {
    title: "Pages and tables in one place",
    text: "Write like a document, organize rows like a database, and keep it all private to you.",
  },
  {
    title: "Tables that do the math",
    text: "Formulas, totals, buttons and automations work right inside your tables.",
  },
  {
    title: "Let your agent help",
    text: "Connect Claude to read and update your workspace. Every change can be undone.",
  },
]

/** Kolom kiri halaman masuk. Di layar sempit disembunyikan. */
function Showcase() {
  const [at, setAt] = useState(0)

  return (
    <aside className="relative isolate hidden flex-col items-center justify-end border-r bg-linear-to-bl from-muted to-background px-12 pb-10 text-center md:flex md:w-[53%]">
      {/* Memudar di bawah supaya tulisannya tetap mudah dibaca. */}
      <DotField className="absolute inset-0 -z-10 size-full mask-linear-180 mask-linear-from-45% mask-linear-to-90% text-foreground" />
      <div className="mb-8 flex size-18 items-center justify-center bg-foreground/5">
        <img src="/logo.png" alt="" className="size-10" />
      </div>
      {/* Semua pesan ditumpuk di satu sel, jadi tingginya tidak berubah. */}
      <div className="grid">
        {messages.map(({ title, text }, index) => (
          <div
            key={title}
            className={cn(
              "col-start-1 row-start-1 flex flex-col items-center gap-4",
              index !== at && "invisible"
            )}
          >
            <p className="max-w-md text-2xl font-semibold tracking-tight">
              {title}
            </p>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              {text}
            </p>
          </div>
        ))}
      </div>
      <div className="mt-5 flex">
        {messages.map(({ title }, index) => (
          <button
            key={title}
            type="button"
            aria-label={`Message ${index + 1}`}
            aria-current={index === at || undefined}
            className="flex size-5 items-center justify-center outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-coarse:size-8"
            onClick={() => setAt(index)}
          >
            <span
              className={cn(
                "size-2",
                index === at ? "bg-foreground" : "bg-foreground/25"
              )}
            />
          </button>
        ))}
      </div>
    </aside>
  )
}

/** Kerangka halaman masuk: pesan di kiri, isian di kanan. */
export function AuthShell({
  corner,
  children,
}: {
  corner?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-svh">
      <Showcase />
      <main className="flex min-w-0 flex-1 flex-col p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <img src="/logo.png" alt="" className="size-6" />
            WekanzSpace
          </p>
          {corner && <p className="text-xs text-muted-foreground">{corner}</p>}
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="flex w-full max-w-xs flex-col gap-4">{children}</div>
        </div>
      </main>
    </div>
  )
}

export function AuthHeading({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children && <p className="text-xs text-muted-foreground">{children}</p>}
    </div>
  )
}
