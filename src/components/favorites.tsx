import { Link } from "@tanstack/react-router"
import { PageIcon } from "@/components/page-icon"
import { useFavorites } from "@/lib/favorites"
import { isInTrash, type Page } from "@/lib/page-tree"

/** Halaman favorit di atas daftar halaman. Tidak tampil bila tidak ada. */
export function Favorites({ pages }: { pages: Page[] }) {
  const favorites = useFavorites().flatMap((id) => {
    const page = pages.find((p) => p.id === id)
    return page && !isInTrash(pages, id) ? [page] : []
  })
  if (favorites.length === 0) return null
  return (
    <nav aria-label="Favorit" className="mb-2 border-b pb-2">
      <p className="px-2 py-1.5 text-xs text-muted-foreground">Favorit</p>
      <ul>
        {favorites.map((page) => (
          <li key={page.id}>
            <Link
              to="/p/$pageId"
              params={{ pageId: page.id }}
              className="flex h-7 items-center gap-1.5 px-2 text-xs text-sidebar-foreground/80 hover:bg-sidebar-accent"
              activeProps={{ className: "bg-sidebar-accent font-medium" }}
            >
              <PageIcon pageId={page.id} />
              <span className="truncate">{page.title || "Tanpa judul"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
