import fs from "node:fs"

// Uji memakai server `npm run dev` yang sama dengan yang dibuka sehari-hari.
const { WS_API_PORT = "5120", WS_WEB_PORT = "5173" } = process.env
const dataDir = process.env.WS_DATA_DIR ?? ".baseforge"

export const WEB = `http://localhost:${WS_WEB_PORT}`
export const API = `http://localhost:${WS_API_PORT}`

/** Pemanggil API admin BaseForge lokal. */
export async function admin() {
  const call = async <T>(
    path: string,
    { token, body, method }: { token?: string; body?: string; method?: string }
  ): Promise<T> => {
    const response = await fetch(`${API}/api/admin${path}`, {
      method: method ?? (body ? "POST" : "GET"),
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body,
    })
    if (!response.ok) throw new Error(`${path}: ${await response.text()}`)
    return response.json()
  }
  // Login admin dibatasi 10 kali per 15 menit, jadi sesinya dipakai ulang.
  const saved = `${dataDir}/admin-token`
  let token = fs.existsSync(saved) ? fs.readFileSync(saved, "utf8") : ""
  const valid =
    token !== "" &&
    (await call("/projects", { token }).then(
      () => true,
      () => false
    ))
  if (!valid) {
    const login = await call<{ token: string }>("/auth/login", {
      body: fs.readFileSync(`${dataDir}/admin.json`, "utf8"),
    })
    token = login.token
    fs.writeFileSync(saved, token)
  }
  return <T>(path: string, body?: object, method?: string) =>
    call<T>(path, { token, method, body: body && JSON.stringify(body) })
}
