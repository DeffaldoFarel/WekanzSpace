import { Link } from "@tanstack/react-router"
import { useOpenRow } from "@/lib/row-panel"

/**
 * Tautan ke halaman sebuah baris. Klik biasa membukanya di panel samping,
 * sedangkan Ctrl+klik dan klik tengah membuka halaman penuhnya di tab baru.
 */
export function RowLink({
  id,
  onClick,
  ...props
}: { id: string } & Omit<React.ComponentProps<"a">, "href" | "id">) {
  const open = useOpenRow()
  return (
    <Link
      to="/p/$pageId"
      params={{ pageId: id }}
      draggable={false}
      onClick={(event) => {
        onClick?.(event)
        const plain =
          event.button === 0 &&
          !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        if (!plain || event.defaultPrevented) return
        event.preventDefault()
        void open(id)
      }}
      {...props}
    />
  )
}
