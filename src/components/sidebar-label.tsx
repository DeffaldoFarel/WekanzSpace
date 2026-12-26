/** Judul bagian di sidebar: Favorites dan Pages. */
export function SidebarLabel({ children }: { children: string }) {
  return (
    <p className="px-2 py-1.5 text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </p>
  )
}
