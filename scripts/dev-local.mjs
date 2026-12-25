// Menjalankan BaseForge lokal dan Vite sekaligus, untuk uji otomatis dan untuk
// mencoba perubahan tanpa menyentuh data di BaseForge online.
// Data BaseForge disimpan di .baseforge/ milik proyek ini, terpisah dari
// instalasi BaseForge lain di komputer ini.

import { spawn, spawnSync } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { provision } from "../backend/provision.mjs"

const root = path.resolve(import.meta.dirname, "..")
const env = process.env
const serverDir = path.resolve(
  root,
  env.BASEFORGE_DIR ?? "../WekanzBaseForge",
  "server"
)
const dataDir = path.resolve(root, env.WS_DATA_DIR ?? ".baseforge")
const apiPort = env.WS_API_PORT ?? "5120"
const webPort = env.WS_WEB_PORT ?? "5273"
const api = `http://localhost:${apiPort}`

if (!fs.existsSync(path.join(serverDir, "src/index.ts"))) {
  console.error(
    `BaseForge tidak ditemukan di ${serverDir}. Isi BASEFORGE_DIR dengan lokasi repo-nya.`
  )
  process.exit(1)
}

const children = []
function run(args, options) {
  const child = spawn(process.execPath, args, { stdio: "inherit", ...options })
  children.push(child)
  child.on("exit", (code) => stop(code ?? 0))
  return child
}
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exit(code)
}
process.on("SIGINT", () => stop(0))
process.on("SIGTERM", () => stop(0))

const healthy = () =>
  fetch(`${api}/api/health`).then(
    (r) => r.ok,
    () => false
  )

if (await healthy()) {
  console.error(`Port ${apiPort} sudah dipakai. Hentikan proses itu dulu.`)
  process.exit(1)
}

fs.mkdirSync(dataDir, { recursive: true })
run(["--no-warnings", "--import", "tsx", "src/index.ts"], {
  cwd: serverDir,
  env: {
    ...env,
    PORT: apiPort,
    DATA_DIR: path.join(dataDir, "data"),
    STORAGE_DIR: path.join(dataDir, "data/storage"),
    BACKUP_DIR: path.join(dataDir, "data/backups"),
    // Pendaftaran dibatasi per alamat IP; tiap akun uji menyebut IP sendiri.
    TRUST_PROXY: "true",
    AUTH_REDIRECT_ORIGINS: `http://localhost:${webPort}`,
  },
  stdio: [
    "ignore",
    fs.openSync(path.join(dataDir, "server.log"), "a"),
    "inherit",
  ],
})
for (let i = 0; !(await healthy()); i++) {
  if (i > 60) {
    console.error("BaseForge tidak menyala. Lihat server.log di folder data.")
    stop(1)
  }
  await new Promise((r) => setTimeout(r, 250))
}

// Akun admin lokal dibuat sekali dan disimpan di folder data (tidak masuk git).
const adminFile = path.join(dataDir, "admin.json")
const post = async (route, body) => {
  const res = await fetch(`${api}/api/admin/auth/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Admin ${route}: ${await res.text()}`)
  return res.json()
}
if (!fs.existsSync(adminFile)) {
  const admin = {
    email: "admin@wekanzspace.local",
    password: crypto.randomBytes(18).toString("base64url"),
  }
  await post("setup", admin)
  fs.writeFileSync(adminFile, JSON.stringify(admin, null, 2))
}
const login = async () =>
  (await post("login", JSON.parse(fs.readFileSync(adminFile, "utf8")))).token
let token = await login()
const projectId = await provision(api, token)

const vite = path.join(root, "node_modules/vite/bin/vite.js")
const webEnv = {
  ...env,
  WS_CACHE_DIR: env.WS_CACHE_DIR ?? "node_modules/.vite-local",
  VITE_BASEFORGE_URL: api,
  VITE_BASEFORGE_PROJECT: projectId,
}
const serve = ["--port", webPort, "--strictPort"]
run([vite, ...serve], { cwd: root, env: webEnv })

// Tampilan langsung mengikuti perubahan kode, jadi kolom dan fungsi di
// server juga. Dijalankan terpisah supaya berkasnya dibaca ulang.
let timer
const script = path.join(root, "backend/provision.mjs")
const runProvision = () =>
  spawnSync(process.execPath, [script], {
    env: { ...env, BASEFORGE_URL: api, BASEFORGE_ADMIN_TOKEN: token },
    encoding: "utf8",
  })
const update = async () => {
  try {
    let result = runProvision()
    // Login admin dibatasi, jadi diulang hanya bila sesinya sudah berakhir.
    if (result.status !== 0 && result.stderr.includes(": 401")) {
      token = await login()
      result = runProvision()
    }
    if (result.status !== 0) throw new Error(result.stderr)
    console.log("BaseForge mengikuti perubahan di backend/.")
  } catch (error) {
    console.error(`BaseForge gagal diperbarui. ${error.message}`)
  }
}
fs.watch(path.join(root, "backend"), () => {
  clearTimeout(timer)
  timer = setTimeout(update, 300)
})
