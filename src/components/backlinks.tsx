import { Link } from "@tanstack/react-router"
import { PageIcon } from "@/components/page-icon"
import { useBacklinks } from "@/lib/backlinks"
import { isInTrash, type Page } from "@/lib/page-tree"

/** Halaman lain yang menautkan ke sini. Tidak tampil bila tidak ada. */
export function Backlinks({
  pageId,
  pages,
}: {
  pageId: string
  pages: Page[]
}) {
  const ids = useBacklinks(pageId).data ?? []
  const linking = pages.filter(
    (page) => ids.includes(page.id) && !isInTrash(pages, page.id)
  )
  if (linking.length === 0) return null
  return (
    <section
      aria-labelledby="backlinks"
      className="mx-5 mt-12 border-t pt-4 sm:mx-14"
    >
      <h2 id="backlinks" className="mb-1 text-xs text-muted-foreground">
        Ditautkan dari
      </h2>
      <ul>
        {linking.map((page) => (
          <li key={page.id}>
            <Link
              to="/p/$pageId"
              params={{ pageId: page.id }}
              className="-mx-2 flex h-7 items-center gap-1.5 px-2 text-xs hover:bg-muted"
            >
              <PageIcon pageId={page.id} />
              <span className="truncate">{page.title || "Tanpa judul"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
