import { useEffect, useState, type ReactNode } from "react"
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

  // Pesannya berganti sendiri, kecuali pengguna meminta gerak dikurangi.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = setInterval(
      () => setAt((index) => (index + 1) % messages.length),
      6000
    )
    return () => clearInterval(timer)
  }, [])

  return (
    <aside className="auth-left relative isolate hidden flex-col items-center justify-center border-r bg-linear-to-bl from-muted to-background px-12 text-center md:flex md:w-[53%]">
      {/* Menipis di tengah supaya tulisannya tetap mudah dibaca. */}
      <DotField className="absolute inset-0 -z-10 size-full mask-[radial-gradient(ellipse_65%_35%_at_center,transparent_40%,black)] text-foreground" />
      {/* Semua pesan ditumpuk di satu sel, jadi tingginya tidak berubah. */}
      <div className="grid">
        {messages.map(({ title, text }, index) => (
          <div
            key={title}
            className={cn(
              "col-start-1 row-start-1 flex flex-col items-center gap-4 transition-[opacity,visibility] duration-700",
              index !== at && "invisible opacity-0"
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
      <main className="auth-right flex min-w-0 flex-1 flex-col bg-background p-7">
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
