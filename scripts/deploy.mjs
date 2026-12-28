// Memasang website dan server MCP di server, dengan nomor versi baru.
//   npm run deploy              perbaikan: 0.1.0 menjadi 0.1.1
//   npm run deploy -- minor     fitur baru: 0.1.1 menjadi 0.2.0
//   npm run deploy -- major     perubahan besar: 0.2.0 menjadi 1.0.0
// Tambahkan --tanpa-uji-browser bila uji lengkapnya baru saja lulus.
// Fitur baru harus punya catatan di src/releases.json; tanggalnya diisi di sini.
// Nomornya hanya naik bila semua uji dan pemasangannya berhasil.

import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const settingsFile = path.join(root, ".env.production.local")
const LEVELS = ["patch", "minor", "major"]

const args = process.argv.slice(2)
const skipBrowser = args.includes("--tanpa-uji-browser")
const [level = "patch", ...rest] = args.filter(
  (arg) => arg !== "--tanpa-uji-browser"
)

function fail(message) {
  console.error(`\n${message}`)
  process.exit(1)
}
if (!LEVELS.includes(level) || rest.length > 0) {
  fail(`Pilih salah satu: ${LEVELS.join(", ")}.`)
}

const settings = fs.existsSync(settingsFile)
  ? Object.fromEntries(
      fs
        .readFileSync(settingsFile, "utf8")
        .split(/\r?\n/)
        .filter((line) => /^\w+=/.test(line))
        .map((line) => {
          const at = line.indexOf("=")
          return [line.slice(0, at), line.slice(at + 1).trim()]
        })
    )
  : {}
const { DEPLOY_HOST: host, VITE_BASEFORGE_URL: site } = settings
if (!host || !site?.startsWith("https://")) {
  fail("Isi .env.production.local dulu, mengikuti .env.example.")
}

const git = (...args) => {
  const { status, stdout, stderr } = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
  })
  if (status !== 0) fail(stderr.trim())
  return stdout.trim()
}
const clean = () => git("status", "--porcelain") === ""

/** Jalankan alat dari node_modules; keluarannya tampil bila gagal. */
const tool = (name, script, ...args) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(root, "node_modules", script), ...args],
      { cwd: root }
    )
    let output = ""
    child.stdout.on("data", (part) => (output += part))
    child.stderr.on("data", (part) => (output += part))
    child.on("close", (code) => {
      if (code === 0) {
        console.log(`  ✓ ${name}`)
        resolve()
      } else reject(new Error(`${output.trimEnd()}\n\n${name} gagal.`))
    })
  })

/** Kirim `input` ke perintah di server. */
const remote = (command, input) =>
  new Promise((resolve, reject) => {
    const ssh = spawn("ssh", ["-o", "BatchMode=yes", host, command], {
      cwd: root,
      stdio: [input, "inherit", "inherit"],
    })
    ssh.on("error", reject)
    ssh.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error("Perintah di server gagal."))
    )
  })

/** Periksa dari luar server bahwa versi ini yang dijawab. */
async function online(version) {
  let problem
  for (let i = 0; i < 5; i++) {
    if (i > 0) await new Promise((done) => setTimeout(done, 2000))
    try {
      const get = async (route) => {
        const response = await fetch(new URL(route, site), {
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok) throw new Error(`${route}: ${response.status}`)
        return response
      }
      for (const route of ["/version.json", "/oauth/health"]) {
        const answer = await (await get(route)).json()
        if (answer.version !== version) {
          throw new Error(`${route} masih versi ${answer.version}`)
        }
      }
      const page = await (await get("/login")).text()
      const script = page.match(/\/assets\/index-[^"]+\.js/)?.[0]
      if (!script) throw new Error("index.html tidak menunjuk skripnya")
      await get(script)
      return
    } catch (error) {
      problem = error
    }
  }
  throw problem
}

/** Catatan versi yang akan dipasang, untuk halaman What's new. */
const notesFile = path.join(root, "src/releases.json")
const releases = JSON.parse(fs.readFileSync(notesFile, "utf8"))
const raised = 2 - LEVELS.indexOf(level)
const next = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8")
)
  .version.split(".")
  .map((n, at) => (at < raised ? n : at === raised ? Number(n) + 1 : 0))
  .join(".")
const notes = releases.find((release) => release.version === next)
const waiting = releases.find((release) => !release.date && release !== notes)
if (waiting) {
  fail(
    `Catatan di src/releases.json untuk ${waiting.version}, padahal yang dipasang ${next}.`
  )
}
if (!notes && level !== "patch") {
  fail(`Tulis dulu catatan ${next} di src/releases.json.`)
}
if (!notes) console.log(`Tanpa catatan ${next} di What's new.`)

if (!clean()) fail("Masih ada perubahan yang belum di-commit.")
const commit = git("rev-parse", "HEAD")

try {
  console.log("Memeriksa kode")
  await Promise.all([
    tool("TypeScript", "typescript/bin/tsc", "-b"),
    tool("ESLint", "eslint/bin/eslint.js", "."),
    tool("Uji logika", "vitest/vitest.mjs", "run"),
  ])
  if (!skipBrowser) {
    await tool("Uji di browser", "@playwright/test/cli.js", "test")
  }
} catch (error) {
  fail(error.message)
}
if (!clean() || git("rev-parse", "HEAD") !== commit) {
  fail("Kodenya berubah selama diuji. Jalankan lagi.")
}

const npm = spawnSync(`npm version ${level} --no-git-tag-version`, {
  cwd: root,
  shell: true,
  encoding: "utf8",
})
if (npm.status !== 0) fail(npm.stderr)
const { version } = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8")
)
const tag = `v${version}`
const changed = ["package.json", "package-lock.json", "src/releases.json"]
const giveUp = (message) => {
  git("checkout", "--", ...changed)
  fail(`${message}\nVersinya tidak jadi naik.`)
}

const packed = path.join(root, "node_modules/.tmp/deploy.tgz")
try {
  if (git("tag", "--list", tag)) throw new Error(`Tag ${tag} sudah ada.`)
  if (notes) {
    const line = `"version": "${version}",`
    // Tanggal di komputer ini, bukan UTC.
    const date = new Date().toLocaleDateString("sv-SE")
    fs.writeFileSync(
      notesFile,
      fs
        .readFileSync(notesFile, "utf8")
        .replace(line, `${line}\n    "date": "${date}",`)
    )
  }
  console.log(`Membangun ${tag}`)
  const vite = "vite/bin/vite.js"
  await Promise.all([
    tool("Website", vite, "build"),
    tool("Server MCP", vite, "build", "--config", "vite.mcp.config.ts"),
  ])
  const tar = spawnSync(
    "tar",
    // Tanpa huruf drive, yang oleh sebagian tar dikira nama server.
    ["-czf", "node_modules/.tmp/deploy.tgz", "dist", "dist-mcp", "deploy"],
    { cwd: root, encoding: "utf8" }
  )
  if (tar.status !== 0) throw new Error(tar.stderr || String(tar.error))

  console.log(`Memasang di ${host}`)
  const input = fs.openSync(packed, "r")
  await remote(
    `d=$(mktemp -d) && trap 'rm -rf $d' EXIT && tar -xzf - -C $d && bash $d/deploy/install.sh pasang ${version} $d`,
    input
  )
  fs.closeSync(input)
} catch (error) {
  giveUp(error.message)
} finally {
  fs.rmSync(packed, { force: true })
}

try {
  await online(version)
} catch (error) {
  console.error(`${site}: ${error.message}`)
  const script = fs.openSync(path.join(root, "deploy/install.sh"), "r")
  await remote("bash -s kembalikan", script).then(
    () => giveUp("Versi sebelumnya sudah dikembalikan."),
    () =>
      giveUp(
        "Mengembalikan versi sebelumnya juga gagal. Periksa servernya sekarang."
      )
  )
}

git("commit", "-q", "-m", `Release ${tag}`, ...changed)
git("tag", "-a", tag, "-m", tag)
console.log(`\n${tag} terpasang di ${site}`)
console.log("Kirim ke GitHub dengan: git push --follow-tags")
