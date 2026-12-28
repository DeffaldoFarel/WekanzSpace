import { useEffect } from "react"
import { Keys } from "@/components/shortcuts-dialog"
import { markRead, RELEASES } from "@/lib/releases"

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
})

export function WhatsNewPage() {
  useEffect(markRead, [])
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-xl font-semibold tracking-tight">What’s new</h1>
      <p className="mt-1 mb-8 text-xs text-muted-foreground">
        What you can do in each version, newest first.
      </p>
      {RELEASES.map(({ version, date, notes }) => (
        <section
          key={version}
          aria-label={`Version ${version}`}
          className="border-t py-5"
        >
          <h2 className="flex items-baseline justify-between gap-4 font-medium">
            {version}
            <time
              dateTime={date}
              className="text-xs font-normal text-muted-foreground"
            >
              {dateFormat.format(new Date(date!))}
            </time>
          </h2>
          <dl className="mt-3 flex flex-col gap-3 text-sm">
            {notes.map(([title, text]) => (
              <div key={title} className="sm:flex sm:gap-4">
                <dt className="font-medium sm:w-40 sm:shrink-0">{title}</dt>
                <dd className="text-muted-foreground">{withKeys(text)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}

/** Yang di antara tanda ` digambar sebagai tombol papan ketik. */
const withKeys = (text: string) =>
  text.split("`").map((part, index) =>
    index % 2 ? (
      <span key={index} className="inline-flex align-middle">
        <Keys shortcut={part} />
      </span>
    ) : (
      part
    )
  )
