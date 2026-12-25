import { randomBytes, randomInt } from "node:crypto"
import fs from "node:fs"
import { PROJECT_NAME } from "../backend/schema.mjs"

// Uji memakai server `npm run dev:local`, bukan BaseForge online: ia butuh
// akun admin, dan akunnya menyebut alamat IP sendiri supaya tidak dibatasi.
const { WS_API_PORT = "5120", WS_WEB_PORT = "5273" } = process.env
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

/** BaseForge membatasi login dan pendaftaran per alamat IP. */
export const randomIp = () =>
  `10.${[0, 0, 0].map(() => randomInt(256)).join(".")}`

/** Pemanggil API admin untuk project aplikasi ini. */
export async function project() {
  const call = await admin()
  const { projects } = await call<{
    projects: { id: string; name: string }[]
  }>("/projects")
  const { id } = projects.find(({ name }) => name === PROJECT_NAME)!
  return {
    id,
    call: <T>(path: string, body?: object, method?: string) =>
      call<T>(`/projects/${id}${path}`, body, method),
  }
}

/** Catatan halaman buatan uji, supaya yang tertinggal tetap bisa dihapus. */
const createdFile = `${dataDir}/test-pages.txt`
export const noteCreated = (page: string) =>
  fs.appendFileSync(createdFile, `${page}\n`)
export const notedPages = () =>
  fs.existsSync(createdFile)
    ? fs.readFileSync(createdFile, "utf8").split("\n").filter(Boolean)
    : []
export const forgetPages = () => fs.rmSync(createdFile, { force: true })

/** Hapus halaman beserta isi, file, dan sub-halamannya. */
export async function deletePages(ids: string[]) {
  const { call } = await project()
  for (let i = 0; i < ids.length; i += 100) {
    await call("/collections/pages/records/batch-delete", {
      ids: ids.slice(i, i + 100),
    })
  }
}

type Account = { email: string; password: string }
const accountFile = `${dataDir}/test-account.json`

/** Satu akun yang dipakai hampir semua uji. Bisa diisi akun sendiri. */
export const testAccount = (): Account =>
  JSON.parse(fs.readFileSync(accountFile, "utf8"))

export async function ensureTestAccount() {
  if (fs.existsSync(accountFile)) return
  const account = {
    email: "uji@example.com",
    password: randomBytes(18).toString("base64url"),
  }
  const { call } = await project()
  await call("/auth-users", account)
  fs.writeFileSync(accountFile, JSON.stringify(account, null, 2))
}
