// Menjalankan BaseForge lokal dan Vite sekaligus.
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
const webPort = env.WS_WEB_PORT ?? "5173"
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
const projectId = await provision(api, await login())

const vite = path.join(root, "node_modules/vite/bin/vite.js")
const webEnv = {
  ...env,
  VITE_BASEFORGE_URL: api,
  VITE_BASEFORGE_PROJECT: projectId,
}
const serve = ["--port", webPort, "--strictPort"]
if (env.WS_PREVIEW) {
  // Tes menjalankan hasil build, bukan server pengembangan.
  const out = ["--outDir", path.join(dataDir, "dist")]
  const build = spawnSync(
    process.execPath,
    [vite, "build", "--emptyOutDir", "--logLevel", "warn", ...out],
    { cwd: root, env: webEnv, stdio: "inherit" }
  )
  if (build.status !== 0) stop(1)
  run([vite, "preview", ...serve, ...out], { cwd: root, env: webEnv })
} else {
  run([vite, ...serve], { cwd: root, env: webEnv })

  // Tampilan langsung mengikuti perubahan kode, jadi kolom dan fungsi di
  // server juga. Dijalankan terpisah supaya berkasnya dibaca ulang.
  let timer
  const update = async () => {
    try {
      const script = path.join(root, "backend/provision.mjs")
      const { status, stderr } = spawnSync(process.execPath, [script], {
        env: {
          ...env,
          BASEFORGE_URL: api,
          BASEFORGE_ADMIN_TOKEN: await login(),
        },
        encoding: "utf8",
      })
      if (status !== 0) throw new Error(stderr)
      console.log("BaseForge mengikuti perubahan di backend/.")
    } catch (error) {
      console.error(`BaseForge gagal diperbarui. ${error.message}`)
    }
  }
  fs.watch(path.join(root, "backend"), () => {
    clearTimeout(timer)
    timer = setTimeout(update, 300)
  })
}
