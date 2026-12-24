import { plural } from "@/lib/utils"
import { useState } from "react"
import { Link } from "@tanstack/react-router"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { deletePage, restorePage, usePages } from "@/lib/pages"
import { ancestors, type Page } from "@/lib/page-tree"
import { removeUnusedSynced } from "@/lib/synced"

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
})

export function TrashPage() {
  const pages = usePages().data ?? []
  const [deleting, setDeleting] = useState<Page | null>(null)
  const trashed = pages
    .filter((p) => p.trashedAt)
    .sort((a, b) => b.trashedAt!.localeCompare(a.trashedAt!))
  const descendants = deleting
    ? pages.filter(
        (p) =>
          p.id !== deleting.id &&
          ancestors(pages, p.id).some((a) => a.id === deleting.id)
      ).length
    : 0

  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-xl font-semibold tracking-tight">Trash</h1>
      <p className="mt-1 mb-6 text-xs text-muted-foreground">
        Pages here are kept until you delete them permanently.
      </p>
      {trashed.length === 0 ? (
        <p className="text-sm text-muted-foreground">Trash is empty.</p>
      ) : (
        <ul className="divide-y border-y">
          {trashed.map((page) => (
            <li key={page.id} className="flex items-center gap-2 py-2 text-sm">
              <Link
                to="/p/$pageId"
                params={{ pageId: page.id }}
                className="min-w-0 flex-1 hover:underline"
              >
                <span className="block truncate">
                  {page.title || "Untitled"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Deleted {dateFormat.format(new Date(page.trashedAt!))}
                </span>
              </Link>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void restorePage(page)}
              >
                Restore
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setDeleting(page)}
              >
                Delete permanently
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title || "Untitled"}”
              {descendants > 0 && ` and its ${plural(descendants, "sub-page")}`}{" "}
              and all files in it will be deleted. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) {
                  void deletePage(deleting.id)
                    .then(removeUnusedSynced)
                    .catch(() => {})
                }
                setDeleting(null)
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
