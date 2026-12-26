import { deferred } from "@/lib/deferred"

// Halaman beserta tabelnya dipisah dari kerangka aplikasi, supaya sidebar
// tampil lebih dulu.
const load = () => import("./page")

export const PageRoute = deferred(() => load().then((m) => m.PageRoute))
export const HomePage = deferred(() => load().then((m) => m.HomePage))
export const RowPanel = deferred(() => load().then((m) => m.RowPanel))
