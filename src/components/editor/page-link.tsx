import { createReactInlineContentSpec } from "@blocknote/react"
import { Link } from "@tanstack/react-router"
import { PageIcon } from "@/components/page-icon"
import { PAGE_LINK } from "@/lib/blocks"
import { isInTrash } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import { cn } from "@/lib/utils"

function PageLink({ pageId }: { pageId: string }) {
  const pages = usePages().data ?? []
  const page = pages.find((p) => p.id === pageId)
  if (!page) {
    return <span className="text-muted-foreground">Halaman yang dihapus</span>
  }
  return (
    <Link
      to="/p/$pageId"
      params={{ pageId }}
      draggable={false}
      className={cn(
        "page-link",
        isInTrash(pages, pageId) && "text-muted-foreground line-through"
      )}
    >
      <PageIcon page={page} />
      <span>{page.title || "Tanpa judul"}</span>
    </Link>
  )
}

export const pageLink = createReactInlineContentSpec(
  {
    type: PAGE_LINK,
    propSchema: { pageId: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent }) => (
      <PageLink pageId={inlineContent.props.pageId} />
    ),
  }
)
