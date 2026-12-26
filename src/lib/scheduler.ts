import { queryOptions, useQuery } from "@tanstack/react-query"
import { useApps } from "./agents"
import { bf, fetchAsUser } from "./baseforge"
import { queryClient } from "./pages"

// Penjalan jadwal di server MCP (mcp/gateway/schedules.ts). Ia memegang satu
// kunci API pribadi, yang juga tampil di antara aplikasi yang tersambung.

export type SchedulerState = { on: boolean; zone?: string }

const ADDRESS = "/oauth/schedules"
/** Juga dikenali versi website sebelumnya, jadi jangan diganti. */
const KEY_NAME = "Schedules"
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

async function call(method: string, body?: object): Promise<SchedulerState> {
  const response = await fetchAsUser(ADDRESS, {
    method,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  })
  // Tanpa server MCP, alamat ini dijawab halaman websitenya.
  const isJson = response.headers.get("content-type")?.includes("json")
  if (!response.ok || !isJson) {
    throw new Error("Running in the background isn’t available on this server.")
  }
  return response.json()
}

const schedulerQuery = () =>
  queryOptions({
    queryKey: ["scheduler", bf.auth.user?.id ?? ""],
    queryFn: () => call("GET"),
    retry: false,
  })
export const useScheduler = () => useQuery(schedulerQuery())

/** Akses milik penjalan jadwal, di antara aplikasi yang tersambung. */
export function useSchedulerApp() {
  const on = useScheduler().data?.on
  const apps = useApps().data
  if (!on) return undefined
  return apps
    ?.filter(({ name, scope }) => name === KEY_NAME && scope === "write")
    .toSorted((a, b) => b.created.localeCompare(a.created))[0]
}

function show(state: SchedulerState) {
  queryClient.setQueryData(schedulerQuery().queryKey, state)
  void queryClient.invalidateQueries({ queryKey: ["apps"] })
}

export async function turnOnSchedules(password: string, zone = deviceZone()) {
  // Tanpa server yang menjawab, kuncinya tidak perlu dibuat.
  await call("GET")
  const { apiKey, key } = await bf.auth.createApiKey({
    name: KEY_NAME,
    scope: "write",
    password,
  })
  try {
    show(await call("POST", { key, zone }))
  } catch (error) {
    await bf.auth.revokeApiKey(apiKey.id).catch(() => {})
    throw error
  }
}

export const turnOffSchedules = async () => show(await call("DELETE"))

/**
 * Mengganti password mencabut semua kunci. Yang tadinya berjalan di latar
 * belakang dinyalakan lagi; false bila itu gagal.
 */
export async function changePassword(
  current: string,
  password: string
): Promise<boolean> {
  const before = await call("GET").catch(() => null)
  await bf.auth.changePassword(current, password)
  if (!before?.on) return true
  try {
    await turnOnSchedules(password, before.zone)
    return true
  } catch {
    void queryClient.invalidateQueries({ queryKey: ["scheduler"] })
    return false
  }
}
