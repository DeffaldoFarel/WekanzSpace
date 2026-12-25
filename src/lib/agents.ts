import { queryOptions, useQuery } from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import { EVERYTHING, readAccess, type Access } from "./agent-access"
import { bf } from "./baseforge"
import { queryClient } from "./pages"

// Aplikasi yang tersambung ke akun ini. Tiap aplikasi memegang satu kunci API
// pribadi, jadi mencabut kuncinya langsung memutusnya.

const userId = () => bf.auth.user?.id ?? ""
const limits = () => bf.collection("agent_access")
const changes = () => bf.collection("agent_changes")

/** Server yang koleksinya belum disiapkan dianggap belum punya isinya. */
const orElse =
  <T>(value: T) =>
  (error: unknown): T => {
    if (error instanceof ClientResponseError && error.status === 404) {
      return value
    }
    throw error
  }

export type App = {
  id: string
  name: string
  scope: "read" | "write"
  created: string
  lastUsed: string | null
  access: Access
}

const appsQuery = () =>
  queryOptions({
    queryKey: ["apps", userId()],
    queryFn: async (): Promise<App[]> => {
      const [keys, records] = await Promise.all([
        bf.auth.listApiKeys(),
        limits()
          .getFullList<{ id: string; mode?: unknown; pages?: unknown }>(500, {
            sort: "created",
          })
          .catch(orElse([])),
      ])
      const access = new Map(records.map((r) => [r.id, readAccess(r)]))
      return keys.map((key) => ({
        ...key,
        access: access.get(key.id) ?? EVERYTHING,
      }))
    },
  })
export const useApps = () => useQuery(appsQuery())
const refresh = () => queryClient.invalidateQueries(appsQuery())

export async function saveAccess(app: string, { mode, pages }: Access) {
  const data = { mode, pages }
  try {
    await limits().update(app, data)
  } catch (error) {
    if (!(error instanceof ClientResponseError) || error.status !== 404) {
      throw error
    }
    await limits().create({ id: app, userId: userId(), ...data })
  }
  await refresh()
}

export async function disconnectApp(app: string) {
  await bf.auth.revokeApiKey(app)
  // Batasnya tidak berguna lagi, tetapi juga tidak mengganggu bila tertinggal.
  await limits()
    .delete(app)
    .catch(() => {})
  await refresh()
}

export type AgentChange = {
  id: string
  app: string | null
  action: string
  summary: string | null
  created: string
}

const PER_PAGE = 50
/** Yang diubah satu aplikasi, atau semuanya, yang terbaru lebih dulu. */
export const useAgentChanges = (app: string | null, page: number) =>
  useQuery({
    queryKey: ["agent-changes", userId(), app, page],
    // Bisa bertambah kapan saja.
    gcTime: 0,
    queryFn: () =>
      changes()
        .getList<AgentChange>(page, PER_PAGE, {
          sort: "-created",
          ...(app && { filter: `key = "${app}"` }),
        })
        .catch(orElse({ items: [] as AgentChange[], totalPages: 1 })),
  })

/** Semua catatan tentang agen, untuk dihapus bersama akunnya. */
export async function fetchAgentRecords() {
  const lists = await Promise.all(
    ["agent_access", "agent_changes"].map(async (collection) => {
      const records = await bf
        .collection(collection)
        .getFullList(500, { sort: "created" })
        .catch(orElse([]))
      return records.map(({ id }) => ({ collection, id }))
    })
  )
  return lists.flat()
}
